import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, TablesUpdate } from "@/integrations/supabase/types";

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
  .validator((input: { result: AnalysisPayload | null; isrc: string; failed?: boolean }) => input)
  .handler(async ({ data }): Promise<{ saved: boolean; error?: string }> => {
   try {
    // This is an always-on best-effort request. Authenticate inside the handler
    // so a session expiring between queueing and saving returns a normal DTO
    // rather than an unhandled middleware 500 that replaces the current page.
    const authHeader = getRequest()?.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!token || !url || !key) return { saved: false, error: "Session unavailable" };

    const authClient = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const { data: claims, error: authError } = await authClient.auth.getClaims(token);
    if (authError || !claims?.claims?.sub) {
      return { saved: false, error: "Session unavailable" };
    }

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
   } catch (error) {
    // The browser lane runs continuously; a storage hiccup must not 500 the tab.
    console.error("[saveAudioAnalysis]", error);
    return { saved: false, error: error instanceof Error ? error.message : String(error) };
   }
  });

/**
 * Headline coverage numbers for the Data page. A recording counts as "queued"
 * when either lane can still fill its tempo: the background lookup, or a
 * browser measurement of its preview clip.
 */
export const getAudioCoverage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("stats_audio_coverage").maybeSingle();

    return {
      total: data?.total ?? 0,
      previews: data?.previews ?? 0,
      tempoKnown: data?.tempo_known ?? 0,
      tempoQueued: data?.tempo_queued ?? 0,
      queuedFromPreview: data?.queued_from_preview ?? 0,
      analyzed: data?.analyzed ?? 0,
      noSource: data?.no_source ?? 0,
    };
  });
