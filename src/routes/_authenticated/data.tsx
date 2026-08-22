import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, RefreshCw, Unplug, Zap } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { disconnectSpotify, getSpotifyConnection } from "@/lib/spotify-auth.functions";
import { runPipelineStep } from "@/lib/imports.functions";
import { getPipelineStatus } from "@/lib/stats.functions";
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

  const connection = useQuery({ queryKey: ["connection"], queryFn: () => getSpotifyConnection() });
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
                <span className="rounded-full border border-border/70 bg-elevated/40 px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  Live polling
                </span>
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
                Metadata retries keep running in the background until the queue is empty.
              </p>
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
            <span className="rounded-full border border-border/70 bg-elevated/40 px-2.5 py-1 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              Continuous processing
            </span>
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


