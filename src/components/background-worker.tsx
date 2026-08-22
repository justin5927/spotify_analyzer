import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { useAudioAnalysis, type AnalysisLogEntry } from "@/hooks/use-audio-analysis";
import { runPipelineStep } from "@/lib/imports.functions";

type WorkerState = {
  /** Preview clips measured since this tab was opened. */
  analyzed: number;
  failed: number;
  running: boolean;
  status: string | null;
  lastPollAt: Date | null;
  /** Newest-first live output from the preview analyzer. */
  log: AnalysisLogEntry[];
};

const WorkerContext = createContext<WorkerState>({
  analyzed: 0,
  failed: 0,
  running: false,
  status: null,
  lastPollAt: null,
  log: [],
});

export function useBackgroundWorker() {
  return useContext(WorkerContext);
}

/** Wait between full analysis passes once the queue reports nothing reachable. */
const ANALYSIS_IDLE_MS = 120_000;
/** Recent-plays poll cadence in an open tab; server cron also polls every 5 min. */
const POLL_MS = 120_000;

/**
 * Always-on lane. No start/stop controls: while the dashboard is open it keeps
 * measuring preview clips and pulling recent plays. Server cron covers polling,
 * imports and metadata enrichment when nothing is open — audio analysis can't,
 * because decoding needs the browser audio engine.
 */
export function BackgroundWorker({ children }: { children: ReactNode }) {
  const analysis = useAudioAnalysis();
  const queryClient = useQueryClient();
  const pipelineStep = useServerFn(runPipelineStep);
  const [lastPollAt, setLastPollAt] = useState<Date | null>(null);

  const runRef = useRef(analysis.run);
  runRef.current = analysis.run;
  const pollRef = useRef(pipelineStep);
  pollRef.current = pipelineStep;

  // Continuous analysis loop — one per tab, restarted only on unmount.
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;

    const tick = async () => {
      if (stopped) return;
      try {
        await runRef.current({ limit: 8, continuous: true });
      } catch {
        // Never let a failed pass kill the loop.
      }
      if (!stopped) timer = window.setTimeout(() => void tick(), ANALYSIS_IDLE_MS);
    };

    timer = window.setTimeout(() => void tick(), 3000);
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  // Recent-play polling while the tab is visible.
  useEffect(() => {
    let stopped = false;
    let inFlight = false;

    const poll = async () => {
      if (stopped || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        await pollRef.current({ data: { step: "poll" } });
        if (stopped) return;
        setLastPollAt(new Date());
        void queryClient.invalidateQueries({ queryKey: ["pipeline"] });
        void queryClient.invalidateQueries({ queryKey: ["coverage"] });
      } catch {
        // Expired tokens / offline: the cron job keeps trying server-side.
      } finally {
        inFlight = false;
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };

    const timer = window.setTimeout(() => void poll(), 5000);
    const interval = window.setInterval(() => void poll(), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [queryClient]);

  // Let the queued counters tick down as clips land.
  useEffect(() => {
    if (analysis.analyzed === 0) return;
    void queryClient.invalidateQueries({ queryKey: ["audio-coverage"] });
  }, [analysis.analyzed, queryClient]);

  return (
    <WorkerContext.Provider
      value={{
        analyzed: analysis.analyzed,
        failed: analysis.failed,
        running: analysis.running,
        status: analysis.status,
        lastPollAt,
        log: analysis.log,
      }}
    >
      {children}
    </WorkerContext.Provider>
  );
}
