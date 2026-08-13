import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const db = context.supabase;
    const range = { p_from: data.from, p_to: data.to };

    const [overview, topTracks, topArtists, topGenres, hours, heatmap, timeline, tempoDist, energyByHour] =
      await Promise.all([
        db.rpc("stats_overview", range),
        db.rpc("stats_top_tracks", { ...range, p_limit: 20 }),
        db.rpc("stats_top_artists", { ...range, p_limit: 20 }),
        db.rpc("stats_top_genres", { ...range, p_limit: 14 }),
        db.rpc("stats_hour_histogram", { ...range, p_tz: data.timezone }),
        db.rpc("stats_day_hour_heatmap", { ...range, p_tz: data.timezone }),
        db.rpc("stats_timeline", { ...range, p_bucket: data.bucket }),
        db.rpc("stats_tempo_distribution", range),
        db.rpc("stats_energy_by_hour", { ...range, p_tz: data.timezone }),
      ]);

    const summary = overview.data?.[0];
    return {
      overview: {
        totalPlays: Number(summary?.total_plays ?? 0),
        totalMs: Number(summary?.total_ms ?? 0),
        uniqueTracks: Number(summary?.unique_tracks ?? 0),
        uniqueArtists: Number(summary?.unique_artists ?? 0),
        firstPlay: summary?.first_play ?? null,
        lastPlay: summary?.last_play ?? null,
      },
      tempoDistribution: (tempoDist.data ?? []).map((row) => ({
        bucket: Number(row.bucket),
        plays: Number(row.plays),
        tracks: Number(row.tracks),
      })),
      energyByHour: (energyByHour.data ?? []).map((row) => ({
        hour: Number(row.hour),
        avgTempo: row.avg_tempo === null ? null : Number(row.avg_tempo),
        avgEnergy: row.avg_energy === null ? null : Number(row.avg_energy),
        plays: Number(row.plays),
      })),
      topTracks: (topTracks.data ?? []).map((row) => ({
        trackId: row.track_id,
        name: row.name,
        artistName: row.artist_name,
        image: row.album_image_url,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        tempo: row.tempo === null ? null : Number(row.tempo),
        energy: row.energy === null ? null : Number(row.energy),
        songKey: row.song_key,
      })),

      topArtists: (topArtists.data ?? []).map((row) => ({
        artistId: row.artist_id,
        name: row.artist_name,
        image: row.image_url,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        tracks: Number(row.tracks),
      })),
      topGenres: (topGenres.data ?? []).map((row) => ({
        genre: row.genre,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
        source: row.source,
      })),
      hours: (hours.data ?? []).map((row) => ({
        hour: row.hour,
        plays: Number(row.plays),
        msPlayed: Number(row.ms_played),
      })),
      heatmap: (heatmap.data ?? []).map((row) => ({
        dow: row.dow,
        hour: row.hour,
        plays: Number(row.plays),
      })),
      timeline: (timeline.data ?? []).map((row) => ({
        bucket: row.bucket,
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
