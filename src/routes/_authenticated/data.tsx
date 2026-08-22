import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { AppShell } from "@/components/app-shell";
import { Panel } from "@/components/panel";
import { getPipelineStatus } from "@/lib/stats.functions";
import { getAudioCoverage } from "@/lib/audio-analysis.functions";
import { formatNumber } from "@/lib/format";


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

  const stats = pipeline.data;
  const queuedForMetadata = stats ? stats.metadataPending + stats.enrichmentPending : 0;
  const processedMetadata = stats ? stats.enrichmentResolved : 0;
  const audioQueued = audioCoverage.data ? audioCoverage.data.tempoQueued : 0;

  return (
    <AppShell>
      <h1 className="text-2xl font-bold sm:text-3xl">Data & pipeline</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Continuously pulling Spotify history and enriching it in the background.
      </p>

      <Panel className="mt-6" title="Extended Spotify history" description="Current inputs and what the pipeline is pulling in the background.">
        <div className="space-y-4">
          <div className="rounded-lg border border-border/70 bg-elevated/40 p-4">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Current inputs</p>
            <ul className="mt-3 space-y-2 text-sm text-foreground/90">
              <li>• Spotify listening history: timestamps, track IDs, and play metadata.</li>
              <li>• Spotify track metadata: artist, album, duration, popularity, and ISRC where available.</li>
              <li>• Apple catalog enrichment: ISRC-based genre and catalog metadata lookup.</li>
              <li>• Audio preview analysis: tempo, key, loudness, brightness, and other feature extraction.</li>
            </ul>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Resolved" value={formatNumber(processedMetadata)} />
            <Metric label="In queue" value={formatNumber(queuedForMetadata)} />
            <Metric label="Audio queued" value={formatNumber(audioQueued)} />
          </div>

          {stats && (
            <p className="text-xs text-muted-foreground">
              {formatNumber(stats.totalTracks)} tracks tracked ·{" "}
              {formatNumber(stats.tracksWithIsrc)} carry ISRC coverage ·{" "}
              {formatNumber(stats.metadataPending + stats.enrichmentPending)} waiting to be enriched.
            </p>
          )}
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


