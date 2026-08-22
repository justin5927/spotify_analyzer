import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Clock3, Disc3, Music4, Users } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel, StatCard } from "@/components/panel";
import { RangePicker } from "@/components/range-picker";
import { RangeProgress } from "@/components/range-progress";
import { GenreBars, HourHistogram, TimelineChart } from "@/components/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { getDashboard } from "@/lib/stats.functions";
import { getCoverage } from "@/lib/stats.functions";
import { browserTimezone, resolveRange, type RangeKey } from "@/lib/ranges";
import { formatClock, formatListeningTime, formatNumber } from "@/lib/format";

type ViewTab = "tracks" | "artists";


export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "SoundMetrics — Your Spotify Listening Analytics" },
      {
        name: "description",
        content:
          "A personal listening dashboard: live Spotify history, full export backfill, and genre enrichment across every timeline.",
      },
      { property: "og:title", content: "SoundMetrics — Your Spotify Listening Analytics" },
      {
        property: "og:description",
        content:
          "Live Spotify history, full export backfill, and genre enrichment across every timeline.",
      },
    ],
  }),
  component: Overview,
});

function Overview() {
  const [range, setRange] = useState<RangeKey>("30d");
  const [tab, setTab] = useState<ViewTab>("tracks");
  const timezone = useMemo(() => browserTimezone(), []);
  const resolved = useMemo(() => resolveRange(range), [range]);

  const dashboard = useQuery({
    queryKey: ["dashboard", range, timezone],
    queryFn: () => getDashboard({ data: { ...resolved, timezone } }),
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const coverage = useQuery({ queryKey: ["coverage"], queryFn: () => getCoverage() });

  // Preview analysis runs in the always-on background worker (authenticated layout).





  const data = dashboard.data;
  const avgTrackMs =
    data && data.overview.totalPlays > 0 ? data.overview.totalMs / data.overview.totalPlays : 0;

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {coverage.data && coverage.data.totalPlays > 0
              ? `${formatNumber(coverage.data.totalPlays)} plays on record · ${formatNumber(coverage.data.importPlays)} from your export`
              : "Connect Spotify and import your export to fill this in."}
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      <RangeProgress active={dashboard.isPending || dashboard.isFetching} range={range} />

      {dashboard.isPending ? (
        <LoadingGrid />
      ) : dashboard.isError ? (
        <div className="mt-8">
          <EmptyState
            title="Couldn't load this range"
            hint="The query took too long. Try again, or pick a shorter range."
          />
        </div>
      ) : data && data.overview.totalPlays === 0 ? (

        <div className="mt-8">
          <EmptyState
            title="No plays in this range"
            hint="Try a wider range, or head to Data to connect Spotify and upload your extended streaming history."
          />
        </div>
      ) : data ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              accent
              label="Plays"
              value={formatNumber(data.overview.totalPlays)}
              icon={Music4}
              sub={`${formatNumber(data.overview.uniqueTracks)} unique tracks`}
            />
            <StatCard
              label="Listening time"
              value={formatListeningTime(data.overview.totalMs)}
              icon={Clock3}
              sub={`avg ${formatClock(avgTrackMs)} per play`}
            />
            <StatCard
              label="Artists"
              value={formatNumber(data.overview.uniqueArtists)}
              icon={Users}
              sub="distinct in range"
            />
            <StatCard
              label="Top genre"
              value={data.topGenres[0]?.genre ?? "—"}
              icon={Disc3}
              sub={
                data.topGenres[0]
                  ? `${formatNumber(data.topGenres[0].plays)} plays`
                  : "awaiting enrichment"
              }
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              title="Listening timeline"
              description="Plays per bucket across the selected range"
            >
              <TimelineChart data={data.timeline} bucket={resolved.bucket} />
            </Panel>
            <Panel title="Top genres" description="Weighted by play count">
              <GenreBars data={data.topGenres.slice(0, 8)} />
            </Panel>
          </div>

          <div className="mt-4">
            <Panel
              title="Clock"
              description={`Plays by hour · ${timezone}`}
            >
              <HourHistogram data={data.hours} />
            </Panel>
          </div>

          <div className="mt-4">
            <Panel
              title="Top tracks & artists"
              description="Most played in range"
              action={
                <div className="inline-flex rounded-lg bg-elevated p-1">
                  <button
                    type="button"
                    onClick={() => setTab("tracks")}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      tab === "tracks"
                        ? "bg-surface text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Tracks
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("artists")}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      tab === "artists"
                        ? "bg-surface text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Artists
                  </button>
                </div>
              }
            >
              {tab === "tracks" ? (
                <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {data.topTracks.slice(0, 8).map((track, index) => (
                    <li key={track.trackId}>
                      <Link
                        to="/tracks/$trackId"
                        params={{ trackId: track.trackId }}
                        className="group flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-elevated"
                      >
                        <span className="numeral w-4 shrink-0 text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        {track.image ? (
                          <img
                            src={track.image}
                            alt={track.name}
                            loading="lazy"
                            className="h-10 w-10 shrink-0 rounded-md object-cover shadow-sm"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-elevated">
                            <Music4 className="h-4 w-4 text-muted-foreground" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{track.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {track.artistName}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-0.5 pl-2">
                          <span className="numeral rounded-full bg-elevated px-2 py-0.5 text-xs font-medium text-foreground">
                            {formatNumber(track.plays)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">plays</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {!data.topTracks.length && <EmptyState title="Nothing played yet" />}
                </ol>
              ) : data.topArtists.length ? (
                <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {data.topArtists.slice(0, 8).map((artist, index) => (
                    <li key={`${artist.artistId ?? artist.name}-${index}`}>
                      <Link
                        to="/artists/$artistName"
                        params={{ artistName: artist.name }}
                        className="group flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-elevated"
                      >
                        <span className="numeral w-4 shrink-0 text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        {artist.image ? (
                          <img
                            src={artist.image}
                            alt={artist.name}
                            loading="lazy"
                            className="h-10 w-10 shrink-0 rounded-full object-cover shadow-sm"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-elevated">
                            <Users className="h-4 w-4 text-muted-foreground" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{artist.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {formatNumber(artist.tracks)} tracks
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-0.5 pl-2">
                          <span className="numeral rounded-full bg-elevated px-2 py-0.5 text-xs font-medium text-foreground">
                            {formatNumber(artist.plays)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">plays</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState title="No artists in this range" />
              )}
            </Panel>
          </div>

        </>
      ) : null}
    </AppShell>
  );
}

function LoadingGrid() {
  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[118px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[330px] rounded-xl" />
    </div>
  );
}
