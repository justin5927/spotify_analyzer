import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { ListMusic, Music4 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel, StatCard } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { KeyDistribution } from "@/components/feature-charts";
import { formatNumber } from "@/lib/format";
import { colorFor } from "@/lib/features";
import {
  analyzePlaylists,
  listSpotifyPlaylists,
  type PlaylistAnalysis,
} from "@/lib/playlists.functions";

export const Route = createFileRoute("/_authenticated/playlists")({
  head: () => ({
    meta: [
      { title: "Playlist analysis — SoundMetrics" },
      {
        name: "description",
        content:
          "Pick playlists from your Spotify account and compare their tempo, key, energy and danceability profiles side by side.",
      },
      { property: "og:title", content: "Playlist analysis — SoundMetrics" },
      {
        property: "og:description",
        content: "Audio profiles and side-by-side comparison for your Spotify playlists.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Playlists,
});

const MAX_SELECTED = 3;

function fmt(value: number | null, digits = 0, unit = "") {
  if (value === null || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function Playlists() {
  const fetchPlaylists = useServerFn(listSpotifyPlaylists);
  const analyze = useServerFn(analyzePlaylists);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const playlists = useQuery({
    queryKey: ["spotify-playlists"],
    queryFn: () => fetchPlaylists({ data: undefined as never }),
    staleTime: 5 * 60_000,
  });

  const report = useMutation({
    mutationFn: (playlistIds: string[]) => analyze({ data: { playlistIds } }),
  });

  const filtered = useMemo(() => {
    const items = playlists.data?.playlists ?? [];
    const needle = search.trim().toLowerCase();
    return needle ? items.filter((item) => item.name.toLowerCase().includes(needle)) : items;
  }, [playlists.data, search]);

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length >= MAX_SELECTED
          ? current
          : [...current, id],
    );
  }

  const results = report.data ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <header>
          <h1 className="font-display text-2xl font-bold tracking-tight">Playlists</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick up to {MAX_SELECTED} playlists from your Spotify account and compare their audio
            profiles. Anything we haven&apos;t measured yet joins the enrichment queue automatically.
          </p>
        </header>

        <Panel
          title="Your Spotify playlists"
          description={`${formatNumber(playlists.data?.playlists.length ?? 0)} playlists · ${selected.length}/${MAX_SELECTED} selected`}
          action={
            <div className="flex items-center gap-2">
              {selected.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                disabled={selected.length === 0 || report.isPending}
                onClick={() => report.mutate(selected)}
              >
                {report.isPending ? "Analyzing…" : "Analyze"}
              </Button>
            </div>
          }
        >
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search playlists"
            className="mb-4 max-w-xs"
          />

          {playlists.data?.needsReconnect && (
            <div className="mb-4 rounded-xl border border-border/70 bg-elevated/40 p-3 text-sm text-muted-foreground">
              Your Spotify connection was made before playlist access was requested. Sign out and
              sign back in with Spotify to grant it.
            </div>
          )}

          {playlists.isLoading ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-16 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No playlists found"
              hint="If you just granted playlist access, sign out and back in to refresh the Spotify permissions."
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((item) => {
                const active = selected.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggle(item.id)}
                    className={
                      "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors " +
                      (active
                        ? "border-primary bg-primary/10"
                        : "border-border/70 bg-elevated/40 hover:border-border hover:bg-elevated")
                    }
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated">
                        <ListMusic className="h-4 w-4 text-muted-foreground" />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{item.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatNumber(item.tracks)} tracks
                        {item.owner ? ` · ${item.owner}` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        {report.isError && (
          <Panel title="Analysis failed">
            <p className="text-sm text-muted-foreground">
              {report.error instanceof Error ? report.error.message : "Something went wrong."}
            </p>
            <Button size="sm" className="mt-3" onClick={() => report.mutate(selected)}>
              Try again
            </Button>
          </Panel>
        )}

        {report.isPending && <Skeleton className="h-64 w-full rounded-xl" />}

        {results.length > 0 && !report.isPending && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Playlists"
                value={formatNumber(results.length)}
                icon={ListMusic}
                accent
              />
              <StatCard
                label="Tracks"
                value={formatNumber(results.reduce((sum, row) => sum + row.totalTracks, 0))}
                icon={Music4}
              />
              <StatCard
                label="Tempo measured"
                value={formatNumber(results.reduce((sum, row) => sum + row.measuredTempo, 0))}
                sub="tracks with a BPM reading"
                icon={Music4}
              />
              <StatCard
                label="Energy measured"
                value={formatNumber(results.reduce((sum, row) => sum + row.measuredEnergy, 0))}
                sub="from preview analysis"
                icon={Music4}
              />
            </div>

            {results.length > 1 && <Comparison results={results} />}

            {results.map((playlist, index) => (
              <PlaylistReport key={playlist.id} playlist={playlist} index={index} />
            ))}
          </>
        )}
      </div>
    </AppShell>
  );
}

function Comparison({ results }: { results: PlaylistAnalysis[] }) {
  const axes = [
    { key: "tempo" as const, label: "Tempo", max: 180 },
    { key: "energy" as const, label: "Energy", max: 1 },
    { key: "danceability" as const, label: "Danceability", max: 1 },
    { key: "brightness" as const, label: "Brightness", max: 6000 },
  ];

  const radarData = axes.map((axis) => {
    const point: Record<string, string | number> = { axis: axis.label };
    for (const playlist of results) {
      const value = playlist[axis.key].avg;
      point[playlist.name] = value === null ? 0 : Math.min(100, (value / axis.max) * 100);
    }
    return point;
  });

  return (
    <Panel
      title="Side by side"
      description="Averages normalised to a common scale, plus the raw numbers below."
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <ResponsiveContainer width="100%" height={280}>
          <RadarChart data={radarData} outerRadius="70%">
            <PolarGrid stroke="var(--color-border)" />
            <PolarAngleAxis
              dataKey="axis"
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
            />
            {results.map((playlist, index) => (
              <Radar
                key={playlist.id}
                name={playlist.name}
                dataKey={playlist.name}
                stroke={colorFor(index)}
                fill={colorFor(index)}
                fillOpacity={0.18}
              />
            ))}
            <Legend wrapperStyle={{ fontSize: 11 }} />
          </RadarChart>
        </ResponsiveContainer>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-widest text-muted-foreground">
                <th className="pb-2 pr-3 font-medium">Playlist</th>
                <th className="pb-2 pr-3 font-medium">Tracks</th>
                <th className="pb-2 pr-3 font-medium">Tempo</th>
                <th className="pb-2 pr-3 font-medium">Energy</th>
                <th className="pb-2 pr-3 font-medium">Dance</th>
                <th className="pb-2 font-medium">Loudness</th>
              </tr>
            </thead>
            <tbody>
              {results.map((playlist, index) => (
                <tr key={playlist.id} className="border-t border-border/70">
                  <td className="py-2 pr-3">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: colorFor(index) }}
                      />
                      <span className="max-w-[180px] truncate">{playlist.name}</span>
                    </span>
                  </td>
                  <td className="numeral py-2 pr-3">{formatNumber(playlist.totalTracks)}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.tempo.avg, 0, "BPM")}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.energy.avg, 2)}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.danceability.avg, 2)}</td>
                  <td className="numeral py-2">{fmt(playlist.loudness.avg, 1, "dB")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

function PlaylistReport({ playlist, index }: { playlist: PlaylistAnalysis; index: number }) {
  if (playlist.unavailable) {
    return (
      <Panel title="Playlist unavailable" description="Spotify blocked this one">
        <EmptyState title="Can't read this playlist" hint={playlist.unavailable} />
      </Panel>
    );
  }

  const coverage =
    playlist.totalTracks === 0
      ? 0
      : Math.round((playlist.measuredTempo / playlist.totalTracks) * 100);



  return (
    <Panel
      title={playlist.name}
      description={`${formatNumber(playlist.totalTracks)} tracks · ${formatNumber(
        playlist.measuredTempo,
      )} with tempo (${coverage}%) · median ${fmt(playlist.tempo.median, 0, "BPM")}`}
      action={
        playlist.image ? (
          <img src={playlist.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
        ) : null
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Tempo spread
          </p>
          {playlist.tempoHistogram.length === 0 ? (
            <EmptyState
              title="No tempo readings yet"
              hint="Keep this tab open on the Data page to measure preview clips, or wait for the hourly lookup."
            />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={playlist.tempoHistogram}
                margin={{ top: 4, right: 4, left: -18, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="bucket"
                  tickLine={false}
                  axisLine={false}
                  stroke="var(--color-muted-foreground)"
                  fontSize={11}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  stroke="var(--color-muted-foreground)"
                  fontSize={11}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-elevated)" }}
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: number) => [formatNumber(value), "Tracks"]}
                  labelFormatter={(label: number) => `${label}–${label + 9} BPM`}
                />
                <Bar dataKey="tracks" fill={colorFor(index)} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Keys
          </p>
          <KeyDistribution
            data={playlist.keys.map((row) => ({
              songKey: row.songKey,
              plays: row.tracks,
              tracks: row.tracks,
            }))}
          />
        </div>
      </div>

      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Tempo range</p>
          <p className="numeral mt-1 font-semibold">
            {fmt(playlist.tempo.min, 0)}–{fmt(playlist.tempo.max, 0, "BPM")}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Fastest</p>
          <p className="mt-1 truncate font-medium">
            {playlist.extremes.fastest
              ? `${playlist.extremes.fastest.name} · ${fmt(playlist.extremes.fastest.tempo, 0, "BPM")}`
              : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Slowest</p>
          <p className="mt-1 truncate font-medium">
            {playlist.extremes.slowest
              ? `${playlist.extremes.slowest.name} · ${fmt(playlist.extremes.slowest.tempo, 0, "BPM")}`
              : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Top artists</p>
          <p className="mt-1 truncate font-medium">
            {playlist.topArtists
              .slice(0, 3)
              .map((artist) => artist.name)
              .join(", ") || "—"}
          </p>
        </div>
      </div>
    </Panel>
  );
}
