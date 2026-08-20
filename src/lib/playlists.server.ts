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

export type UnavailablePlaylistAnalysis = {
  id: string;
  name: string;
  image: null;
  totalTracks: number;
  withIsrc: number;
  measuredTempo: number;
  measuredEnergy: number;
  tempo: PlaylistMetricStats;
  energy: PlaylistMetricStats;
  danceability: PlaylistMetricStats;
  loudness: PlaylistMetricStats;
  brightness: PlaylistMetricStats;
  tempoHistogram: Array<{ bucket: number; tracks: number }>;
  keys: Array<{ songKey: string; tracks: number }>;
  topArtists: Array<{ name: string; tracks: number }>;
  extremes: { fastest: null; slowest: null };
  unavailable: string;
};

export function unavailablePlaylist(id: string, reason: string): UnavailablePlaylistAnalysis {
  const emptyStats = (): PlaylistMetricStats => ({
    measured: 0,
    avg: null,
    median: null,
    min: null,
    max: null,
  });

  return {
    id,
    name: "Unavailable playlist",
    image: null,
    totalTracks: 0,
    withIsrc: 0,
    measuredTempo: 0,
    measuredEnergy: 0,
    tempo: emptyStats(),
    energy: emptyStats(),
    danceability: emptyStats(),
    loudness: emptyStats(),
    brightness: emptyStats(),
    tempoHistogram: [],
    keys: [],
    topArtists: [],
    extremes: { fastest: null, slowest: null },
    unavailable: reason,
  };
}

export function playlistTrackTotal(item: SpotifyPlaylistSummaryItem): number {
  return item.items?.total ?? item.tracks?.total ?? 0;
}

export function isPlayablePlaylistSummary(
  item: SpotifyPlaylistSummaryItem,
  me?: string | null,
): boolean {
  if (!item?.id) return false;
  if (item.owner?.id === "spotify") return false;
  if (me && item.owner?.id === me) return true;
  return true;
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

/**
 * Spotify refuses editorial/algorithmic playlists for apps (403/404). Probe each
 * candidate cheaply so unusable playlists never reach the picker.
 */
export async function filterAccessiblePlaylists<T extends { id: string }>(
  items: T[],
  probe: (id: string) => Promise<unknown>,
  concurrency = 8,
): Promise<T[]> {
  const keep: boolean[] = new Array(items.length).fill(false);
  let cursor = 0;

  const worker = async () => {
    for (;;) {
      const index = cursor++;
      const item = items[index];
      if (!item) return;
      try {
        await probe(item.id);
        keep[index] = true;
      } catch {
        keep[index] = false;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return items.filter((_, index) => keep[index]);
}
