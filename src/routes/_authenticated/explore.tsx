import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Panel } from "@/components/panel";
import { RangePicker } from "@/components/range-picker";
import { RangeProgress } from "@/components/range-progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BreakdownBars,
  FeatureByDow,
  FeatureTimeline,
  FeatureRangeBars,
  FeatureScatter,
  GenreRadar,
  GenreTempoMatrix,
  KeyDistribution,
} from "@/components/feature-charts";
import { getFeatureExplorer, getFeatureReports } from "@/lib/explore.functions";
import { browserTimezone, resolveRange, type RangeKey } from "@/lib/ranges";
import { formatNumber } from "@/lib/format";
import {
  CHART_METRICS,
  GROUPS,
  METRICS,
  formatMetric,
  metricDef,
  type ChartMetricKey,
  type GroupKey,
  type MetricKey,
} from "@/lib/features";

export const Route = createFileRoute("/_authenticated/explore")({
  head: () => ({
    meta: [
      { title: "Explore audio features — SoundMetrics" },
      {
        name: "description",
        content:
          "Plot tempo, energy, danceability and loudness against genre, artist, hour and year across your Spotify listening history.",
      },
      { property: "og:title", content: "Explore audio features — SoundMetrics" },
      {
        property: "og:description",
        content: "Tempo versus genre, energy scatter plots and cross-cut listening stats.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Explore,
});

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
        (active
          ? "bg-primary text-primary-foreground"
          : "bg-elevated text-muted-foreground hover:text-foreground")
      }
    >
      {children}
    </button>
  );
}

function Explore() {
  const [range, setRange] = useState<RangeKey>("lifetime");
  const [metric, setMetric] = useState<MetricKey>("tempo");
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>("tempo");
  const [group, setGroup] = useState<GroupKey>("genre");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const timezone = useMemo(() => browserTimezone(), []);
  const resolved = useMemo(() => resolveRange(range), [range]);

  const reports = useQuery({
    queryKey: ["feature-reports", range, timezone, metric],
    queryFn: () => getFeatureReports({ data: { ...resolved, timezone, metric } }),
    placeholderData: keepPreviousData,
  });

  const explorer = useQuery({
    queryKey: ["feature-explorer", range, timezone, metric, group],
    queryFn: () =>
      getFeatureExplorer({ data: { ...resolved, timezone, metric, group, limit: 20 } }),
    placeholderData: keepPreviousData,
  });

  // Lifetime spans years of plays, so these reports can take several seconds.
  const busy = reports.isFetching || explorer.isFetching;


  // Preview analysis runs in the always-on background worker (authenticated layout).


  const data = reports.data;
  const isKeyChart = chartMetric === "key";
  const scatterMetric: "tempo" | "energy" | "danceability" =
    chartMetric === "tempo" || chartMetric === "danceability" ? chartMetric : "energy";
  const def = chartMetric === "key" ? { key: "key", label: "Key", unit: "", domain: null, digits: 0 } : metricDef(chartMetric === "tempo" ? "tempo" : metric);

  const radarData = useMemo(() => {
    if (!data) return [];
    const rows = data.scatter;
    const genres = selectedGenres.length
      ? selectedGenres
      : data.byGenre.slice(0, 3).map((row) => row.genre);
    const tempos = rows.map((row) => row.tempo ?? 0).filter(Boolean);
    const tempoMax = Math.max(...tempos, 200);

    return genres
      .map((genre) => {
        const subset = rows.filter((row) => row.genre === genre);
        if (!subset.length) return null;
        const avg = (pick: (row: (typeof subset)[number]) => number | null) => {
          const values = subset.map(pick).filter((value): value is number => value !== null);
          return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
        };
        return {
          genre,
          values: [
            { metric: "Tempo", value: Math.min(avg((row) => row.tempo) / tempoMax, 1) },
            { metric: "Energy", value: avg((row) => row.energy) },
            { metric: "Dance", value: avg((row) => row.danceability) },
          ],
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .slice(0, 3);
  }, [data, selectedGenres]);

  function toggleGenre(genre: string) {
    setSelectedGenres((current) =>
      current.includes(genre)
        ? current.filter((entry) => entry !== genre)
        : [...current, genre].slice(-3),
    );
  }

  const coverage = data?.coverage;

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Explore</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cross-cut tempo, energy and danceability against genre, artist and time.
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      <RangeProgress active={reports.isPending || busy} range={range} />

      {coverage && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border/70 bg-elevated/40 px-4 py-3 text-xs text-muted-foreground">
          <span>
            Tempo measured on{" "}
            <span className="numeral text-foreground">
              {formatNumber(coverage.withTempo)}
            </span>{" "}
            of {formatNumber(coverage.totalTracks)} played tracks
          </span>
          <span>
            Energy on{" "}
            <span className="numeral text-foreground">{formatNumber(coverage.withEnergy)}</span>
          </span>
          <span>
            Key on <span className="numeral text-foreground">{formatNumber(coverage.withKey)}</span>
          </span>
        </div>
      )}


      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Metric</span>
        {CHART_METRICS.map((entry) => (
          <Chip
            key={entry.key}
            active={chartMetric === entry.key}
            onClick={() => {
              if (entry.key === "key") {
                setChartMetric("key");
                return;
              }
              setMetric(entry.key);
              setChartMetric(entry.key);
            }}
          >
            {entry.label}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Group by</span>
        {GROUPS.map((entry) => (
          <Chip key={entry.key} active={group === entry.key} onClick={() => setGroup(entry.key)}>
            {entry.label}
          </Chip>
        ))}
      </div>


      {reports.isError ? (
        <Panel className="mt-5" title="Couldn't load these reports">
          <p className="text-sm text-muted-foreground">
            {(reports.error as Error).message}
          </p>
          <button
            type="button"
            onClick={() => void reports.refetch()}
            className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
          >
            Try again
          </button>
        </Panel>
      ) : reports.isPending || !data ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Skeleton className="h-[320px] rounded-xl" />
            <Skeleton className="h-[320px] rounded-xl" />
          </div>
          <Skeleton className="h-[340px] rounded-xl" />
          <div className="grid gap-4 xl:grid-cols-2">
            <Skeleton className="h-[300px] rounded-xl" />
            <Skeleton className="h-[300px] rounded-xl" />
          </div>
        </div>
      ) : (

        <div
          className={
            "mt-5 space-y-4 transition-opacity " + (busy ? "pointer-events-none opacity-60" : "")
          }
        >

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title={`${def.label} by genre`}
              description="Median with the middle 50% of tracks shaded"
            >
              <FeatureRangeBars data={data.byGenre} metric={metric} />
            </Panel>
            <Panel title="Genre × tempo bands" description="Play counts per 10 BPM band">
              <GenreTempoMatrix data={data.genreTempoMatrix} />
            </Panel>
          </div>

          <Panel
            title={isKeyChart ? "Key distribution" : `${metricDef(scatterMetric).label} vs tempo`}
            description={isKeyChart ? "Most common keys across the selected range" : "One dot per track; bigger dots are played more often"}
          >
            {isKeyChart ? (
              <KeyDistribution data={data.keyDistribution} />
            ) : (
              <FeatureScatter data={data.scatter} metric={scatterMetric} />
            )}
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Time of day" description="Average feature levels through the day">
              <FeatureTimeline
                data={data.featureTimeline}
                formatLabel={(bucket: string) => {
                  const date = new Date(bucket);
                  if (Number.isNaN(date.getTime())) return bucket;
                  return date.toLocaleTimeString([], { hour: "numeric" });
                }}
              />
            </Panel>
            <Panel title="Day of week" description="Average feature levels by weekday">
              <FeatureByDow data={data.byDow} />
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title="Genre fingerprints"
              description="Pick up to three genres to compare"
              action={
                <div className="flex max-w-[260px] flex-wrap justify-end gap-1">
                  {data.byGenre.slice(0, 8).map((row) => (
                    <button
                      key={row.genre}
                      type="button"
                      onClick={() => toggleGenre(row.genre)}
                      className={
                        "rounded-md px-2 py-1 text-[11px] transition-colors " +
                        (selectedGenres.includes(row.genre)
                          ? "bg-primary text-primary-foreground"
                          : "bg-elevated text-muted-foreground hover:text-foreground")
                      }
                    >
                      {row.genre}
                    </button>
                  ))}
                </div>
              }
            >
              <GenreRadar data={radarData} />
            </Panel>

            <Panel
              title={`${def.label} by ${GROUPS.find((entry) => entry.key === group)?.label.toLowerCase()}`}
              description="Average across plays in this range"
            >
              {explorer.isPending ? (
                <Skeleton className="h-[280px] rounded-lg" />
              ) : (
                <BreakdownBars data={explorer.data ?? []} metric={metric} />
              )}
            </Panel>
          </div>

          <Panel title="Breakdown table" description="Sorted by plays">
            <div className="scrollbar-slim overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2 font-medium">
                      {GROUPS.find((entry) => entry.key === group)?.label}
                    </th>
                    <th className="pb-2 text-right font-medium">Plays</th>
                    <th className="pb-2 text-right font-medium">Tracks</th>
                    <th className="pb-2 text-right font-medium">Avg {def.label.toLowerCase()}</th>
                    <th className="pb-2 text-right font-medium">Median</th>
                    <th className="pb-2 text-right font-medium">Measured plays</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(explorer.data ?? []).map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 pr-3">{row.label}</td>
                      <td className="numeral py-2 text-right">{formatNumber(row.plays)}</td>
                      <td className="numeral py-2 text-right text-muted-foreground">
                        {formatNumber(row.tracks)}
                      </td>
                      <td className="numeral py-2 text-right">{formatMetric(metric, row.avg)}</td>
                      <td className="numeral py-2 text-right text-muted-foreground">
                        {formatMetric(metric, row.median)}
                      </td>
                      <td className="numeral py-2 text-right text-muted-foreground">
                        {formatNumber(row.measured)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
