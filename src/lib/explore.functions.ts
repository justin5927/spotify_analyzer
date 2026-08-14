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

interface BundleRow {
  genre?: string | null;
  plays?: number | string | null;
  tracks?: number | string | null;
  p25?: number | string | null;
  median?: number | string | null;
  p75?: number | string | null;
  avg_value?: number | string | null;
  bucket?: number | string | null;
  track_id?: string | null;
  name?: string | null;
  artist_name?: string | null;
  tempo?: number | string | null;
  energy?: number | string | null;
  danceability?: number | string | null;
  avg_tempo?: number | string | null;
  avg_energy?: number | string | null;
  avg_danceability?: number | string | null;
  dow?: number | string | null;
  song_key?: string | null;
}

interface BundleCoverage {
  total_tracks?: number | null;
  with_tempo?: number | null;
  with_energy?: number | null;
  with_key?: number | null;
  total_plays?: number | null;
  plays_with_tempo?: number | null;
  plays_with_energy?: number | null;
}

interface BundlePayload {
  by_genre?: BundleRow[];
  matrix?: BundleRow[];
  scatter?: BundleRow[];
  timeline?: (BundleRow & { bucket?: string | null })[];
  by_dow?: BundleRow[];
  keys?: BundleRow[];
  coverage?: BundleCoverage;
}

/** Reports shared by Patterns and Explore: features cross-cut by genre and time. */
export const getFeatureReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(rangeSchema.extend({ metric: metricEnum.default("tempo") }))
  .handler(async ({ data, context }) => {
    // One round trip: the bundle scans the play history once instead of
    // seven times, which is what made lifetime ranges time out.
    const { data: bundle, error } = await context.supabase.rpc("stats_explore_bundle", {
      p_from: data.from,
      p_to: data.to,
      p_metric: data.metric,
      p_bucket: data.bucket,
      p_tz: data.timezone,
    });

    if (error) throw new Error(`Feature reports failed: ${error.message}`);

    const payload = (bundle ?? {}) as BundlePayload;
    const cov = payload.coverage ?? {};

    return {
      metric: data.metric,
      byGenre: (payload.by_genre ?? []).map((row) => ({
        genre: row.genre as string,
        plays: Number(row.plays),
        tracks: Number(row.tracks),
        p25: num(row.p25),
        median: num(row.median),
        p75: num(row.p75),
        avg: num(row.avg_value),
      })),
      genreTempoMatrix: (payload.matrix ?? []).map((row) => ({
        genre: row.genre as string,
        bucket: Number(row.bucket),
        plays: Number(row.plays),
      })),
      scatter: (payload.scatter ?? []).map((row) => ({
        trackId: row.track_id as string,
        name: row.name as string,
        artistName: row.artist_name ?? null,
        genre: row.genre ?? null,
        tempo: num(row.tempo),
        energy: num(row.energy),
        danceability: num(row.danceability),
        plays: Number(row.plays),
      })),
      featureTimeline: (payload.timeline ?? []).map((row) => ({
        bucket: String(row.bucket),
        avgTempo: num(row.avg_tempo),
        avgEnergy: num(row.avg_energy),
        avgDanceability: num(row.avg_danceability),
        plays: Number(row.plays),
      })),
      byDow: (payload.by_dow ?? []).map((row) => ({
        dow: Number(row.dow),
        avgTempo: num(row.avg_tempo),
        avgEnergy: num(row.avg_energy),
        plays: Number(row.plays),
      })),
      keyDistribution: (payload.keys ?? []).map((row) => ({
        songKey: row.song_key as string,
        plays: Number(row.plays),
        tracks: Number(row.tracks),
      })),
      coverage: {
        totalTracks: Number(cov.total_tracks ?? 0),
        withTempo: Number(cov.with_tempo ?? 0),
        withEnergy: Number(cov.with_energy ?? 0),
        withKey: Number(cov.with_key ?? 0),
        totalPlays: Number(cov.total_plays ?? 0),
        playsWithTempo: Number(cov.plays_with_tempo ?? 0),
        playsWithEnergy: Number(cov.plays_with_energy ?? 0),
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
    const { data: rows, error } = await context.supabase.rpc("stats_feature_breakdown", {
      p_from: data.from,
      p_to: data.to,
      p_metric: data.metric,
      p_group: data.group,
      p_tz: data.timezone,
      p_limit: data.limit,
    });

    if (error) throw new Error(`Feature breakdown failed: ${error.message}`);



    return (rows ?? []).map((row) => ({
      label: row.label as string,
      plays: Number(row.plays),
      tracks: Number(row.tracks),
      avg: num(row.avg_value),
      median: num(row.median_value),
      measured: Number(row.measured),
    }));
  });
