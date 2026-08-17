import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  listAnalysisQueue,
  saveAudioAnalysis,
  type AnalysisPayload,
} from "@/lib/audio-analysis.functions";

type WorkerResult = Omit<AnalysisPayload, "isrc">;

/** Worker could not start at all — every track would fail, so stop the batch. */
class AnalyzerInitError extends Error {}

/**
 * Lane 2: measures Apple preview clips with Essentia while the dashboard is
 * open. Decoding needs the browser audio engine, so this can only run here —
 * tempo and key still arrive on their own via the hourly background job.
 */
export function useAudioAnalysis() {
  const [running, setRunning] = useState(false);
  const [analyzed, setAnalyzed] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const cancelled = useRef(false);

  const fetchQueue = useServerFn(listAnalysisQueue);
  const save = useServerFn(saveAudioAnalysis);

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

  const run = useCallback(
    async (options: { limit?: number; isrc?: string } = {}) => {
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


      try {
        const queue = await fetchQueue({
          data: options.isrc
            ? { limit: 1, isrc: options.isrc }
            : { limit: Math.min(options.limit ?? 5, 10) },
        });
        if (queue.length === 0) {
          setStatus("Nothing left to analyze right now.");
          return;
        }

        const audioContext = new AudioContext();
        for (const item of queue) {
          if (cancelled.current) break;
          setStatus(`Analyzing ${item.name}…`);
          try {
            const response = await fetch(
              `/api/public/preview-audio?url=${encodeURIComponent(item.previewUrl)}`,
            );
            if (!response.ok) throw new Error(`preview fetch ${response.status}`);
            const buffer = await audioContext.decodeAudioData(await response.arrayBuffer());

            // Downmix to mono; Essentia works on a single channel.
            const mono = new Float32Array(buffer.length);
            for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
              const data = buffer.getChannelData(channel);
              for (let i = 0; i < data.length; i += 1) {
                mono[i] = (mono[i] ?? 0) + (data[i] ?? 0) / buffer.numberOfChannels;
              }
            }

            const result = await analyzeSamples(mono, buffer.sampleRate);
            await save({ data: { isrc: item.isrc, result: { isrc: item.isrc, ...result } } });
            setAnalyzed((count) => count + 1);
          } catch (error) {
            // A broken analyzer would burn a retry on every queued track, so
            // stop the batch instead of marking them failed.
            if (error instanceof AnalyzerInitError) {
              workerRef.current?.terminate();
              workerRef.current = null;
              await audioContext.close();
              setStatus(error.message);
              return;
            }
            console.warn("[analysis] failed", item.name, error);
            await save({ data: { isrc: item.isrc, result: null, failed: true } }).catch(() => {});
          }
        }
        await audioContext.close();
        setStatus(cancelled.current ? "Stopped." : "Batch complete.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Analysis failed.");
      } finally {
        setRunning(false);
      }
    },
    [analyzeSamples, fetchQueue, running, save],
  );

  const stop = useCallback(() => {
    cancelled.current = true;
  }, []);

  return { run, stop, running, analyzed, status };
}
