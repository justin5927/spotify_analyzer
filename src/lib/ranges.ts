export type Bucket = "hour" | "day" | "week" | "month";

export type RangeKey = "24h" | "7d" | "30d" | "90d" | "365d" | "lifetime";

export interface RangeOption {
  key: RangeKey;
  label: string;
  days: number | null;
  bucket: Bucket;
}

export const RANGE_OPTIONS: RangeOption[] = [
  { key: "24h", label: "24h", days: 1, bucket: "hour" },
  { key: "7d", label: "7 days", days: 7, bucket: "day" },
  { key: "30d", label: "30 days", days: 30, bucket: "day" },
  { key: "90d", label: "90 days", days: 90, bucket: "day" },
  { key: "365d", label: "1 year", days: 365, bucket: "week" },
  { key: "lifetime", label: "Lifetime", days: null, bucket: "month" },
];

/** Rough time each range takes to come back; drives the loading bar's pacing. */
export const RANGE_EXPECTED_MS: Record<RangeKey, number> = {
  "24h": 600,
  "7d": 600,
  "30d": 900,
  "90d": 1500,
  "365d": 3000,
  lifetime: 8000,
};

export const EPOCH = "1970-01-01T00:00:00.000Z";

export function resolveRange(key: RangeKey): { from: string; to: string; bucket: Bucket } {
  const option = RANGE_OPTIONS.find((entry) => entry.key === key) ?? RANGE_OPTIONS[2]!;
  const to = new Date().toISOString();
  const from =
    option.days === null
      ? EPOCH
      : new Date(Date.now() - option.days * 24 * 60 * 60 * 1000).toISOString();
  return { from, to, bucket: option.bucket };
}

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatBucketLabel(iso: string, bucket: Bucket): string {
  const date = new Date(iso);
  if (bucket === "hour")
    return date.toLocaleTimeString(undefined, { hour: "numeric", hour12: true });
  if (bucket === "month")
    return date.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
