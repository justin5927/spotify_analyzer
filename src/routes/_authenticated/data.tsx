import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { useBackgroundWorker } from "@/components/background-worker";
import { Panel } from "@/components/panel";
import { SpotifyReconnectPanel } from "@/components/spotify-reconnect";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  createImportUpload,
  listImportJobs,
  registerImportJob,
} from "@/lib/imports.functions";
import { getPipelineStatus } from "@/lib/stats.functions";
import { getAudioCoverage } from "@/lib/audio-analysis.functions";
import { formatDateTime, formatNumber } from "@/lib/format";


export const Route = createFileRoute("/_authenticated/data")({
  head: () => ({
    meta: [
      { title: "Data & Pipeline — SoundMetrics" },
      {
        name: "description",
        content:
          "Connect Spotify, upload your extended streaming history export, and watch the enrichment pipeline resolve catalog genres.",
      },
      { property: "og:title", content: "Data & Pipeline — SoundMetrics" },
      {
        property: "og:description",
        content: "Connect Spotify, import your export, and monitor enrichment progress.",
      },
    ],
  }),
  component: DataPage,
});

function DataPage() {
  const queryClient = useQueryClient();
  const worker = useBackgroundWorker();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const pipeline = useQuery({
    queryKey: ["pipeline"],
    queryFn: () => getPipelineStatus(),
    refetchInterval: 15000,
  });

  const audioCoverage = useQuery({
    queryKey: ["audio-coverage"],
    queryFn: () => getAudioCoverage(),
    refetchInterval: 30000,
  });

  const jobs = useQuery({
    queryKey: ["import-jobs"],
    queryFn: () => listImportJobs(),
    refetchInterval: 6000,
  });

  const uploadJson = useMutation({
    mutationFn: async (files: FileList | null) => {
      if (!files?.length) return;
      for (const file of Array.from(files)) {
        const slot = await createImportUpload({ data: { filename: file.name } });
        const result = await supabase.storage.from("spotify-imports").uploadToSignedUrl(
          slot.path,
          slot.token,
          file,
        );
        if (result.error) throw new Error(result.error.message);
        await registerImportJob({ data: { filename: file.name, path: slot.path } });
      }
    },
    onSuccess: () => {
      toast.success("Spotify JSON files queued for import");
      void queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
      if (fileInput.current) fileInput.current.value = "";
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Import failed"),
    onSettled: () => setUploading(false),
  });

  const stats = pipeline.data;
  const queuedForMetadata = stats ? stats.metadataPending + stats.enrichmentPending : 0;
  const processedMetadata = stats ? stats.enrichmentResolved : 0;
  const audioQueued = audioCoverage.data ? audioCoverage.data.tempoQueued : 0;

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    await uploadJson.mutateAsync(files);
  }

  return (
    <AppShell>
      <h1 className="text-2xl font-bold sm:text-3xl">Data & pipeline</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Continuously pulling recent Spotify plays and enriching them in the background.
      </p>

      <SpotifyReconnectPanel />

      <Panel className="mt-6" title="Extended Spotify history" description="Add your Spotify JSON export or let live polling keep filling in recent plays.">

        <div className="space-y-4">
          <div className="rounded-lg border border-border/70 bg-elevated/40 p-4">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Current inputs</p>
            <ul className="mt-3 space-y-2 text-sm text-foreground/90">
              <li>• Spotify listening history: timestamps, track IDs, and recent play metadata.</li>
              <li>• Spotify JSON exports: historical extended streaming history from your export files.</li>
              <li>• Apple catalog enrichment: ISRC-based genre and catalog metadata lookup.</li>
              <li>• Audio preview analysis: tempo, key, loudness, brightness, and other feature extraction.</li>
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void handleFiles(event.dataTransfer.files);
              }}
              className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-center transition-colors hover:border-primary/60 hover:bg-elevated/50"
            >
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                multiple
                className="hidden"
                onChange={(event) => void handleFiles(event.target.files)}
              />
              <span className="text-sm font-medium">
                {uploading ? "Uploading…" : "Add Spotify JSON files"}
              </span>
              <span className="text-xs text-muted-foreground">
                Drop your Streaming_History_Audio_*.json exports here or click to browse.
              </span>
            </label>

            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  How to get export
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Request your Spotify extended history</DialogTitle>
                  <DialogDescription>
                    Spotify usually sends the export in a few hours to a couple of days, depending on the queue and your account size.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 text-sm text-muted-foreground">
                  <ol className="list-decimal space-y-2 pl-5 text-foreground/90">
                    <li>Open Spotify and go to your account privacy settings.</li>
                    <li>Request your extended streaming history export.</li>
                    <li>Wait for Spotify to email you a download link.</li>
                    <li>Download the JSON files and upload them here.</li>
                  </ol>

                  <div className="rounded-md border border-border/70 bg-elevated/40 p-3">
                    <p className="font-medium text-foreground">Typical wait</p>
                    <p className="mt-1">
                      Roughly 1–7 days, sometimes faster for smaller exports, sometimes slower if Spotify is backed up.
                    </p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          {jobs.data && jobs.data.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Recent imports</p>
              <ul className="space-y-2 text-sm">
                {jobs.data.slice(0, 3).map((job) => (
                  <li key={job.id} className="rounded-md border border-border/70 bg-elevated/30 px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate font-medium">{job.filename}</span>
                      <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                        {job.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {formatDateTime(job.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Resolved" value={formatNumber(processedMetadata)} />
            <Metric label="In queue" value={formatNumber(queuedForMetadata)} />
            <Metric label="Audio queued" value={formatNumber(audioQueued)} />
          </div>

          <div className="rounded-lg border border-border/70 bg-elevated/40 p-4">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Background worker
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Metric label="Analyzed this session" value={formatNumber(worker.analyzed)} />
              <Metric label="Unreadable clips" value={formatNumber(worker.failed)} />
              <Metric
                label="Last poll"
                value={worker.lastPollAt ? formatDateTime(worker.lastPollAt.toISOString()) : "—"}
              />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {worker.status ??
                "Preview analysis and recent-play polling run automatically while this tab is open."}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Polling, imports and catalog enrichment also keep running on the server when the app
              is closed; tempo measurement needs an open tab.
            </p>

            <div className="mt-4 border-t border-border/60 pt-3">
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                Analyzer output
              </p>
              {worker.log.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Waiting for the first clip of this session…
                </p>
              ) : (
                <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto pr-1 font-mono text-[11px]">
                  {worker.log.map((entry) => (
                    <li key={entry.id} className="flex items-baseline gap-2">
                      <span className="shrink-0 text-muted-foreground">
                        {entry.at.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                      <span className="truncate text-foreground/90">{entry.name}</span>
                      <span
                        className={
                          entry.ok
                            ? "ml-auto shrink-0 text-primary"
                            : "ml-auto shrink-0 text-destructive"
                        }
                      >
                        {entry.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>


          {stats && (
            <p className="text-xs text-muted-foreground">
              {formatNumber(stats.totalTracks)} tracks tracked ·{" "}
              {formatNumber(stats.tracksWithIsrc)} carry ISRC coverage ·{" "}
              {formatNumber(stats.metadataPending + stats.enrichmentPending)} waiting to be enriched.
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            Continuous polling only keeps recent plays moving forward after the app is connected; imported JSONs are how you backfill older history.
          </p>
        </div>
      </Panel>
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="numeral text-lg font-semibold">{value}</dd>
    </div>
  );
}


