// Tempo / key / time-signature resolution.
// Apple Music's catalog API carries no BPM field, so tempo comes from
// GetSongBPM (primary: tempo + key + time signature) with AcousticBrainz
// via MusicBrainz as a no-key-required fallback (tempo + key).

export type TempoResult = {
  tempo: number | null;
  songKey: string | null;
  timeSignature: string | null;
  source: string | null;
};

const UNRESOLVED: TempoResult = { tempo: null, songKey: null, timeSignature: null, source: null };

const USER_AGENT = "SoundMetrics/1.0 ( https://lovable.dev )";

export function getSongBpmConfigured(): boolean {
  return Boolean(process.env["GETSONGBPM_API_KEY"]);
}

async function fromGetSongBpm(title: string, artist: string): Promise<TempoResult> {
  const apiKey = process.env["GETSONGBPM_API_KEY"];
  if (!apiKey) return UNRESOLVED;

  const lookup = `song:${title} artist:${artist}`;
  const searchUrl = `https://api.getsong.co/search/?api_key=${apiKey}&type=both&limit=1&lookup=${encodeURIComponent(lookup)}`;
  const searchResponse = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } });
  if (!searchResponse.ok) return UNRESOLVED;

  const searchBody = (await searchResponse.json()) as {
    search?: Array<{ id?: string }> | { error?: string };
  };
  const matches = Array.isArray(searchBody.search) ? searchBody.search : [];
  const songId = matches[0]?.id;
  if (!songId) return UNRESOLVED;

  const detailResponse = await fetch(
    `https://api.getsong.co/song/?api_key=${apiKey}&id=${encodeURIComponent(songId)}`,
    { headers: { "User-Agent": USER_AGENT } },
  );
  if (!detailResponse.ok) return UNRESOLVED;

  const detailBody = (await detailResponse.json()) as {
    song?: { tempo?: string | number; key_of?: string; time_sig?: string };
  };
  const tempo = Number(detailBody.song?.tempo);
  if (!Number.isFinite(tempo) || tempo <= 0) return UNRESOLVED;

  return {
    tempo,
    songKey: detailBody.song?.key_of ?? null,
    timeSignature: detailBody.song?.time_sig ?? null,
    source: "getsongbpm",
  };
}

async function fromAcousticBrainz(isrc: string): Promise<TempoResult> {
  const mbResponse = await fetch(
    `https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?fmt=json`,
    { headers: { "User-Agent": USER_AGENT } },
  );
  if (!mbResponse.ok) return UNRESOLVED;

  const mbBody = (await mbResponse.json()) as { recordings?: Array<{ id?: string }> };
  const mbid = mbBody.recordings?.[0]?.id;
  if (!mbid) return UNRESOLVED;

  const abResponse = await fetch(`https://acousticbrainz.org/api/v1/${mbid}/low-level`, {
    headers: { "User-Agent": USER_AGENT },
  });
  if (!abResponse.ok) return UNRESOLVED;

  const abBody = (await abResponse.json()) as {
    rhythm?: { bpm?: number };
    tonal?: { key_key?: string; key_scale?: string };
  };
  const tempo = abBody.rhythm?.bpm;
  if (typeof tempo !== "number" || !Number.isFinite(tempo) || tempo <= 0) return UNRESOLVED;

  const keyRoot = abBody.tonal?.key_key;
  return {
    tempo: Math.round(tempo * 10) / 10,
    songKey: keyRoot ? `${keyRoot} ${abBody.tonal?.key_scale ?? ""}`.trim() : null,
    timeSignature: null,
    source: "acousticbrainz",
  };
}

/** Tries each provider in turn; never throws, so one bad track can't stall the pipeline. */
export async function resolveTempo(input: {
  isrc: string;
  title: string;
  artist: string;
}): Promise<TempoResult> {
  if (input.title && input.artist) {
    try {
      const result = await fromGetSongBpm(input.title, input.artist);
      if (result.tempo !== null) return result;
    } catch (error) {
      console.warn("[tempo] getsongbpm failed", error);
    }
  }

  try {
    const result = await fromAcousticBrainz(input.isrc);
    if (result.tempo !== null) return result;
  } catch (error) {
    console.warn("[tempo] acousticbrainz failed", error);
  }

  return UNRESOLVED;
}
