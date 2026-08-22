import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import { EmptyState } from "@/components/panel";
import { DAY_LABELS, formatNumber } from "@/lib/format";
import { colorFor, formatMetric, metricDef, type MetricKey } from "@/lib/features";

const AXIS = { stroke: "var(--color-muted-foreground)", fontSize: 11 } as const;

function TooltipShell({ label, rows }: { label: string; rows: [string, string][] }) {
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 shadow-xl">
      <p className="text-xs font-semibold">{label}</p>
      {rows.map(([key, value]) => (
        <p key={key} className="mt-0.5 text-xs text-muted-foreground">
          {key}: <span className="text-foreground">{value}</span>
        </p>
      ))}
    </div>
  );
}

export interface GenreFeatureRow {
  genre: string;
  plays: number;
  tracks: number;
  p25: number | null;
  median: number | null;
  p75: number | null;
  avg: number | null;
}

/** Median value per genre with a p25–p75 spread bar. */
export function FeatureRangeBars({
  data,
  metric,
}: {
  data: GenreFeatureRow[];
  metric: MetricKey;
}) {
  const rows = data
    .filter((row) => row.median !== null)
    .sort((a, b) => (b.median ?? 0) - (a.median ?? 0));

  if (!rows.length)
    return (
      <EmptyState
        title="Not enough measured tracks"
        hint="This chart fills in as tempo and audio features are resolved for your library."
      />
    );

  const low = Math.min(...rows.map((row) => row.p25 ?? row.median ?? 0));
  const high = Math.max(...rows.map((row) => row.p75 ?? row.median ?? 1));
  const span = high - low || 1;
  const pct = (value: number) => ((value - low) / span) * 100;

  return (
    <ul className="space-y-3">
      {rows.map((row, index) => {
        const left = pct(row.p25 ?? row.median!);
        const right = pct(row.p75 ?? row.median!);
        return (
          <li key={row.genre}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm">{row.genre}</span>
              <span className="numeral shrink-0 text-xs text-muted-foreground">
                {formatMetric(metric, row.median)} · {formatNumber(row.tracks)} tracks
              </span>
            </div>
            <div className="relative mt-1.5 h-2.5 rounded-full bg-elevated">
              <div
                className="absolute inset-y-0 rounded-full opacity-40"
                style={{
                  left: `${left}%`,
                  width: `${Math.max(right - left, 1.5)}%`,
                  background: colorFor(index),
                }}
              />
              <span
                className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded"
                style={{ left: `${pct(row.median!)}%`, background: colorFor(index) }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Genres x 10 BPM tempo bands, shaded by play count. */
export function GenreTempoMatrix({
  data,
}: {
  data: { genre: string; bucket: number; plays: number }[];
}) {
  if (!data.length)
    return <EmptyState title="No tempo data yet" hint="Tempo is looked up hourly in the background." />;

  const genres = Array.from(new Set(data.map((row) => row.genre)));
  const buckets = Array.from(new Set(data.map((row) => row.bucket))).sort((a, b) => a - b);
  const peak = Math.max(...data.map((row) => row.plays));
  const lookup = new Map(data.map((row) => [`${row.genre}|${row.bucket}`, row.plays]));

  return (
    <div className="scrollbar-slim overflow-x-auto">
      <table className="w-full min-w-[520px] border-separate border-spacing-[2px] text-xs">
        <thead>
          <tr>
            <th />
            {buckets.map((bucket) => (
              <th key={bucket} className="pb-1 font-medium text-muted-foreground">
                {bucket}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {genres.map((genre) => (
            <tr key={genre}>
              <td className="max-w-[140px] truncate pr-2 text-right text-muted-foreground">
                {genre}
              </td>
              {buckets.map((bucket) => {
                const plays = lookup.get(`${genre}|${bucket}`) ?? 0;
                return (
                  <td key={bucket}>
                    <div
                      title={`${genre} · ${bucket}–${bucket + 9} BPM · ${formatNumber(plays)} plays`}
                      className="h-6 rounded"
                      style={{
                        background: plays
                          ? "var(--color-chart-1)"
                          : "var(--color-elevated)",
                        opacity: plays ? 0.2 + (plays / peak) * 0.8 : 1,
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">Columns are tempo bands in BPM.</p>
    </div>
  );
}

export interface ScatterRow {
  trackId: string;
  name: string;
  artistName: string | null;
  genre: string | null;
  tempo: number | null;
  energy: number | null;
  danceability?: number | null;
  plays: number;
}

/** Energy against tempo, one point per track, coloured by top genres. */
export function FeatureScatter({
  data,
  metric = "energy",
}: {
  data: ScatterRow[];
  metric?: Exclude<MetricKey, "loudness" | "brightness">;
}) {
  const valueKey = metric === "tempo" ? "tempo" : metric === "danceability" ? "danceability" : "energy";
  const points = data.filter((row) => row.tempo !== null && row[valueKey] !== null);
  if (!points.length)
    return (
      <EmptyState
        title={`No tracks with both tempo and ${metricDef(valueKey).label.toLowerCase()} yet`}
        hint="Energy and danceability are resolved in the background; tempo is added from the hourly lookup."
      />
    );

  const counts = new Map<string, number>();
  for (const row of points) {
    const genre = row.genre ?? "Unknown";
    counts.set(genre, (counts.get(genre) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre]) => genre);

  const series = [...top, "Other"].map((genre, index) => ({
    genre,
    color: genre === "Other" ? "var(--color-muted-foreground)" : colorFor(index),
    rows: points.filter((row) =>
      genre === "Other" ? !top.includes(row.genre ?? "Unknown") : (row.genre ?? "Unknown") === genre,
    ),
  }));

  return (
    <div>
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis
            type="number"
            dataKey="tempo"
            name="Tempo"
            unit=" BPM"
            tickLine={false}
            axisLine={false}
            domain={["dataMin - 5", "dataMax + 5"]}
            {...AXIS}
          />
          <YAxis
            type="number"
            dataKey={valueKey}
            name={metricDef(valueKey).label}
            domain={metricDef(valueKey).domain ?? [0, 1]}
            tickLine={false}
            axisLine={false}
            width={48}
            {...AXIS}
          />
          <ZAxis type="number" dataKey="plays" range={[24, 260]} />
          <Tooltip
            cursor={{ stroke: "var(--color-border)" }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as ScatterRow | undefined;
              if (!active || !point) return null;
              return (
                <TooltipShell
                  label={point.name}
                  rows={[
                    ["Artist", point.artistName ?? "—"],
                    ["Genre", point.genre ?? "—"],
                    ["Tempo", `${Math.round(point.tempo ?? 0)} BPM`],
                    [
                      metricDef(valueKey).label,
                      valueKey === "tempo"
                        ? `${Math.round(point.tempo ?? 0)} BPM`
                        : (point[valueKey] ?? 0).toFixed(metricDef(valueKey).digits),
                    ],
                    ["Plays", formatNumber(point.plays)],
                  ]}
                />
              );
            }}
          />
          {series
            .filter((entry) => entry.rows.length)
            .map((entry) => (
              <Scatter key={entry.genre} data={entry.rows} fill={entry.color} fillOpacity={0.65} />
            ))}
        </ScatterChart>
      </ResponsiveContainer>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series
          .filter((entry) => entry.rows.length)
          .map((entry) => (
            <li key={entry.genre} className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: entry.color }}
                aria-hidden
              />
              {entry.genre}
            </li>
          ))}
      </ul>
    </div>
  );
}

/** Average tempo / energy / danceability across time buckets. */
export function FeatureTimeline({
  data,
  formatLabel,
}: {
  data: {
    bucket: string;
    avgTempo: number | null;
    avgEnergy: number | null;
    avgDanceability: number | null;
    plays: number;
  }[];
  formatLabel: (iso: string) => string;
}) {
  if (!data.length)
    return <EmptyState title="No measured plays in this range" hint="Try a longer range." />;

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="bucket"
          tickFormatter={formatLabel}
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          {...AXIS}
        />
        <YAxis yAxisId="tempo" tickLine={false} axisLine={false} width={48} {...AXIS} />
        <YAxis
          yAxisId="norm"
          orientation="right"
          domain={[0, 1]}
          tickLine={false}
          axisLine={false}
          width={40}
          {...AXIS}
        />
        <Tooltip
          cursor={{ stroke: "var(--color-border)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as
              | {
                  bucket: string;
                  avgTempo: number | null;
                  avgEnergy: number | null;
                  avgDanceability: number | null;
                  plays: number;
                }
              | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={formatLabel(point.bucket)}
                rows={[
                  ["Tempo", point.avgTempo ? `${point.avgTempo} BPM` : "—"],
                  ["Energy", point.avgEnergy?.toFixed(2) ?? "—"],
                  ["Danceability", point.avgDanceability?.toFixed(2) ?? "—"],
                  ["Plays", formatNumber(point.plays)],
                ]}
              />
            );
          }}
        />
        <Line
          yAxisId="tempo"
          type="monotone"
          dataKey="avgTempo"
          stroke="var(--color-chart-1)"
          strokeWidth={2}
          dot={false}
          connectNulls
        />
        <Line
          yAxisId="norm"
          type="monotone"
          dataKey="avgEnergy"
          stroke="var(--color-chart-3)"
          strokeWidth={2}
          dot={false}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Compare up to three genres across normalised audio features. */
export function GenreRadar({
  data,
}: {
  data: { genre: string; values: { metric: string; value: number }[] }[];
}) {
  if (!data.length)
    return (
      <EmptyState
        title="Nothing to compare yet"
        hint="Pick genres once energy and danceability have been measured."
      />
    );

  const metrics = data[0]!.values.map((entry) => entry.metric);
  const rows = metrics.map((metric) => {
    const row: Record<string, string | number> = { metric };
    for (const genre of data) {
      row[genre.genre] = genre.values.find((entry) => entry.metric === metric)?.value ?? 0;
    }
    return row;
  });

  return (
    <ResponsiveContainer width="100%" height={280}>
      <RadarChart data={rows} outerRadius="72%">
        <PolarGrid stroke="var(--color-border)" />
        <PolarAngleAxis dataKey="metric" tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }} />
        <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
        <Tooltip
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            return (
              <TooltipShell
                label={String(label)}
                rows={payload.map((entry) => [
                  String(entry.name),
                  Number(entry.value ?? 0).toFixed(2),
                ])}
              />
            );
          }}
        />
        {data.map((genre, index) => (
          <Radar
            key={genre.genre}
            name={genre.genre}
            dataKey={genre.genre}
            stroke={colorFor(index)}
            fill={colorFor(index)}
            fillOpacity={0.18}
            strokeWidth={2}
          />
        ))}
      </RadarChart>
    </ResponsiveContainer>
  );
}

const KEY_ORDER = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];

/** Musical keys ordered around the circle of fifths. */
export function KeyDistribution({
  data,
}: {
  data: { songKey: string; plays: number; tracks: number }[];
}) {
  if (!data.length)
    return <EmptyState title="No key readings yet" hint="Musical key arrives with the tempo lookup." />;

  const rows = [...data].sort((a, b) => {
    const ai = KEY_ORDER.findIndex((key) => a.songKey.startsWith(key));
    const bi = KEY_ORDER.findIndex((key) => b.songKey.startsWith(key));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  const peak = Math.max(...rows.map((row) => row.plays));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows} margin={{ top: 4, right: 4, left: -18, bottom: 20 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="songKey"
          tickLine={false}
          axisLine={false}
          interval={0}
          angle={-35}
          textAnchor="end"
          height={52}
          tickMargin={8}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--color-elevated)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as
              | { songKey: string; plays: number; tracks: number }
              | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={point.songKey}
                rows={[
                  ["Plays", formatNumber(point.plays)],
                  ["Tracks", formatNumber(point.tracks)],
                ]}
              />
            );
          }}
        />
        <Bar dataKey="plays" radius={[3, 3, 0, 0]}>
          {rows.map((row) => (
            <Cell
              key={row.songKey}
              fill={row.songKey.toLowerCase().includes("min") ? "var(--color-chart-4)" : "var(--color-chart-1)"}
              fillOpacity={peak ? 0.35 + (row.plays / peak) * 0.65 : 0.5}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Tempo and energy averages per weekday. */
export function FeatureByDow({
  data,
}: {
  data: { dow: number; avgTempo: number | null; avgEnergy: number | null; plays: number }[];
}) {
  const filled = Array.from({ length: 7 }, (_, dow) => {
    const row = data.find((entry) => entry.dow === dow);
    return {
      day: DAY_LABELS[dow] ?? String(dow),
      avgTempo: row?.avgTempo ?? null,
      avgEnergy: row?.avgEnergy ?? null,
      plays: row?.plays ?? 0,
    };
  });
  if (!data.length)
    return <EmptyState title="No measured plays yet" hint="Comes online with tempo and energy data." />;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={filled} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis dataKey="day" tickLine={false} axisLine={false} {...AXIS} />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--color-elevated)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as
              | { day: string; avgTempo: number | null; avgEnergy: number | null; plays: number }
              | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={point.day}
                rows={[
                  ["Tempo", point.avgTempo ? `${point.avgTempo} BPM` : "—"],
                  ["Energy", point.avgEnergy?.toFixed(2) ?? "—"],
                  ["Plays", formatNumber(point.plays)],
                ]}
              />
            );
          }}
        />
        <Bar dataKey="avgTempo" fill="var(--color-chart-2)" fillOpacity={0.75} radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Generic metric-per-grouping bars for the Explore controls. */
export function BreakdownBars({
  data,
  metric,
}: {
  data: { label: string; avg: number | null; median: number | null; plays: number; measured: number }[];
  metric: MetricKey;
}) {
  const rows = data.filter((row) => row.avg !== null);
  if (!rows.length)
    return (
      <EmptyState
        title="No measurements for this combination"
        hint="Try a different metric, grouping, or a wider date range."
      />
    );

  const def = metricDef(metric);
  const values = rows.map((row) => row.avg!);
  const min = def.domain ? def.domain[0] : Math.min(...values);
  const max = def.domain ? def.domain[1] : Math.max(...values);
  const span = max - min || 1;

  return (
    <ul className="space-y-2.5">
      {rows.map((row, index) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm">{row.label}</span>
            <span className="numeral shrink-0 text-xs text-muted-foreground">
              {formatMetric(metric, row.avg)}
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-elevated">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(((row.avg! - min) / span) * 100, 2)}%`,
                background: colorFor(index),
                opacity: 0.85,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
