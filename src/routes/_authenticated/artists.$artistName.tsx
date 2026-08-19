import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Music2, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel, StatCard } from "@/components/panel";
import { TimelineChart } from "@/components/charts";
import { RangePicker } from "@/components/range-picker";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getArtistDetail } from "@/lib/stats.functions";
import { resolveRange, type RangeKey } from "@/lib/ranges";
import { formatDateTime, formatListeningTime, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/artists/$artistName")({
  head: ({ params }) => {
    const name = decodeURIComponent(params.artistName);
    return {
      meta: [
        { title: `${name} — SoundMetrics` },
        {
          name: "description",
          content: `Plays, listening time, top tracks and sound profile for ${name} in your Spotify listening history.`,
        },
        { property: "og:title", content: `${name} — SoundMetrics` },
        {
          property: "og:description",
          content: `Your listening history for ${name}: top tracks, timeline and sound profile.`,
        },
      ],
    };
  },
  component: ArtistDetail,
});

function ArtistDetail() {
  const { artistName } = Route.useParams();
  const name = useMemo(() => decodeURIComponent(artistName), [artistName]);
  const [range, setRange] = useState<RangeKey>("lifetime");
  const resolved = useMemo(() => resolveRange(range), [range]);

  const artist = useQuery({
    queryKey: ["artist", name, range],
    queryFn: () => getArtistDetail({ data: { name, from: resolved.from, to: resolved.to } }),
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const data = artist.data;

  return (
    <AppShell>
      <Link
        to="/library"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to library
      </Link>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-end gap-5">
          {data?.image ? (
            <img
              src={data.image}
              alt={`${name} portrait`}
              className="h-24 w-24 rounded-full object-cover shadow-lg"
            />
          ) : (
            <span className="flex h-24 w-24 items-center justify-center rounded-full bg-elevated">
              <Users className="h-8 w-8 text-muted-foreground" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold sm:text-3xl">{data?.name ?? name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {data
                ? `${formatNumber(data.overview.uniqueTracks)} tracks in this range`
                : "Loading your history…"}
            </p>
          </div>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      {artist.isPending ? (
        <Skeleton className="mt-6 h-[520px] rounded-xl" />
      ) : artist.isError ? (
        <div className="mt-6">
          <EmptyState
            title="Couldn't load this artist"
            hint="The query took too long. Try again, or pick a shorter range."
          />
        </div>
      ) : !data ? (
        <div className="mt-6">
          <EmptyState
            title="No plays in this range"
            hint="Pick a longer window to see this artist's history."
          />
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              accent
              label="Plays"
              value={formatNumber(data.overview.totalPlays)}
              icon={Music2}
              sub={
                data.overview.firstPlay ? `since ${formatDateTime(data.overview.firstPlay)}` : undefined
              }
            />
            <StatCard
              label="Listening time"
              value={formatListeningTime(data.overview.totalMs)}
              icon={Music2}
            />
            <StatCard
              label="Average tempo"
              value={data.audio.avgTempo ? `${Math.round(data.audio.avgTempo)} BPM` : "—"}
              icon={Music2}
              sub={
                data.audio.measuredTracks
                  ? `${formatNumber(data.audio.measuredTracks)} measured tracks`
                  : "no measurements yet"
              }
            />
            <StatCard
              label="Average energy"
              value={data.audio.avgEnergy !== null ? data.audio.avgEnergy.toFixed(2) : "—"}
              icon={Music2}
              sub={data.audio.topKey ? `most common key ${data.audio.topKey}` : undefined}
            />
          </div>

          {data.genres.length > 0 && (
            <Panel className="mt-4" title="Genres">
              <div className="flex flex-wrap gap-1.5">
                {data.genres.map((genre) => (
                  <Badge key={genre.genre} variant="secondary">
                    {genre.genre}
                  </Badge>
                ))}
              </div>
            </Panel>
          )}

          <Panel className="mt-4" title="Listening over time" description="Plays per month">
            <TimelineChart data={data.timeline} bucket="month" />
          </Panel>

          <Panel className="mt-4" title="Top tracks">
            {data.topTracks.length ? (
              <ol className="divide-y divide-border">
                {data.topTracks.map((track, index) => (
                  <li key={track.trackId}>
                    <Link
                      to="/tracks/$trackId"
                      params={{ trackId: track.trackId }}
                      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-elevated"
                    >
                      <span className="numeral w-6 shrink-0 text-xs text-muted-foreground">
                        {index + 1}
                      </span>
                      {track.image ? (
                        <img
                          src={track.image}
                          alt={track.name}
                          loading="lazy"
                          className="h-10 w-10 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <span className="h-10 w-10 shrink-0 rounded-md bg-elevated" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{track.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {track.albumName ?? ""}
                          {track.tempo ? ` · ${Math.round(track.tempo)} BPM` : ""}
                          {track.songKey ? ` · ${track.songKey}` : ""}
                          {track.energy !== null ? ` · energy ${track.energy.toFixed(2)}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="numeral block text-sm">{formatNumber(track.plays)}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {formatListeningTime(track.msPlayed)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="No tracks in this range" />
            )}
          </Panel>
        </>
      )}
    </AppShell>
  );
}
