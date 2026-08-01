import { lookupByIsrc, appleConfigured } from "./apple.server";
import { getValidAccessToken, spotifyRequest } from "./spotify.server";
import { resolveTempo } from "./tempo.server";

export type PlayRow = {
  track_id: string;
  played_at: string;
  ms_played: number | null;
  source: "spotify_live" | "spotify_import";
  track_name: string | null;
  artist_name: string | null;
  album_name: string | null;
};

const IMPORT_BUCKET = "spotify-imports";
const IMPORT_ROWS_PER_RUN = 15_000;
const INGEST_CHUNK = 1_000;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function ingest(rows: PlayRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const db = await admin();
  let inserted = 0;
  for (const part of chunk(rows, INGEST_CHUNK)) {
    const { data, error } = await db.rpc("ingest_plays", { p_rows: part });
    if (error) throw new Error(error.message);
    inserted += Number(data?.[0]?.inserted ?? 0);
  }
  return inserted;
}

// ─────────────────────────── 1. Live polling ───────────────────────────

export async function pollRecentlyPlayed() {
  const db = await admin();
  await db.from("poll_state").update({ last_run_at: new Date().toISOString() }).eq("id", true);

  try {
    const token = await getValidAccessToken();
    if (!token) {
      await db
        .from("poll_state")
        .update({ last_status: "not_connected", last_error: null })
        .eq("id", true);
      return { status: "not_connected" as const, added: 0 };
    }

    const { data: state } = await db
      .from("poll_state")
      .select("last_after_cursor")
      .eq("id", true)
      .maybeSingle();

    const params = new URLSearchParams({ limit: "50" });
    if (state?.last_after_cursor) params.set("after", String(state.last_after_cursor));

    const payload = (await spotifyRequest(
      `/me/player/recently-played?${params.toString()}`,
      token,
    )) as {
      items?: Array<{
        played_at: string;
        track?: {
          id?: string | null;
          name?: string;
          album?: { name?: string };
          artists?: Array<{ name?: string }>;
          duration_ms?: number;
        };
      }>;
    };

    const rows: PlayRow[] = [];
    let newestMs = state?.last_after_cursor ?? 0;

    for (const item of payload.items ?? []) {
      const trackId = item.track?.id;
      if (!trackId || !item.played_at) continue;
      const playedMs = new Date(item.played_at).getTime();
      if (playedMs > newestMs) newestMs = playedMs;
      rows.push({
        track_id: trackId,
        played_at: item.played_at,
        // The live endpoint reports no partial-listen duration; assume a full play.
        ms_played: item.track?.duration_ms ?? null,
        source: "spotify_live",
        track_name: item.track?.name ?? null,
        artist_name: item.track?.artists?.[0]?.name ?? null,
        album_name: item.track?.album?.name ?? null,
      });
    }

    const added = await ingest(rows);

    await db
      .from("poll_state")
      .update({
        last_after_cursor: newestMs || null,
        last_success_at: new Date().toISOString(),
        last_status: "ok",
        last_error: null,
        plays_added: added,
      })
      .eq("id", true);

    return { status: "ok" as const, added, seen: rows.length };
  } catch (error) {
    // A refresh failure or transient Spotify error should skip this cycle
    // quietly rather than surfacing as a hard failure.
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[poll] skipped cycle:", message);
    await db
      .from("poll_state")
      .update({ last_status: "skipped", last_error: message.slice(0, 500) })
      .eq("id", true);
    return { status: "skipped" as const, added: 0, error: message };
  }
}

// ────────────────── 2. Extended Streaming History import ──────────────────

type StreamingEntry = {
  ts?: string;
  endTime?: string;
  ms_played?: number;
  msPlayed?: number;
  master_metadata_track_name?: string | null;
  master_metadata_album_artist_name?: string | null;
  master_metadata_album_album_name?: string | null;
  trackName?: string;
  artistName?: string;
  spotify_track_uri?: string | null;
};

export async function processImportBatch() {
  const db = await admin();

  const { data: job } = await db
    .from("import_jobs")
    .select("*")
    .in("status", ["queued", "processing"])
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!job) return { status: "idle" as const };

  try {
    const { data: file, error: downloadError } = await db.storage
      .from(IMPORT_BUCKET)
      .download(job.storage_path);
    if (downloadError || !file) throw new Error(downloadError?.message ?? "File not found in storage");

    const parsed = JSON.parse(await file.text()) as StreamingEntry[];
    if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of streaming history entries");

    const slice = parsed.slice(job.cursor_offset, job.cursor_offset + IMPORT_ROWS_PER_RUN);
    const rows: PlayRow[] = [];
    let skipped = 0;

    for (const entry of slice) {
      const uri = entry.spotify_track_uri;
      const timestamp = entry.ts ?? entry.endTime;
      const trackId = uri?.startsWith("spotify:track:") ? uri.slice("spotify:track:".length) : null;
      // Podcast episodes and local files carry no track URI — they are not music plays.
      if (!trackId || !timestamp) {
        skipped += 1;
        continue;
      }
      rows.push({
        track_id: trackId,
        played_at: new Date(timestamp).toISOString(),
        ms_played: entry.ms_played ?? entry.msPlayed ?? null,
        source: "spotify_import",
        track_name: entry.master_metadata_track_name ?? entry.trackName ?? null,
        artist_name: entry.master_metadata_album_artist_name ?? entry.artistName ?? null,
        album_name: entry.master_metadata_album_album_name ?? null,
      });
    }

    const inserted = await ingest(rows);
    const nextOffset = job.cursor_offset + slice.length;
    const done = nextOffset >= parsed.length;

    await db
      .from("import_jobs")
      .update({
        status: done ? "completed" : "processing",
        total_rows: parsed.length,
        processed_rows: nextOffset,
        inserted_rows: job.inserted_rows + inserted,
        skipped_rows: job.skipped_rows + skipped,
        cursor_offset: nextOffset,
        error: null,
      })
      .eq("id", job.id);

    if (done) {
      // The raw export is only needed while parsing.
      await db.storage.from(IMPORT_BUCKET).remove([job.storage_path]);
    }

    return { status: done ? ("completed" as const) : ("processing" as const), inserted, skipped };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[import] job failed", message);
    await db
      .from("import_jobs")
      .update({ status: "failed", error: message.slice(0, 500) })
      .eq("id", job.id);
    return { status: "failed" as const, error: message };
  }
}

// ──────────────────────── 3. Enrichment pipeline ────────────────────────

const METADATA_BATCH = 50;
const APPLE_BATCH = 25;
const TEMPO_BATCH = 6;

/** Step A: pull ISRC + artist + album art from Spotify for newly seen tracks. */
async function fetchTrackMetadata(): Promise<number> {
  const db = await admin();
  const { data: pending } = await db
    .from("tracks")
    .select("track_id")
    .eq("metadata_status", "pending")
    .lt("metadata_attempts", 3)
    .limit(METADATA_BATCH);

  if (!pending || pending.length === 0) return 0;

  const token = await getValidAccessToken();
  if (!token) return 0;

  const ids = pending.map((row) => row.track_id);
  const payload = (await spotifyRequest(`/tracks?ids=${ids.join(",")}`, token)) as {
    tracks?: Array<{
      id?: string;
      name?: string;
      duration_ms?: number;
      uri?: string;
      external_ids?: { isrc?: string };
      album?: { name?: string; images?: Array<{ url?: string }> };
      artists?: Array<{ id?: string; name?: string }>;
    } | null>;
  };

  const artistIds = new Set<string>();
  const enrichmentSeeds = new Set<string>();

  for (const track of payload.tracks ?? []) {
    if (!track?.id) continue;
    const isrc = track.external_ids?.isrc ?? null;
    if (isrc) enrichmentSeeds.add(isrc);
    if (track.artists?.[0]?.id) artistIds.add(track.artists[0].id);

    await db
      .from("tracks")
      .update({
        name: track.name ?? "Unknown track",
        artist_name: track.artists?.[0]?.name ?? null,
        artist_id: track.artists?.[0]?.id ?? null,
        album_name: track.album?.name ?? null,
        album_image_url: track.album?.images?.[0]?.url ?? null,
        duration_ms: track.duration_ms ?? null,
        isrc,
        spotify_uri: track.uri ?? null,
        metadata_status: "resolved",
      })
      .eq("track_id", track.id);
  }

  // Tracks Spotify returned nothing for: count the attempt so they retire.
  const returned = new Set((payload.tracks ?? []).map((t) => t?.id).filter(Boolean));
  for (const id of ids.filter((candidate) => !returned.has(candidate))) {
    const current = pending.find((row) => row.track_id === id);
    if (!current) continue;
    const { data: row } = await db
      .from("tracks")
      .select("metadata_attempts")
      .eq("track_id", id)
      .maybeSingle();
    const attempts = (row?.metadata_attempts ?? 0) + 1;
    await db
      .from("tracks")
      .update({ metadata_attempts: attempts, metadata_status: attempts >= 3 ? "unavailable" : "pending" })
      .eq("track_id", id);
  }

  if (enrichmentSeeds.size > 0) {
    await db
      .from("track_enrichment")
      .upsert(
        [...enrichmentSeeds].map((isrc) => ({ isrc })),
        { onConflict: "isrc", ignoreDuplicates: true },
      );
  }

  if (artistIds.size > 0) {
    const { data: known } = await db
      .from("artists")
      .select("artist_id")
      .in("artist_id", [...artistIds]);
    const knownIds = new Set((known ?? []).map((row) => row.artist_id));
    const missing = [...artistIds].filter((id) => !knownIds.has(id));

    if (missing.length > 0) {
      const artistPayload = (await spotifyRequest(`/artists?ids=${missing.join(",")}`, token)) as {
        artists?: Array<{
          id?: string;
          name?: string;
          genres?: string[];
          popularity?: number;
          images?: Array<{ url?: string }>;
        } | null>;
      };
      const rows = (artistPayload.artists ?? [])
        .filter((artist): artist is NonNullable<typeof artist> => Boolean(artist?.id))
        .map((artist) => ({
          artist_id: artist.id as string,
          name: artist.name ?? "Unknown artist",
          genres: artist.genres ?? [],
          popularity: artist.popularity ?? null,
          image_url: artist.images?.[0]?.url ?? null,
        }));
      if (rows.length > 0) await db.from("artists").upsert(rows, { onConflict: "artist_id" });
    }
  }

  return pending.length;
}

/** Step B: resolve Apple Music catalog genres by ISRC. */
async function fetchAppleGenres(): Promise<number> {
  if (!appleConfigured()) return 0;
  const db = await admin();

  const { data: pending } = await db
    .from("track_enrichment")
    .select("isrc")
    .eq("apple_status", "pending")
    .lt("attempts", 3)
    .limit(APPLE_BATCH);

  if (!pending || pending.length === 0) return 0;
  const isrcs = pending.map((row) => row.isrc);

  try {
    const found = await lookupByIsrc(isrcs);
    for (const isrc of isrcs) {
      const match = found.get(isrc);
      await db
        .from("track_enrichment")
        .update(
          match
            ? {
                apple_song_id: match.appleId,
                apple_genre_names: match.genreNames,
                apple_status: "resolved",
              }
            : { apple_status: "unavailable" },
        )
        .eq("isrc", isrc);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[enrich] apple batch failed", message);
    for (const isrc of isrcs) {
      const { data: row } = await db
        .from("track_enrichment")
        .select("attempts")
        .eq("isrc", isrc)
        .maybeSingle();
      await db
        .from("track_enrichment")
        .update({ attempts: (row?.attempts ?? 0) + 1, last_error: message.slice(0, 300) })
        .eq("isrc", isrc);
    }
  }
  return isrcs.length;
}

/** Step C: resolve tempo/key/time signature. Rate-limited, one track at a time. */
async function fetchTempo(): Promise<number> {
  const db = await admin();
  const { data: pending } = await db
    .from("track_enrichment")
    .select("isrc")
    .eq("tempo_status", "pending")
    .lt("attempts", 3)
    .limit(TEMPO_BATCH);

  if (!pending || pending.length === 0) return 0;

  for (const row of pending) {
    const { data: track } = await db
      .from("tracks")
      .select("name, artist_name")
      .eq("isrc", row.isrc)
      .limit(1)
      .maybeSingle();

    const result = await resolveTempo({
      isrc: row.isrc,
      title: track?.name ?? "",
      artist: track?.artist_name ?? "",
    });

    await db
      .from("track_enrichment")
      .update({
        tempo: result.tempo,
        song_key: result.songKey,
        time_signature: result.timeSignature,
        tempo_source: result.source,
        // No provider match means tempo is genuinely unavailable for this track;
        // it still shows up everywhere else in the dashboard.
        tempo_status: result.tempo === null ? "unavailable" : "resolved",
      })
      .eq("isrc", row.isrc);

    // MusicBrainz asks for at most one request per second.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
  }

  return pending.length;
}

export async function runEnrichmentBatch() {
  const metadata = await fetchTrackMetadata().catch((error) => {
    console.warn("[enrich] metadata step failed", error);
    return 0;
  });
  const apple = await fetchAppleGenres();
  const tempo = await fetchTempo().catch((error) => {
    console.warn("[enrich] tempo step failed", error);
    return 0;
  });
  return { metadata, apple, tempo };
}
