import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, CloudUpload, Loader2, RefreshCw, Unplug, Zap } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { disconnectSpotify, getSpotifyConnection } from "@/lib/spotify-auth.functions";
import {
  createImportUpload,
  deleteImportJob,
  listImportJobs,
  registerImportJob,
  runPipelineStep,
} from "@/lib/imports.functions";
import { getCoverage, getPipelineStatus } from "@/lib/stats.functions";
import { getAudioCoverage } from "@/lib/audio-analysis.functions";
import { useAudioAnalysis } from "@/hooks/use-audio-analysis";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";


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

const STATUS_TONE: Record<string, string> = {
  queued: "text-muted-foreground",
  processing: "text-warning",
  completed: "text-success",
  failed: "text-destructive",
};

function DataPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const connection = useQuery({ queryKey: ["connection"], queryFn: () => getSpotifyConnection() });
  const jobs = useQuery({
    queryKey: ["import-jobs"],
    queryFn: () => listImportJobs(),
    refetchInterval: 6000,
  });
  const pipeline = useQuery({
    queryKey: ["pipeline"],
    queryFn: () => getPipelineStatus(),
    refetchInterval: 15000,
  });
  const coverage = useQuery({ queryKey: ["coverage"], queryFn: () => getCoverage() });
  const audioCoverage = useQuery({
    queryKey: ["audio-coverage"],
    queryFn: () => getAudioCoverage(),
    refetchInterval: 30000,
  });
  const analysis = useAudioAnalysis();



  const disconnect = useMutation({
    mutationFn: () => disconnectSpotify(),
    onSuccess: () => {
      toast.success("Spotify disconnected");
      void queryClient.invalidateQueries();
    },
  });

  const runStep = useMutation({
    mutationFn: (step: "poll" | "import" | "enrich" | "audio") =>
      runPipelineStep({ data: { step } }),
    onSuccess: () => {
      toast.success("Pipeline run finished");
      void queryClient.invalidateQueries();
      void router.invalidate();
    },
    onError: () => toast.error("That pipeline run failed — check the status panel."),
  });

  const removeJob = useMutation({
    mutationFn: (id: string) => deleteImportJob({ data: { id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["import-jobs"] }),
  });

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const slot = await createImportUpload({ data: { filename: file.name } });
        const { error } = await supabase.storage
          .from("spotify-imports")
          .uploadToSignedUrl(slot.path, slot.token, file);
        if (error) throw new Error(error.message);
        await registerImportJob({ data: { filename: file.name, path: slot.path } });
      }
      toast.success(`Queued ${files.length} file${files.length > 1 ? "s" : ""} for import`);
      void queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
      // Start processing immediately instead of waiting for the next scheduled run.
      void runPipelineStep({ data: { step: "import" } })
        .then(() => queryClient.invalidateQueries())
        .catch(() => undefined);

    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const status = connection.data;
  const stats = pipeline.data;
  const queuedForMetadata = stats ? stats.metadataPending + stats.enrichmentPending : 0;
  const processedMetadata = stats ? stats.enrichmentResolved : 0;
  const enrichPct =
    stats && stats.enrichmentTotal > 0
      ? Math.round((stats.enrichmentResolved / stats.enrichmentTotal) * 100)
      : 0;

  useEffect(() => {
    if (!stats || queuedForMetadata === 0 || runStep.isPending) return;

    const timer = window.setInterval(() => {
      if (!runStep.isPending) {
        void runStep.mutateAsync("enrich");
      }
    }, 30000);

    return () => window.clearInterval(timer);
  }, [queuedForMetadata, runStep, stats]);

  return (
    <AppShell>
      <h1 className="text-2xl font-bold sm:text-3xl">Data & pipeline</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Connect your account, backfill history from your Spotify export, and track enrichment.
      </p>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Panel
          title="Spotify connection"
          description="Live polling picks up your last 50 plays every few minutes."
        >
          {connection.isPending ? (
            <p className="text-sm text-muted-foreground">Checking…</p>
          ) : status?.connected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-success" />
                <div>
                  <p className="text-sm font-medium">{status.displayName ?? "Connected"}</p>
                  <p className="text-xs text-muted-foreground">
                    Last poll {formatRelative(status.poll.lastSuccessAt)} · added{" "}
                    {formatNumber(status.poll.lastAdded)} plays
                  </p>
                </div>
              </div>
              {status.poll.error && (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {status.poll.error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => runStep.mutate("poll")}
                  disabled={runStep.isPending}
                >
                  {runStep.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Poll now
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => disconnect.mutate()}
                  disabled={disconnect.isPending}
                >
                  <Unplug className="h-4 w-4" /> Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Your Spotify link was removed. Sign in with Spotify again to resume live polling —
                your history stays exactly where it is.
              </p>
              <Button asChild>
                <Link to="/auth">
                  <Zap className="h-4 w-4" /> Reconnect Spotify
                </Link>
              </Button>
              {status && !status.configured && (
                <p className="text-xs text-destructive">
                  SPOTIFY_CLIENT_ID is not configured on the server yet.
                </p>
              )}
            </div>

          )}
        </Panel>

        <Panel
          title="Enrichment pipeline"
          description="Apple Music supplies catalog genres by ISRC."
        >
          {stats ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-muted-foreground">Catalog enrichment</span>
                  <span className="numeral">{enrichPct}%</span>
                </div>
                <Progress value={enrichPct} className="mt-1.5 h-1.5" />
              </div>
              <div className="rounded-lg border border-border/70 bg-elevated/40 p-3">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Processed vs queued</p>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-2xl font-semibold tracking-tight numeral">
                      {formatNumber(processedMetadata)}
                    </p>
                    <p className="text-xs text-muted-foreground">resolved</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-semibold tracking-tight numeral">
                      {formatNumber(queuedForMetadata)}
                    </p>
                    <p className="text-xs text-muted-foreground">in queue</p>
                  </div>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <Metric label="Tracks" value={formatNumber(stats.totalTracks)} />
                <Metric label="With ISRC" value={formatNumber(stats.tracksWithIsrc)} />
                <Metric label="Metadata queue" value={formatNumber(stats.metadataPending)} />
                <Metric label="Genres resolved" value={formatNumber(stats.enrichmentResolved)} />
                <Metric label="Genre queue" value={formatNumber(stats.enrichmentPending)} />
              </dl>
              <p className="text-xs text-muted-foreground">
                Background retries continue until the metadata queue is empty, similar to the live polling loop.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runStep.mutate("enrich")}
                  disabled={runStep.isPending}
                >
                  <Zap className="h-4 w-4" /> Run enrichment batch
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runStep.mutate("import")}
                  disabled={runStep.isPending}
                >
                  <RefreshCw className="h-4 w-4" /> Process import chunk
                </Button>
              </div>
              {status && !status.appleConfigured && (
                <p className="text-xs text-muted-foreground">Apple Music credentials missing.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
        </Panel>
      </div>

      <Panel
        className="mt-4"
        title="Audio features"
        description="Tempo and key are looked up hourly in the background. Energy, loudness and brightness are measured from Apple preview clips in this browser."
        action={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => runStep.mutate("audio")}
              disabled={runStep.isPending}
            >
              <Zap className="h-4 w-4" /> Look up tempo
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (analysis.running) {
                  analysis.stop();
                  return;
                }
                void analysis.run({ limit: 10, continuous: true }).then(() => {
                  void queryClient.invalidateQueries({ queryKey: ["audio-coverage"] });
                });
              }}
            >
              {analysis.running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {analysis.running ? "Stop analyzing" : "Analyze previews"}
            </Button>

          </div>
        }
      >
        {audioCoverage.data ? (
          <>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-6">
              <Metric label="Recordings" value={formatNumber(audioCoverage.data.total)} />
              <Metric label="Previews found" value={formatNumber(audioCoverage.data.previews)} />
              <Metric label="Tempo known" value={formatNumber(audioCoverage.data.tempoKnown)} />
              <Metric label="Tempo queued" value={formatNumber(audioCoverage.data.tempoQueued)} />
              <Metric label="Analyzed here" value={formatNumber(audioCoverage.data.analyzed)} />
              <Metric label="No source" value={formatNumber(audioCoverage.data.noSource)} />
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Tempo known for {formatNumber(audioCoverage.data.tempoKnown)} of{" "}
              {formatNumber(audioCoverage.data.total)} recordings ·{" "}
              {formatNumber(audioCoverage.data.tempoQueued)} still queued (
              {formatNumber(audioCoverage.data.queuedFromPreview)} of them from preview clips). The
              background lookup runs every 5 minutes; recordings with no preview and no lookup
              result are out of reach for now.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
        {analysis.status && (
          <p className="mt-3 text-xs text-muted-foreground">
            {analysis.status}
            {analysis.analyzed ? ` (${analysis.analyzed} analyzed this session)` : ""}
          </p>
        )}
      </Panel>


      <Panel
        className="mt-4"
        title="Extended streaming history import"
        description="Drop in the Streaming_History_Audio_*.json files from your Spotify data export."
      >
        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void handleFiles(event.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center transition-colors hover:border-primary/60 hover:bg-elevated/50"
        >
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            multiple
            className="hidden"
            onChange={(event) => void handleFiles(event.target.files)}
          />
          {uploading ? (
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          ) : (
            <CloudUpload className="h-6 w-6 text-muted-foreground" />
          )}
          <span className="text-sm font-medium">
            {uploading ? "Uploading…" : "Drop JSON files here or click to browse"}
          </span>
          <span className="text-xs text-muted-foreground">
            Files are parsed in the background and de-duplicated against live plays.
          </span>
        </label>

        <div className="mt-5">
          {jobs.data?.length ? (
            <>
              <p className="mb-3 text-xs text-muted-foreground">
                {formatNumber(jobs.data.filter((j) => j.status === "completed").length)} of{" "}
                {formatNumber(jobs.data.length)} files processed ·{" "}
                {formatNumber(
                  jobs.data.filter((j) => j.status === "queued" || j.status === "processing")
                    .length,
                )}{" "}
                still in the queue
              </p>
            <ul className="divide-y divide-border">
              {jobs.data.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{job.filename}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(job.created_at)} ·{" "}
                      {job.status === "completed" && (job.inserted_rows ?? 0) === 0
                        ? "no music plays in this file"
                        : `${formatNumber(job.inserted_rows ?? 0)} inserted / ${formatNumber(
                            job.processed_rows ?? 0,
                          )} read of ${formatNumber(job.total_rows ?? 0)} rows`}
                    </span>
                    {job.error && (
                      <span className="mt-1 block text-xs text-destructive">{job.error}</span>
                    )}
                  </span>

                  <Badge variant="outline" className={STATUS_TONE[job.status] ?? ""}>
                    {job.status}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeJob.mutate(job.id)}
                    disabled={removeJob.isPending}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
            </>

          ) : (
            <EmptyState
              title="No imports yet"
              hint="Request your extended streaming history from Spotify privacy settings — it arrives as a set of JSON files."
            />
          )}
        </div>

        {coverage.data && coverage.data.totalPlays > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">
            History spans {formatDateTime(coverage.data.earliest)} →{" "}
            {formatDateTime(coverage.data.latest)} ·{" "}
            {formatNumber(coverage.data.importPlays)} imported and{" "}
            {formatNumber(coverage.data.livePlays)} live-polled plays.
          </p>
        )}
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


