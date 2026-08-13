import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Music2 } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel, StatCard } from "@/components/panel";
import { TimelineChart } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getTrackDetail } from "@/lib/stats.functions";
import { useAudioAnalysis } from "@/hooks/use-audio-analysis";
import { formatClock, formatDateTime, formatListeningTime, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/tracks/$trackId")({
  head: () => ({
    meta: [
      { title: "Track detail — SoundMetrics" },
      {
        name: "description",
        content:
          "Play history and genre enrichment for a single track in your Spotify listening record.",
      },
      { property: "og:title", content: "Track detail — SoundMetrics" },
      {
        property: "og:description",
        content: "Play history and genre enrichment for a single track.",
      },
    ],
  }),
  component: TrackDetail,
});

function TrackDetail() {
  const { trackId } = Route.useParams();
  const track = useQuery({
    queryKey: ["track", trackId],
    queryFn: () => getTrackDetail({ data: { trackId } }),
  });
  const analysis = useAudioAnalysis();



  return (
    <AppShell>
      <Link
        to="/library"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to library
      </Link>

      {track.isPending ? (
        <Skeleton className="mt-6 h-[420px] rounded-xl" />
      ) : !track.data ? (
        <div className="mt-6">
          <EmptyState title="Track not found" hint="It may not be in your history yet." />
        </div>
      ) : (
        <>
          <header className="mt-5 flex flex-wrap items-end gap-5">
            {track.data.image ? (
              <img
                src={track.data.image}
                alt={`${track.data.name} album art`}
                className="h-28 w-28 rounded-xl object-cover shadow-lg"
              />
            ) : (
              <span className="flex h-28 w-28 items-center justify-center rounded-xl bg-elevated">
                <Music2 className="h-8 w-8 text-muted-foreground" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold sm:text-3xl">{track.data.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {track.data.artistName}
                {track.data.albumName ? ` · ${track.data.albumName}` : ""}
                {track.data.durationMs ? ` · ${formatClock(track.data.durationMs)}` : ""}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {track.data.genres.map((genre: string) => (
                  <Badge key={genre} variant="secondary">
                    {genre}
                  </Badge>
                ))}
                {track.data.isrc && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    ISRC {track.data.isrc}
                  </Badge>
                )}
              </div>
            </div>
          </header>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <StatCard
              accent
              label="Plays"
              value={formatNumber(track.data.totalPlays)}
              icon={Music2}
              sub={`since ${formatDateTime(track.data.firstPlay)}`}
            />
            <StatCard
              label="Listening time"
              value={formatListeningTime(track.data.totalMs)}
              icon={Music2}
            />
          </div>

          <Panel
            className="mt-4"
            title="Audio profile"
            description={
              track.data.analysisSource || track.data.tempoSource
                ? `Sources: ${[track.data.tempoSource, track.data.analysisSource].filter(Boolean).join(" · ")}`
                : "Tempo and key arrive from the hourly lookup; energy and brightness come from preview analysis."
            }
            action={
              track.data.isrc ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={analysis.running}
                  onClick={() => {
                    void analysis.run({ isrc: track.data!.isrc! }).then(() => track.refetch());
                  }}
                >
                  {analysis.running ? "Analyzing…" : "Analyze preview"}
                </Button>
              ) : null
            }
          >
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ["Tempo", track.data.tempo ? `${track.data.tempo} BPM` : "—"],
                ["Key", track.data.songKey ?? "—"],
                ["Time signature", track.data.timeSignature ?? "—"],
                ["Energy", track.data.energy !== null ? track.data.energy.toFixed(2) : "—"],
                [
                  "Loudness",
                  track.data.loudness !== null ? `${track.data.loudness} dB` : "—",
                ],
                [
                  "Danceability",
                  track.data.danceability !== null ? track.data.danceability.toFixed(2) : "—",
                ],
                [
                  "Brightness",
                  track.data.spectralCentroid !== null
                    ? `${Math.round(track.data.spectralCentroid)} Hz`
                    : "—",
                ],
                [
                  "Tempo confidence",
                  track.data.tempoConfidence !== null
                    ? `${Math.round(track.data.tempoConfidence * 100)}%`
                    : "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-elevated px-3 py-2">
                  <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="numeral mt-0.5 text-sm font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {analysis.status && (
              <p className="mt-3 text-xs text-muted-foreground">{analysis.status}</p>
            )}
          </Panel>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">

            <Panel
              className="xl:col-span-2"
              title="Play history"
              description="Monthly plays for this track"
            >
              <TimelineChart
                data={track.data.timeline.map((point) => ({
                  bucket: point.bucket,
                  plays: point.plays,
                  msPlayed: 0,
                }))}
                bucket="month"
              />
            </Panel>

            <Panel title="Recent plays" description="Last 25 listens">
              <ul className="scrollbar-slim max-h-[260px] space-y-1.5 overflow-y-auto">
                {track.data.recentPlays.map(
                  (play: { played_at: string; ms_played: number | null; sources: string[] }) => (
                    <li
                      key={play.played_at}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-muted-foreground">
                        {formatDateTime(play.played_at)}
                      </span>
                      <span className="numeral">
                        {play.ms_played ? formatClock(play.ms_played) : "—"}
                      </span>
                    </li>
                  ),
                )}
                {!track.data.recentPlays.length && <EmptyState title="No plays recorded" />}
              </ul>
            </Panel>
          </div>
        </>
      )}
    </AppShell>
  );
}
