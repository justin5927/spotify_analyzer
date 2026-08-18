export type SpotifyPlaylistSummaryItem = {
  id?: string;
  name?: string;
  images?: Array<{ url?: string }>;
  owner?: { id?: string; display_name?: string };
  items?: { total?: number };
  tracks?: { total?: number };
};

export type SpotifyPlaylistTrack = {
  id?: string | null;
  name?: string;
  duration_ms?: number;
  external_ids?: { isrc?: string };
  artists?: Array<{ id?: string; name?: string }>;
  album?: { name?: string; images?: Array<{ url?: string }> };
};

export type SpotifyPlaylistEntry = {
  item?: SpotifyPlaylistTrack | null;
  track?: SpotifyPlaylistTrack | null;
};

export type PlaylistMetricStats = {
  measured: number;
  avg: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
};

export function playlistTrackTotal(item: SpotifyPlaylistSummaryItem): number {
  return item.items?.total ?? item.tracks?.total ?? 0;
}

export function playlistEntryTrack(entry: SpotifyPlaylistEntry): SpotifyPlaylistTrack | null {
  return entry.item ?? entry.track ?? null;
}

export function metricStats(values: number[]): PlaylistMetricStats {
  if (values.length === 0) return { measured: 0, avg: null, median: null, min: null, max: null };

  const sorted = [...values].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) {
    return { measured: 0, avg: null, median: null, min: null, max: null };
  }

  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid];
  const lower = sorted[mid - 1];
  const median =
    sorted.length % 2 === 0 && lower !== undefined && upper !== undefined
      ? (lower + upper) / 2
      : (upper ?? first);

  return {
    measured: sorted.length,
    avg: values.reduce((sum, value) => sum + value, 0) / values.length,
    median,
    min: first,
    max: last,
  };
}