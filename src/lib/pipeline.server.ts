import { lookupByIsrc, appleConfigured, searchSong, searchArtist } from "./apple.server";
import { getValidAccessToken, spotifyRequest } from "./spotify.server";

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

async function ingest(userId: string, rows: PlayRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const db = await admin();
  let inserted = 0;
  for (const part of chunk(rows, INGEST_CHUNK)) {
    const { data, error } = await db.rpc("ingest_plays", {
      p_user_id: userId,
      p_rows: part as unknown as never,
    });
    if (error) throw new Error(error.message);
    inserted += Number(data?.[0]?.inserted ?? 0);
  }
  return inserted;
}

// ─────────────────────────── 1. Live polling ───────────────────────────

/** Polls one user's recently-played feed. */
export async function pollRecentlyPlayed(userId: string) {
  const db = await admin();
  await db
    .from("poll_state")
    .upsert(
      { user_id: userId, last_run_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );

  try {
    const token = await getValidAccessToken(userId);
    if (!token) {
      await db
        .from("poll_state")
        .update({ last_status: "not_connected", last_error: null })
        .eq("user_id", userId);
      return { status: "not_connected" as const, added: 0 };
    }

    const { data: state } = await db
      .from("poll_state")
      .select("last_after_cursor")
      .eq("user_id", userId)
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

    const added = await ingest(userId, rows);

    await db
      .from("poll_state")
      .update({
        last_after_cursor: newestMs || null,
        last_success_at: new Date().toISOString(),
        last_status: "ok",
        last_error: null,
        plays_added: added,
      })
      .eq("user_id", userId);

    return { status: "ok" as const, added, seen: rows.length };
  } catch (error) {
    // A refresh failure or transient Spotify error should skip this cycle
    // quietly rather than surfacing as a hard failure.
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[poll] skipped cycle:", message);
    await db
      .from("poll_state")
      .update({ last_status: "skipped", last_error: message.slice(0, 500) })
      .eq("user_id", userId);
    return { status: "skipped" as const, added: 0, error: message };
  }
}

/** Cron entry point: polls every connected account. */
export async function pollAllUsers() {
  const db = await admin();
  const { data: accounts } = await db.from("spotify_auth").select("user_id");
  const results: Array<{ userId: string; status: string; added: number }> = [];

  for (const account of accounts ?? []) {
    const result = await pollRecentlyPlayed(account.user_id);
    results.push({ userId: account.user_id, status: result.status, added: result.added });
  }

  return {
    users: results.length,
    added: results.reduce((sum, entry) => sum + entry.added, 0),
    results,
  };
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

const IMPORT_ROW_BUDGET = 40_000;
const IMPORT_TIME_BUDGET_MS = 20_000;

/** Processes a single chunk of the oldest pending job. Returns null when the queue is empty. */
async function processOneImportChunk() {
  const db = await admin();

  const { data: job } = await db
    .from("import_jobs")
    .select("*")
    .in("status", ["queued", "processing"])
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!job) return null;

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

    const inserted = await ingest(job.user_id, rows);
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

    return {
      status: done ? ("completed" as const) : ("processing" as const),
      filename: job.filename,
      rows: slice.length,
      inserted,
      skipped,
      fatal: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[import] job failed", message);
    await db
      .from("import_jobs")
      .update({ status: "failed", error: message.slice(0, 500) })
      .eq("id", job.id);
    return {
      status: "failed" as const,
      filename: job.filename,
      rows: 0,
      inserted: 0,
      skipped: 0,
      error: message,
      fatal: false,
    };
  }
}

/**
 * Drains the import queue, processing as many chunks as fit inside a row and
 * time budget so a batch of uploaded files lands in seconds instead of hours.
 */
export async function processImportBatch() {
  const startedAt = Date.now();
  const results: Awaited<ReturnType<typeof processOneImportChunk>>[] = [];
  let rowsProcessed = 0;

  for (;;) {
    const result = await processOneImportChunk();
    if (!result) break;
    results.push(result);
    rowsProcessed += result.rows;
    if (rowsProcessed >= IMPORT_ROW_BUDGET) break;
    if (Date.now() - startedAt > IMPORT_TIME_BUDGET_MS) break;
  }

  if (results.length === 0) return { status: "idle" as const, jobs: 0, inserted: 0, skipped: 0 };

  return {
    status: "processed" as const,
    jobs: results.length,
    inserted: results.reduce((sum, r) => sum + (r?.inserted ?? 0), 0),
    skipped: results.reduce((sum, r) => sum + (r?.skipped ?? 0), 0),
    results,
  };
}


// ──────────────────────── 3. Enrichment pipeline ────────────────────────

const METADATA_BATCH = 25;
const APPLE_BATCH = 25;

/**
 * The track/artist catalog is shared across users, so any connected account's
 * token can resolve it.
 */
async function anyAccessToken(): Promise<string | null> {
  const db = await admin();
  const { data: accounts } = await db.from("spotify_auth").select("user_id").limit(10);
  for (const account of accounts ?? []) {
    const token = await getValidAccessToken(account.user_id).catch(() => null);
    if (token) return token;
  }
  return null;
}

/**
 * Fallback catalog resolver. Spotify's catalog endpoints (/tracks, /artists)
 * return 403 for apps without extended quota, so we resolve names, artwork,
 * ISRC and genres straight from Apple Music's catalog search using the track
 * and artist names captured with each play.
 */
async function resolveViaApple(trackIds: string[]): Promise<number> {
  if (!appleConfigured() || trackIds.length === 0) return 0;
  const db = await admin();
  let resolved = 0;

  for (const trackId of trackIds) {
    const { data: play } = await db
      .from("plays")
      .select("track_name, artist_name, album_name")
      .eq("track_id", trackId)
      .not("track_name", "is", null)
      .limit(1)
      .maybeSingle();

    const attemptFailure = async () => {
      const { data: row } = await db
        .from("tracks")
        .select("metadata_attempts")
        .eq("track_id", trackId)
        .maybeSingle();
      const attempts = (row?.metadata_attempts ?? 0) + 1;
      await db
        .from("tracks")
        .update({
          metadata_attempts: attempts,
          metadata_status: attempts >= 3 ? "unavailable" : "pending",
        })
        .eq("track_id", trackId);
    };

    if (!play?.track_name) {
      await attemptFailure();
      continue;
    }

    let match: Awaited<ReturnType<typeof searchSong>> = null;
    try {
      match = await searchSong(play.track_name, play.artist_name);
    } catch (error) {
      console.warn("[enrich] apple search failed", error);
      await attemptFailure();
      continue;
    }

    if (!match) {
      await attemptFailure();
      continue;
    }

    await db
      .from("tracks")
      .update({
        name: match.name,
        artist_name: match.artistName ?? play.artist_name,
        album_name: match.albumName ?? play.album_name,
        album_image_url: match.artworkUrl,
        duration_ms: match.durationMs,
        isrc: match.isrc,
        metadata_status: "resolved",
      })
      .eq("track_id", trackId);

    if (match.isrc) {
      await db.from("track_enrichment").upsert(
        {
          isrc: match.isrc,
          apple_song_id: match.appleId,
          apple_genre_names: match.genreNames,
          apple_status: match.genreNames.length > 0 ? "resolved" : "unavailable",
        },
        { onConflict: "isrc" },
      );
    }
    resolved += 1;
  }

  return resolved;
}

/** Step A: pull ISRC + artist + album art from Spotify for newly seen tracks. */
async function fetchTrackMetadata(): Promise<number> {
  const db = await admin();
  const { data: pending, error: pendingError } = await db
    .from("tracks")
    .select("track_id")
    .eq("metadata_status", "pending")
    .lt("metadata_attempts", 3)
    .limit(METADATA_BATCH);

  if (pendingError) throw new Error(`pending tracks query failed: ${pendingError.message}`);
  if (!pending || pending.length === 0) return 0;

  const ids = pending.map((row) => row.track_id);
  const token = await anyAccessToken();
  if (!token) return resolveViaApple(ids);

  let payload: {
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
  try {
    payload = (await spotifyRequest(`/tracks?ids=${ids.join(",")}`, token)) as typeof payload;
  } catch (error) {
    // 403 = app lacks catalog quota. Apple Music covers the same fields.
    console.warn("[enrich] spotify catalog unavailable, using Apple", error);
    return resolveViaApple(ids);
  }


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
      const artistPayload = (await spotifyRequest(`/artists?ids=${missing.join(",")}`, token).catch(
        (error: unknown) => {
          console.warn("[enrich] spotify artists unavailable", error);
          return {};
        },
      )) as {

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

const ARTIST_ARTWORK_BATCH = 60;

/** Step C: artist portraits from Apple's catalog, keyed by artist name. */
async function fetchArtistArtwork(): Promise<number> {
  if (!appleConfigured()) return 0;
  const db = await admin();

  const { data: pending, error } = await db.rpc("artists_needing_artwork", {
    p_limit: ARTIST_ARTWORK_BATCH,
  });
  if (error) throw new Error(`artist artwork queue failed: ${error.message}`);
  if (!pending || pending.length === 0) return 0;

  for (const row of pending) {
    if (!row.name_key || !row.name) continue;
    try {
      const match = await searchArtist(row.name);
      await db.from("artist_images").upsert(
        {
          name_key: row.name_key,
          name: row.name,
          image_url: match?.artworkUrl ?? null,
          apple_artist_id: match?.appleArtistId ?? null,
          status: match?.artworkUrl ? "resolved" : "unavailable",
          last_error: null,
        },
        { onConflict: "name_key" },
      );
    } catch (searchError) {
      const message = searchError instanceof Error ? searchError.message : String(searchError);
      const { data: existing } = await db
        .from("artist_images")
        .select("attempts")
        .eq("name_key", row.name_key)
        .maybeSingle();
      await db.from("artist_images").upsert(
        {
          name_key: row.name_key,
          name: row.name,
          status: "pending",
          attempts: (existing?.attempts ?? 0) + 1,
          last_error: message.slice(0, 300),
        },
        { onConflict: "name_key" },
      );
    }
  }

  return pending.length;
}

export async function runEnrichmentBatch() {
  const errors: string[] = [];
  const metadata = await fetchTrackMetadata().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[enrich] metadata step failed", message);
    errors.push(`metadata: ${message}`);
    return 0;
  });
  const apple = await fetchAppleGenres().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[enrich] apple step failed", message);
    errors.push(`apple: ${message}`);
    return 0;
  });
  const artistArtwork = await fetchArtistArtwork().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[enrich] artist artwork step failed", message);
    errors.push(`artist artwork: ${message}`);
    return 0;
  });
  // Tempo enrichment is disabled for now.
  return { metadata, apple, artistArtwork, tempo: 0, errors };
}



// ─────────────────── 4. Background audio features (lane 1) ───────────────────

const PREVIEW_BATCH = 100;
const TEMPO_BATCH = 300;
/** MusicBrainz search fits many ISRCs in one query; keeps us inside 1 req/s. */
const MB_QUERY_CHUNK = 50;
/** Apple and AcousticBrainz both cap bulk lookups at 25 ids per request. */
const LOOKUP_CHUNK = 25;




/** Captures Apple preview clip URLs so the browser lane has something to analyze. */
async function fetchPreviewUrls(): Promise<number> {
  if (!appleConfigured()) return 0;
  const db = await admin();

  const { data: pending, error } = await db
    .from("tracks")
    .select("track_id, isrc")
    .eq("preview_status", "pending")
    .not("isrc", "is", null)
    .limit(PREVIEW_BATCH);
  if (error) throw new Error(`preview queue query failed: ${error.message}`);
  if (!pending || pending.length === 0) return 0;

  const isrcs = pending.map((row) => row.isrc as string);
  const found = new Map<string, Awaited<ReturnType<typeof lookupByIsrc>> extends Map<string, infer V> ? V : never>();
  for (const group of chunk(isrcs, LOOKUP_CHUNK)) {
    const partial = await lookupByIsrc(group);
    for (const [key, value] of partial) found.set(key, value);
  }

  for (const row of pending) {
    const match = found.get(row.isrc as string);
    await db
      .from("tracks")
      .update({
        preview_url: match?.previewUrl ?? null,
        preview_status: match?.previewUrl ? "resolved" : "unavailable",
      })
      .eq("track_id", row.track_id);
  }
  return pending.length;
}

/** Fills tempo, key and loudness-style features from AcousticBrainz. */
async function fetchAudioFeatures(): Promise<number> {
  const db = await admin();
  const { findRecordingIdsBulk, fetchAcousticBrainz } = await import("./tempo.server");

  const { data: pending, error } = await db
    .from("track_enrichment")
    .select("isrc, attempts")
    .eq("tempo_status", "pending")
    .lt("attempts", 3)
    .limit(TEMPO_BATCH);
  if (error) throw new Error(`tempo queue query failed: ${error.message}`);
  if (!pending || pending.length === 0) return 0;

  // One MusicBrainz search per chunk of ISRCs instead of one per track, so the
  // 1 req/s rate limit covers ~50 tracks at a time.
  const isrcToRecording = new Map<string, string>();
  const chunks = chunk(
    pending.map((row) => row.isrc),
    MB_QUERY_CHUNK,
  );
  for (let index = 0; index < chunks.length; index += 1) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, 1100));
    const found = await findRecordingIdsBulk(chunks[index]!).catch(
      () => new Map<string, string>(),
    );
    for (const [isrc, recordingId] of found) isrcToRecording.set(isrc, recordingId);
  }

  const features = new Map<string, Awaited<ReturnType<typeof fetchAcousticBrainz>> extends Map<string, infer V> ? V : never>();
  for (const group of chunk([...new Set(isrcToRecording.values())], LOOKUP_CHUNK)) {
    const partial = await fetchAcousticBrainz(group).catch(
      () => new Map<string, (typeof features) extends Map<string, infer V> ? V : never>(),
    );
    for (const [key, value] of partial) features.set(key, value);
  }

  const resolvedRows: Array<Record<string, unknown>> = [];
  const missedRows: Array<Record<string, unknown>> = [];

  for (const row of pending) {
    const recordingId = isrcToRecording.get(row.isrc);
    const match = recordingId ? features.get(recordingId) : undefined;

    if (!match || match.tempo === null) {
      const attempts = (row.attempts ?? 0) + 1;
      missedRows.push({
        isrc: row.isrc,
        attempts,
        tempo_status: attempts >= 3 ? "unavailable" : "pending",
      });
      continue;
    }

    resolvedRows.push({
      isrc: row.isrc,
      tempo: match.tempo,
      tempo_confidence: match.tempoConfidence,
      song_key: match.songKey,
      energy: match.energy,
      loudness: match.loudness,
      spectral_centroid: match.spectralCentroid,
      danceability: match.danceability,
      tempo_status: "resolved",
      tempo_source: "acousticbrainz",
      analysis_source: "acousticbrainz",
      analysis_status: "resolved",
    });
  }

  for (const group of chunk(resolvedRows, 200)) {
    await db.from("track_enrichment").upsert(group as never, { onConflict: "isrc" });
  }
  for (const group of chunk(missedRows, 200)) {
    await db.from("track_enrichment").upsert(group as never, { onConflict: "isrc" });
  }

  return resolvedRows.length;
}

export async function runAudioAnalysisBatch() {
  const errors: string[] = [];
  const previews = await fetchPreviewUrls().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[audio] preview step failed", message);
    errors.push(`previews: ${message}`);
    return 0;
  });
  const features = await fetchAudioFeatures().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[audio] features step failed", message);
    errors.push(`features: ${message}`);
    return 0;
  });
  return { previews, features, errors };
}
