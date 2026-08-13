import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TablesUpdate } from "@/integrations/supabase/types";

export type AnalysisQueueItem = {
  isrc: string;
  trackId: string;
  name: string;
  artistName: string | null;
  previewUrl: string;
};

export type AnalysisPayload = {
  isrc: string;
  tempo: number | null;
  tempoConfidence: number | null;
  songKey: string | null;
  energy: number | null;
  loudness: number | null;
  spectralCentroid: number | null;
  danceability: number | null;
};

/** Tracks the browser lane can still measure: preview available, nothing analyzed yet. */
export const listAnalysisQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { limit?: number; isrc?: string }) => ({
    limit: Math.min(Math.max(input?.limit ?? 3, 1), 10),
    isrc: input?.isrc,
  }))
  .handler(async ({ data, context }): Promise<AnalysisQueueItem[]> => {
    const { supabase } = context;

    let isrcs: string[];
    if (data.isrc) {
      isrcs = [data.isrc];
    } else {
      const { data: pending } = await supabase
        .from("track_enrichment")
        .select("isrc")
        .eq("analysis_status", "pending")
        .lt("analysis_attempts", 3)
        .limit(data.limit * 6);
      if (!pending || pending.length === 0) return [];
      isrcs = pending.map((row) => row.isrc);
    }

    const { data: tracks } = await supabase
      .from("tracks")
      .select("track_id, isrc, name, artist_name, preview_url")
      .in("isrc", isrcs)
      .not("preview_url", "is", null)
      .limit(data.limit);

    return (tracks ?? []).map((row) => ({
      isrc: row.isrc as string,
      trackId: row.track_id,
      name: row.name,
      artistName: row.artist_name,
      previewUrl: row.preview_url as string,
    }));
  });


/** Stores measurements from the browser lane. */
export const saveAudioAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { result: AnalysisPayload | null; isrc: string; failed?: boolean }) => input)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.failed || !data.result) {
      const { data: row } = await supabaseAdmin
        .from("track_enrichment")
        .select("analysis_attempts")
        .eq("isrc", data.isrc)
        .maybeSingle();
      const attempts = (row?.analysis_attempts ?? 0) + 1;
      await supabaseAdmin
        .from("track_enrichment")
        .update({
          analysis_attempts: attempts,
          analysis_status: attempts >= 3 ? "unavailable" : "pending",
        })
        .eq("isrc", data.isrc);
      return { saved: false };
    }

    const result = data.result;
    const patch: TablesUpdate<"track_enrichment"> = {
      energy: result.energy,
      loudness: result.loudness,
      spectral_centroid: result.spectralCentroid,
      danceability: result.danceability,
      analysis_status: "resolved",
      analysis_source: "essentia",
    };
    // Only fill tempo/key when the background lookup lane didn't already.
    const { data: existing } = await supabaseAdmin
      .from("track_enrichment")
      .select("tempo, song_key, tempo_status")
      .eq("isrc", data.isrc)
      .maybeSingle();
    if (existing?.tempo === null && result.tempo !== null) {
      patch["tempo"] = result.tempo;
      patch["tempo_confidence"] = result.tempoConfidence;
      patch["tempo_status"] = "resolved";
      patch["tempo_source"] = "essentia";
    }
    if (!existing?.song_key && result.songKey) patch["song_key"] = result.songKey;

    await supabaseAdmin.from("track_enrichment").update(patch).eq("isrc", data.isrc);
    return { saved: true };
  });

/** Headline coverage numbers for the Data page. */
export const getAudioCoverage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;


    const total = await supabase
      .from("track_enrichment")
      .select("isrc", { count: "exact", head: true });
    const tempoKnown = await supabase
      .from("track_enrichment")
      .select("isrc", { count: "exact", head: true })
      .eq("tempo_status", "resolved");
    const analyzed = await supabase
      .from("track_enrichment")
      .select("isrc", { count: "exact", head: true })
      .eq("analysis_status", "resolved");
    const tempoQueued = await supabase
      .from("track_enrichment")
      .select("isrc", { count: "exact", head: true })
      .eq("tempo_status", "pending")
      .lt("attempts", 3);
    const previews = await supabase
      .from("tracks")
      .select("track_id", { count: "exact", head: true })
      .eq("preview_status", "resolved");

    return {
      total: total.count ?? 0,
      tempoKnown: tempoKnown.count ?? 0,
      tempoQueued: tempoQueued.count ?? 0,
      analyzed: analyzed.count ?? 0,
      previews: previews.count ?? 0,
    };
  });
