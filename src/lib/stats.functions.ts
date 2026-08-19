import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Numeric = number | string | null | undefined;

const numOrNull = (value: Numeric) =>
  value === null || value === undefined ? null : Number(value);

interface DashboardPayload {
  overview?: {
    total_plays?: Numeric;
    total_ms?: Numeric;
    unique_tracks?: Numeric;
    unique_artists?: Numeric;
    first_play?: string | null;
    last_play?: string | null;
  };
  top_tracks?: Array<{
    track_id: string;
    name?: string | null;
    artist_name?: string | null;
    album_image_url?: string | null;
    plays: Numeric;
    ms_played: Numeric;
    tempo?: Numeric;
    energy?: Numeric;
    song_key?: string | null;
  }>;
  top_artists?: Array<{
    artist_id?: string | null;
    artist_name?: string | null;
    image_url?: string | null;
    plays: Numeric;
    ms_played: Numeric;
    tracks: Numeric;
  }>;
  top_genres?: Array<{
    genre: string;
    plays: Numeric;
    ms_played: Numeric;
    source?: string | null;
  }>;
  hours?: Array<{ hour: Numeric; plays: Numeric; ms_played: Numeric }>;
  heatmap?: Array<{ dow: Numeric; hour: Numeric; plays: Numeric }>;
  timeline?: Array<{ bucket: string; plays: Numeric; ms_played: Numeric }>;
  tempo_distribution?: Array<{ bucket: Numeric; plays: Numeric; tracks: Numeric }>;
  energy_by_hour?: Array<{
    hour: Numeric;
    avg_tempo?: Numeric;
    avg_energy?: Numeric;
    plays: Numeric;
  }>;
}


export const getCoverage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("stats_coverage");
    const row = data?.[0];
    return {
      earliest: row?.earliest ?? null,
      latest: row?.latest ?? null,
      totalPlays: Number(row?.total_plays ?? 0),
      livePlays: Number(row?.live_plays ?? 0),
      importPlays: Number(row?.import_plays ?? 0),
    };
  });

export const getPipelineStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("stats_pipeline");
    const row = data?.[0];
    return {
      totalTracks: Number(row?.total_tracks ?? 0),
      tracksWithIsrc: Number(row?.tracks_with_isrc ?? 0),
      metadataPending: Number(row?.metadata_pending ?? 0),
      enrichmentTotal: Number(row?.enrichment_total ?? 0),
      enrichmentResolved: Number(row?.enrichment_resolved ?? 0),
      enrichmentPending: Number(row?.enrichment_pending ?? 0),
    };
  });

export const getRecentPlays = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("plays")
      .select("id, track_id, played_at, ms_played, sources, track_name, artist_name, album_name")
      .order("played_at", { ascending: false })
      .limit(50);
    return data ?? [];
  });

export const getDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      // "Lifetime" sends the epoch rather than null so every range is a real
      // date-range filter over played_at.
      from: z.string().datetime(),
      to: z.string().datetime(),
      bucket: z.enum(["hour", "day", "week", "month"]),
      timezone: z.string().min(1).max(64),
    }),
  )
  .handler(async ({ data, context }) => {
    // One round trip: the bundle scans the play history once instead of nine
    // times, which is what made lifetime ranges hit the statement timeout.
    const { data: bundle, error } = await context.supabase.rpc("stats_dashboard_bundle", {
      p_from: data.from,
      p_to: data.to,
      p_bucket: data.bucket,
      p_tz: data.timezone,
    });

    if (error) throw new Error(`Dashboard failed: ${error.message}`);

    const payload = (bundle ?? {}) as DashboardPayload;
    const summary = payload.overview ?? {};

    return {
      overview: {
        totalPlays: Number(summary.total_plays ?? 0),
        totalMs: Number(summary.total_ms ?? 0),
        uniqueTracks: Number(summary.unique_tracks ?? 0),
        uniqueArtists: Number(summary.unique_artists ?? 0),
        firstPlay: summary.first_play ?? null,
        lastPlay: summary.last_play ?? null,
      },
      tempoDistribution: (payload.tempo_distribution ?? []).map((row) => ({
        bucket: Number(row.bucket),
        plays: Number(row.plays),
        tracks: Number(row.tracks),
      })),
      energyByHour: (payload.energy_by_hour ?? []).map((row) => ({
        hour: Number(row.hour),
        avgTempo: numOrNull(row.avg_tempo),
        avgEnergy: numOrNull(row.avg_energy),
        plays: Number(row.plays),
      })),
      topTracks: (payload.top_tracks ?? []).map((row) => ({
        trackId: String(row.track_id),
        name: row.name ?? "Unknown track",
        artistName: row.artist_name ?? null,
        image: row.album_image_url ?? null,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        tempo: numOrNull(row.tempo),
        energy: numOrNull(row.energy),
        songKey: row.song_key ?? null,
      })),

      topArtists: (payload.top_artists ?? []).map((row) => ({
        artistId: row.artist_id ?? null,
        name: row.artist_name ?? "Unknown artist",
        image: row.image_url ?? null,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        tracks: Number(row.tracks),
      })),
      topGenres: (payload.top_genres ?? []).map((row) => ({
        genre: String(row.genre),
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        source: row.source ?? null,
      })),
      hours: (payload.hours ?? []).map((row) => ({
        hour: Number(row.hour),
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
      })),
      heatmap: (payload.heatmap ?? []).map((row) => ({
        dow: Number(row.dow),
        hour: Number(row.hour),
        plays: Number(row.plays),
      })),
      timeline: (payload.timeline ?? []).map((row) => ({
        bucket: String(row.bucket),
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
      })),
    };
  });

interface ArtistPayload {
  name?: string | null;
  image?: string | null;
  overview?: {
    total_plays?: Numeric;
    total_ms?: Numeric;
    unique_tracks?: Numeric;
    first_play?: string | null;
    last_play?: string | null;
  };
  audio?: {
    avg_tempo?: Numeric;
    avg_energy?: Numeric;
    avg_danceability?: Numeric;
    top_key?: string | null;
    measured_tracks?: Numeric;
  };
  genres?: Array<{ genre: string; plays: Numeric }>;
  top_tracks?: Array<{
    track_id: string;
    name?: string | null;
    album_name?: string | null;
    album_image_url?: string | null;
    plays: Numeric;
    ms_played: Numeric;
    tempo?: Numeric;
    energy?: Numeric;
    song_key?: string | null;
  }>;
  timeline?: Array<{ bucket: string; plays: Numeric; ms_played: Numeric }>;
}

export const getArtistDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      name: z.string().min(1).max(256),
      from: z.string().datetime(),
      to: z.string().datetime(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: bundle, error } = await context.supabase.rpc("stats_artist_detail", {
      p_name: data.name,
      p_from: data.from,
      p_to: data.to,
    });

    if (error) throw new Error(`Artist report failed: ${error.message}`);
    if (!bundle) return null;

    const payload = bundle as ArtistPayload;
    const summary = payload.overview ?? {};
    const audio = payload.audio ?? {};

    return {
      name: payload.name ?? data.name,
      image: payload.image ?? null,
      overview: {
        totalPlays: Number(summary.total_plays ?? 0),
        totalMs: Number(summary.total_ms ?? 0),
        uniqueTracks: Number(summary.unique_tracks ?? 0),
        firstPlay: summary.first_play ?? null,
        lastPlay: summary.last_play ?? null,
      },
      audio: {
        avgTempo: numOrNull(audio.avg_tempo),
        avgEnergy: numOrNull(audio.avg_energy),
        avgDanceability: numOrNull(audio.avg_danceability),
        topKey: audio.top_key ?? null,
        measuredTracks: Number(audio.measured_tracks ?? 0),
      },
      genres: (payload.genres ?? []).map((row) => ({
        genre: String(row.genre),
        plays: Number(row.plays),
      })),
      topTracks: (payload.top_tracks ?? []).map((row) => ({
        trackId: String(row.track_id),
        name: row.name ?? "Unknown track",
        albumName: row.album_name ?? null,
        image: row.album_image_url ?? null,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        tempo: numOrNull(row.tempo),
        energy: numOrNull(row.energy),
        songKey: row.song_key ?? null,
      })),
      timeline: (payload.timeline ?? []).map((row) => ({
        bucket: String(row.bucket),
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
      })),
    };
  });


export const getTrackDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ trackId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const [detail, timeline, recent] = await Promise.all([
      db.rpc("stats_track_detail", { p_track_id: data.trackId }),
      db.rpc("stats_track_timeline", { p_track_id: data.trackId, p_bucket: "month" }),
      db
        .from("plays")
        .select("played_at, ms_played, sources")
        .eq("track_id", data.trackId)
        .order("played_at", { ascending: false })
        .limit(25),
    ]);

    const row = detail.data?.[0];
    if (!row) return null;

    return {
      trackId: row.track_id,
      name: row.name,
      artistName: row.artist_name,
      albumName: row.album_name,
      image: row.album_image_url,
      durationMs: row.duration_ms,
      isrc: row.isrc,
      genres: row.genres ?? [],
      appleGenres: row.apple_genres ?? [],
      appleStatus: row.apple_status,
      tempo: row.tempo === null ? null : Number(row.tempo),
      tempoConfidence: row.tempo_confidence === null ? null : Number(row.tempo_confidence),
      songKey: row.song_key,
      timeSignature: row.time_signature,
      energy: row.energy === null ? null : Number(row.energy),
      loudness: row.loudness === null ? null : Number(row.loudness),
      spectralCentroid: row.spectral_centroid === null ? null : Number(row.spectral_centroid),
      danceability: row.danceability === null ? null : Number(row.danceability),
      tempoStatus: row.tempo_status,
      tempoSource: row.tempo_source,
      analysisSource: row.analysis_source,
      totalPlays: Number(row.total_plays),
      totalMs: Number(row.total_ms),
      firstPlay: row.first_play,
      lastPlay: row.last_play,
      sources: row.sources ?? [],
      timeline: (timeline.data ?? []).map((point) => ({
        bucket: point.bucket,
        plays: Number(point.plays),
      })),
      recentPlays: recent.data ?? [],
    };
  });
