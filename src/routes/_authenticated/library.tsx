import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { RangePicker } from "@/components/range-picker";
import { RangeProgress } from "@/components/range-progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { getDashboard } from "@/lib/stats.functions";
import { browserTimezone, resolveRange, type RangeKey } from "@/lib/ranges";
import { formatListeningTime, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({
    meta: [
      { title: "Library — SoundMetrics" },
      {
        name: "description",
        content:
          "Browse your most played tracks and artists across any window of your Spotify listening history.",
      },
      { property: "og:title", content: "Library — SoundMetrics" },
      {
        property: "og:description",
        content: "Your most played tracks and artists across any listening window.",
      },
    ],
  }),
  component: Library,
});

function Cover({ url, alt }: { url: string | null; alt: string }) {
  if (!url) return <span className="h-10 w-10 shrink-0 rounded-md bg-elevated" />;
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className="h-10 w-10 shrink-0 rounded-md object-cover"
    />
  );
}

function Library() {
  const [range, setRange] = useState<RangeKey>("lifetime");
  const timezone = useMemo(() => browserTimezone(), []);
  const resolved = useMemo(() => resolveRange(range), [range]);

  const dashboard = useQuery({
    queryKey: ["dashboard", range, timezone],
    queryFn: () => getDashboard({ data: { ...resolved, timezone } }),
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const data = dashboard.data;

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Library</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your most played tracks and artists in the selected window.
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      <RangeProgress active={dashboard.isPending || dashboard.isFetching} range={range} />

      {dashboard.isPending ? (
        <Skeleton className="mt-6 h-[520px] rounded-xl" />
      ) : dashboard.isError ? (
        <div className="mt-8">
          <EmptyState
            title="Couldn't load this range"
            hint="The query took too long. Try again, or pick a shorter range."
          />
        </div>
      ) : (

        <Tabs defaultValue="tracks" className="mt-6">
          <TabsList>
            <TabsTrigger value="tracks">Tracks</TabsTrigger>
            <TabsTrigger value="artists">Artists</TabsTrigger>
          </TabsList>

          <TabsContent value="tracks" className="mt-4">
            <Panel>
              {data?.topTracks.length ? (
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
                        <Cover url={track.image} alt={track.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{track.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {track.artistName}
                            {track.tempo ? ` · ${Math.round(track.tempo)} BPM` : ""}
                            {track.songKey ? ` · ${track.songKey}` : ""}
                            {track.energy !== null ? ` · energy ${track.energy.toFixed(2)}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="numeral block text-sm">
                            {formatNumber(track.plays)}
                          </span>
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
          </TabsContent>

          <TabsContent value="artists" className="mt-4">
            <Panel>
              {data?.topArtists.length ? (
                <ol className="divide-y divide-border">
                  {data.topArtists.map((artist, index) => (
                    <li key={artist.artistId ?? artist.name}>
                      <Link
                        to="/artists/$artistName"
                        params={{ artistName: encodeURIComponent(artist.name) }}
                        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-elevated"
                      >
                        <span className="numeral w-6 shrink-0 text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        <Cover url={artist.image} alt={artist.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{artist.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {formatNumber(artist.tracks)} tracks
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="numeral block text-sm">
                            {formatNumber(artist.plays)}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {formatListeningTime(artist.msPlayed)}
                          </span>
                        </span>
                      </Link>
                    </li>

                  ))}
                </ol>
              ) : (
                <EmptyState title="No artists in this range" />
              )}
            </Panel>
          </TabsContent>
        </Tabs>
      )}
    </AppShell>
  );
}
