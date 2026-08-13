// Lane 1: background audio features from the free AcousticBrainz dataset,
// reached through MusicBrainz recording IDs. No API key, no cost, but
// coverage thins out on very new or obscure releases.

const MUSICBRAINZ_API = "https://musicbrainz.org/ws/2";
const ACOUSTICBRAINZ_API = "https://acousticbrainz.org/api/v1";
const USER_AGENT = "SoundMetrics/1.0 (https://tempo-tapestry-tracker.lovable.app)";

export type AudioFeatures = {
  tempo: number | null;
  tempoConfidence: number | null;
  songKey: string | null;
  energy: number | null;
  loudness: number | null;
  spectralCentroid: number | null;
  danceability: number | null;
};

async function mbFetch(path: string): Promise<unknown | null> {
  const response = await fetch(`${MUSICBRAINZ_API}${path}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!response.ok) return null;
  return response.json();
}

/** Resolves a MusicBrainz recording id from an ISRC, falling back to a name search. */
export async function findRecordingId(
  isrc: string | null,
  trackName?: string | null,
  artistName?: string | null,
): Promise<string | null> {
  if (isrc) {
    const body = (await mbFetch(`/isrc/${encodeURIComponent(isrc)}?fmt=json`)) as {
      recordings?: Array<{ id?: string }>;
    } | null;
    const id = body?.recordings?.[0]?.id;
    if (id) return id;
  }

  if (!trackName) return null;
  const query = [
    `recording:"${trackName.replace(/"/g, "")}"`,
    artistName ? `artist:"${artistName.replace(/"/g, "")}"` : null,
  ]
    .filter(Boolean)
    .join(" AND ");
  const body = (await mbFetch(
    `/recording?query=${encodeURIComponent(query)}&limit=1&fmt=json`,
  )) as { recordings?: Array<{ id?: string }> } | null;
  return body?.recordings?.[0]?.id ?? null;
}

/**
 * Resolves many ISRCs at once with a single MusicBrainz search request, so the
 * 1 req/s rate limit covers a whole chunk instead of a single track.
 */
export async function findRecordingIdsBulk(isrcs: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const clean = isrcs.filter((value): value is string => Boolean(value));
  if (clean.length === 0) return out;

  const query = clean.map((isrc) => `isrc:${isrc}`).join(" OR ");
  const body = (await mbFetch(
    `/recording?query=${encodeURIComponent(query)}&limit=100&fmt=json`,
  )) as {
    recordings?: Array<{ id?: string; isrcs?: string[] }>;
  } | null;

  for (const recording of body?.recordings ?? []) {
    if (!recording.id) continue;
    for (const isrc of recording.isrcs ?? []) {
      if (clean.includes(isrc) && !out.has(isrc)) out.set(isrc, recording.id);
    }
  }
  return out;
}

type LowLevel = {
  rhythm?: { bpm?: number; beats_count?: number; danceability?: number; bpm_histogram_first_peak_weight?: { mean?: number } };
  tonal?: { key_key?: string; key_scale?: string; key_strength?: number };
  lowlevel?: {
    average_loudness?: number;
    spectral_centroid?: { mean?: number };
    spectral_energy?: { mean?: number };
    dynamic_complexity?: number;
  };
};

function normalize(entry: LowLevel): AudioFeatures {
  const key = entry.tonal?.key_key ?? null;
  const scale = entry.tonal?.key_scale ?? null;
  return {
    tempo: typeof entry.rhythm?.bpm === "number" ? Math.round(entry.rhythm.bpm * 10) / 10 : null,
    tempoConfidence: entry.rhythm?.bpm_histogram_first_peak_weight?.mean ?? entry.tonal?.key_strength ?? null,
    songKey: key ? `${key}${scale ? ` ${scale}` : ""}` : null,
    energy:
      typeof entry.lowlevel?.spectral_energy?.mean === "number"
        ? Math.min(1, entry.lowlevel.spectral_energy.mean * 10)
        : (entry.lowlevel?.average_loudness ?? null),
    loudness: entry.lowlevel?.average_loudness ?? null,
    spectralCentroid: entry.lowlevel?.spectral_centroid?.mean ?? null,
    danceability:
      typeof entry.rhythm?.danceability === "number"
        ? Math.min(1, entry.rhythm.danceability / 3)
        : null,
  };
}

/** Fetches low-level features for up to 25 recording ids in one request. */
export async function fetchAcousticBrainz(
  recordingIds: string[],
): Promise<Map<string, AudioFeatures>> {
  const out = new Map<string, AudioFeatures>();
  if (recordingIds.length === 0) return out;

  const response = await fetch(
    `${ACOUSTICBRAINZ_API}/low-level?recording_ids=${recordingIds.join(";")}`,
    { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } },
  );
  if (!response.ok) {
    throw new Error(
      `AcousticBrainz lookup failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
    );
  }

  const body = (await response.json()) as Record<string, Record<string, LowLevel>>;
  for (const [mbid, offsets] of Object.entries(body)) {
    const first = Object.values(offsets ?? {})[0];
    if (!first) continue;
    out.set(mbid, normalize(first));
  }
  return out;
}
