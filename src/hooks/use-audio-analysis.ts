import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  listAnalysisQueue,
  saveAudioAnalysis,
  type AnalysisPayload,
  type AnalysisQueueItem,
} from "@/lib/audio-analysis.functions";

type WorkerResult = Omit<AnalysisPayload, "isrc">;

/** Worker could not start at all — every track would fail, so stop the batch. */
class AnalyzerInitError extends Error {}

/** Network/CDN hiccup: worth retrying, never worth burning a DB attempt on. */
class TransientError extends Error {}

const MAX_TRIES = 3;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Lane 2: measures Apple preview clips with Essentia while the dashboard is
 * open. Decoding needs the browser audio engine, so this can only run here —
 * tempo and key still arrive on their own via the hourly background job.
 */
export type AnalysisLogEntry = {
  id: string;
  at: Date;
  name: string;
  detail: string;
  ok: boolean;
};

const MAX_LOG = 40;

export function useAudioAnalysis() {
  const [running, setRunning] = useState(false);
  const [analyzed, setAnalyzed] = useState(0);
  const [failed, setFailed] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [log, setLog] = useState<AnalysisLogEntry[]>([]);

  const pushLog = useCallback((name: string, detail: string, ok: boolean) => {
    setLog((entries) =>
      [{ id: crypto.randomUUID(), at: new Date(), name, detail, ok }, ...entries].slice(0, MAX_LOG),
    );
  }, []);

  const workerRef = useRef<Worker | null>(null);
  const cancelled = useRef(false);

  const fetchQueue = useServerFn(listAnalysisQueue);
  const saveFn = useServerFn(saveAudioAnalysis);

  /**
   * The dashboard keeps analyzing across dev reloads and deploys, when the
   * server function endpoint can briefly 500. Retry once, then treat it as a
   * transient problem so the measurement is retried later instead of counting
   * as a bad clip.
   */
  const save = useCallback(
    async (args: Parameters<typeof saveFn>[0]) => {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          return await saveFn(args);
        } catch (error) {
          if (attempt === 2) throw new TransientError(`save failed: ${String(error)}`);
          await sleep(1500);
        }
      }
      return { saved: false };
    },
    [saveFn],
  );

  useEffect(() => {
    return () => {
      cancelled.current = true;
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = new Worker("/essentia/analyzer.worker.js");
    }
    return workerRef.current;
  }, []);

  const analyzeSamples = useCallback(
    (samples: Float32Array, sampleRate: number) =>
      new Promise<WorkerResult>((resolve, reject) => {
        const worker = getWorker();
        const id = crypto.randomUUID();
        const onMessage = (event: MessageEvent) => {
          if (event.data?.id !== id) return;
          worker.removeEventListener("message", onMessage);
          if (event.data.ok) resolve(event.data.result as WorkerResult);
          else if (event.data.fatal)
            reject(new AnalyzerInitError(event.data.error ?? "analyzer failed to start"));
          else reject(new Error(event.data.error ?? "analysis failed"));
        };
        worker.addEventListener("message", onMessage);
        worker.postMessage({ id, samples, sampleRate }, [samples.buffer]);
      }),
    [getWorker],
  );

  /** One clip, one attempt. Throws TransientError for retryable problems. */
  const measureOnce = useCallback(
    async (item: AnalysisQueueItem, audioContext: AudioContext) => {
      let response: Response;
      try {
        response = await fetch(
          `/api/public/preview-audio?url=${encodeURIComponent(item.previewUrl)}`,
        );
      } catch (error) {
        throw new TransientError(`preview fetch failed: ${String(error)}`);
      }
      // 5xx / 429 are Apple or the proxy hiccuping; 4xx means the clip is gone.
      if (!response.ok) {
        if (response.status >= 500 || response.status === 429) {
          throw new TransientError(`preview fetch ${response.status}`);
        }
        throw new Error(`preview fetch ${response.status}`);
      }

      const bytes = await response.arrayBuffer();
      if (bytes.byteLength === 0) throw new TransientError("empty preview response");

      const buffer = await audioContext.decodeAudioData(bytes);

      // Downmix to mono; Essentia works on a single channel.
      const mono = new Float32Array(buffer.length);
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < data.length; i += 1) {
          mono[i] = (mono[i] ?? 0) + (data[i] ?? 0) / buffer.numberOfChannels;
        }
      }

      const result = await analyzeSamples(mono, buffer.sampleRate);
      return result;
    },
    [analyzeSamples],
  );

  const run = useCallback(
    async (options: { limit?: number; isrc?: string; continuous?: boolean } = {}) => {
      if (running) return;

      // Apple previews are AAC. A browser without that codec can never decode
      // them, so skip rather than burning retry attempts on every track.
      if (
        typeof Audio !== "undefined" &&
        !new Audio().canPlayType('audio/mp4; codecs="mp4a.40.2"')
      ) {
        setStatus("This browser can't decode Apple preview clips.");
        return;
      }

      cancelled.current = false;
      setRunning(true);
      setStatus("Looking for tracks to analyze…");

      const audioContext = new AudioContext();
      // Tracks left pending after in-session retries — don't refetch them in a loop.
      const deferred = new Set<string>();
      let done = 0;
      let errors = 0;

      try {
        // eslint-disable-next-line no-constant-condition
        while (true) {
          if (cancelled.current) break;

          const queue = await fetchQueue({
            data: options.isrc
              ? { limit: 1, isrc: options.isrc }
              : { limit: Math.min(options.limit ?? 5, 10) },
          });
          const batch = queue.filter((item) => !deferred.has(item.isrc));
          if (batch.length === 0) {
            setStatus(
              deferred.size > 0
                ? `Nothing left we can reach right now (${deferred.size} deferred after retries).`
                : "Nothing left to analyze right now.",
            );
            break;
          }

          for (const item of batch) {
            if (cancelled.current) break;

            let saved = false;
            let lastError: unknown = null;

            for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
              if (cancelled.current) break;
              setStatus(
                attempt === 1
                  ? `Analyzing ${item.name}…`
                  : `Retrying ${item.name} (attempt ${attempt}/${MAX_TRIES})…`,
              );
              try {
                const result = await measureOnce(item, audioContext);
                await save({
                  data: { isrc: item.isrc, result: { isrc: item.isrc, ...result } },
                });
                done += 1;
                setAnalyzed((count) => count + 1);
                pushLog(
                  item.name,
                  [
                    result.tempo ? `${Math.round(result.tempo)} BPM` : null,
                    result.songKey,
                    result.energy != null ? `energy ${result.energy.toFixed(2)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "measured",
                  true,
                );
                saved = true;
                break;
              } catch (error) {
                lastError = error;
                // A broken analyzer would fail every track: stop everything.
                if (error instanceof AnalyzerInitError) throw error;
                if (attempt < MAX_TRIES) {
                  // Exponential backoff with jitter, longer for transient errors.
                  const base = error instanceof TransientError ? 800 : 300;
                  await sleep(base * 2 ** (attempt - 1) + Math.random() * 250);
                }
              }
            }

            if (saved || cancelled.current) continue;

            console.warn("[analysis] failed", item.name, lastError);
            if (lastError instanceof TransientError) {
              // Apple/proxy problem, not a bad clip — leave it pending for later.
              deferred.add(item.isrc);
              pushLog(item.name, "deferred — network hiccup", false);
            } else {
              errors += 1;
              setFailed((count) => count + 1);
              pushLog(item.name, "unreadable clip", false);
              await save({ data: { isrc: item.isrc, result: null, failed: true } }).catch(
                () => {},
              );
            }
          }

          if (!options.continuous || options.isrc) break;
        }

        if (cancelled.current) setStatus(`Stopped after ${done} analyzed.`);
        else if (done || errors)
          setStatus(
            `Done — ${done} analyzed, ${errors} unreadable${
              deferred.size ? `, ${deferred.size} deferred (network)` : ""
            }.`,
          );
      } catch (error) {
        if (error instanceof AnalyzerInitError) {
          workerRef.current?.terminate();
          workerRef.current = null;
        }
        setStatus(error instanceof Error ? error.message : "Analysis failed.");
      } finally {
        await audioContext.close().catch(() => {});
        setRunning(false);
      }
    },
    [fetchQueue, measureOnce, pushLog, running, save],
  );

  const stop = useCallback(() => {
    cancelled.current = true;
  }, []);

  return { run, stop, running, analyzed, failed, status, log };
}
