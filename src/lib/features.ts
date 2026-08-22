export type MetricKey = "tempo" | "energy" | "danceability" | "loudness" | "brightness";
export type ChartMetricKey = MetricKey | "key";
export type GroupKey = "genre" | "artist" | "decade" | "year" | "hour" | "dow";

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit: string;
  /** Fixed axis domain when the metric is normalised, otherwise null. */
  domain: [number, number] | null;
  digits: number;
}

export const METRICS: MetricDef[] = [
  { key: "tempo", label: "Tempo", unit: "BPM", domain: null, digits: 0 },
  { key: "energy", label: "Energy", unit: "", domain: [0, 1], digits: 2 },
  { key: "danceability", label: "Danceability", unit: "", domain: [0, 1], digits: 2 },
  { key: "loudness", label: "Loudness", unit: "dB", domain: null, digits: 1 },
  { key: "brightness", label: "Brightness", unit: "Hz", domain: null, digits: 0 },
];

export const CHART_METRICS: Array<MetricDef | { key: "key"; label: "Key"; unit: ""; domain: null; digits: 0 }> = [
  ...METRICS,
  { key: "key", label: "Key", unit: "", domain: null, digits: 0 },
];

export const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "genre", label: "Genre" },
  { key: "artist", label: "Artist" },
  { key: "year", label: "Year" },
  { key: "decade", label: "Decade" },
  { key: "hour", label: "Hour of day" },
  { key: "dow", label: "Day of week" },
];

export function metricDef(key: MetricKey): MetricDef {
  return METRICS.find((metric) => metric.key === key) ?? METRICS[0]!;
}

export function formatMetric(key: MetricKey, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const def = metricDef(key);
  const rounded = value.toFixed(def.digits);
  return def.unit ? `${rounded} ${def.unit}` : rounded;
}

export const CHART_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
] as const;

export function colorFor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length]!;
}
