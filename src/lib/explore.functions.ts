import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const metricEnum = z.enum(["tempo", "energy", "danceability", "loudness", "brightness"]);
const groupEnum = z.enum(["genre", "artist", "decade", "year", "hour", "dow"]);

const rangeSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  bucket: z.enum(["hour", "day", "week", "month"]).default("month"),
  timezone: z.string().min(1).max(64),
});

const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));

/** Reports shared by Patterns and Explore: features cross-cut by genre and time. */
export const getFeatureReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(rangeSchema.extend({ metric: metricEnum.default("tempo") }))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const range = { p_from: data.from, p_to: data.to };

    const [byGenre, matrix, scatter, timeline, byDow, keys, coverage] = await Promise.all([
      db.rpc("stats_feature_by_genre", { ...range, p_metric: data.metric, p_limit: 12 }),
      db.rpc("stats_genre_tempo_matrix", { ...range, p_limit: 10 }),
      db.rpc("stats_feature_scatter", { ...range, p_limit: 400 }),
      db.rpc("stats_feature_timeline", { ...range, p_bucket: data.bucket }),
      db.rpc("stats_feature_by_dow", { ...range, p_tz: data.timezone }),
      db.rpc("stats_key_distribution", range),
      db.rpc("stats_feature_coverage", range),
    ]);

    const cov = coverage.data?.[0];

    return {
      metric: data.metric,
      byGenre: (byGenre.data ?? []).map((row) => ({
        genre: row.genre as string,
        plays: Number(row.plays),
        tracks: Number(row.tracks),
        p25: num(row.p25),
        median: num(row.median),
        p75: num(row.p75),
        avg: num(row.avg_value),
      })),
      genreTempoMatrix: (matrix.data ?? []).map((row) => ({
        genre: row.genre as string,
        bucket: Number(row.bucket),
        plays: Number(row.plays),
      })),
      scatter: (scatter.data ?? []).map((row) => ({
        trackId: row.track_id as string,
        name: row.name as string,
        artistName: row.artist_name as string | null,
        genre: row.genre as string | null,
        tempo: num(row.tempo),
        energy: num(row.energy),
        danceability: num(row.danceability),
        plays: Number(row.plays),
      })),
      featureTimeline: (timeline.data ?? []).map((row) => ({
        bucket: row.bucket as string,
        avgTempo: num(row.avg_tempo),
        avgEnergy: num(row.avg_energy),
        avgDanceability: num(row.avg_danceability),
        plays: Number(row.plays),
      })),
      byDow: (byDow.data ?? []).map((row) => ({
        dow: Number(row.dow),
        avgTempo: num(row.avg_tempo),
        avgEnergy: num(row.avg_energy),
        plays: Number(row.plays),
      })),
      keyDistribution: (keys.data ?? []).map((row) => ({
        songKey: row.song_key as string,
        plays: Number(row.plays),
        tracks: Number(row.tracks),
      })),
      coverage: {
        totalTracks: Number(cov?.total_tracks ?? 0),
        withTempo: Number(cov?.with_tempo ?? 0),
        withEnergy: Number(cov?.with_energy ?? 0),
        withKey: Number(cov?.with_key ?? 0),
        totalPlays: Number(cov?.total_plays ?? 0),
        playsWithTempo: Number(cov?.plays_with_tempo ?? 0),
        playsWithEnergy: Number(cov?.plays_with_energy ?? 0),
      },
    };
  });

/** Generic metric-by-grouping breakdown driving the Explore controls. */
export const getFeatureExplorer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    rangeSchema.extend({
      metric: metricEnum,
      group: groupEnum,
      limit: z.number().int().min(4).max(40).default(20),
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: rows } = await context.supabase.rpc("stats_feature_breakdown", {
      p_from: data.from,
      p_to: data.to,
      p_metric: data.metric,
      p_group: data.group,
      p_tz: data.timezone,
      p_limit: data.limit,
    });

    return (rows ?? []).map((row) => ({
      label: row.label as string,
      plays: Number(row.plays),
      tracks: Number(row.tracks),
      avg: num(row.avg_value),
      median: num(row.median_value),
      measured: Number(row.measured),
    }));
  });
