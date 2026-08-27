import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AudioProfileFilters = {
  tempoMin?: number | null;
  tempoMax?: number | null;
  energyMin?: number | null;
  energyMax?: number | null;
  danceabilityMin?: number | null;
  danceabilityMax?: number | null;
  loudnessMin?: number | null;
  loudnessMax?: number | null;
  brightnessMin?: number | null;
  brightnessMax?: number | null;
  key?: string | null;
};

export function matchesAudioProfile(
  track: {
    tempo?: number | null;
    energy?: number | null;
    danceability?: number | null;
    loudness?: number | null;
    brightness?: number | null;
    songKey?: string | null;
  },
  filters: AudioProfileFilters,
): boolean {
  const normalizeKey = (value: string | null | undefined) => {
    const raw = value?.toUpperCase().replace(/♯/g, "#").replace(/♭/g, "b").trim() ?? null;
    if (!raw) return null;

    const root = raw.split(/\s+/)[0]?.replace(/[^A-G#B]/g, "") ?? "";
    const map: Record<string, string> = {
      C: "C",
      "C#": "C#",
      CB: "B",
      DB: "C#",
      D: "D",
      "D#": "D#",
      EB: "D#",
      E: "E",
      F: "F",
      "F#": "F#",
      GB: "F#",
      G: "G",
      "G#": "G#",
      AB: "G#",
      A: "A",
      "A#": "A#",
      BB: "A#",
      B: "B",
    };

    return map[root] ?? root;
  };

  const tempo = typeof track.tempo === "number" ? track.tempo : null;
  const energy = typeof track.energy === "number" ? track.energy : null;
  const danceability = typeof track.danceability === "number" ? track.danceability : null;
  const loudness = typeof track.loudness === "number" ? track.loudness : null;
  const brightness = typeof track.brightness === "number" ? track.brightness : null;
  const key = normalizeKey(track.songKey);
  const targetKey = normalizeKey(filters.key ?? null);

  const tempoFilterIsOpen = (filters.tempoMin ?? 0) <= 0 && (filters.tempoMax ?? 300) >= 300;
  const energyFilterIsOpen = (filters.energyMin ?? 0) <= 0 && (filters.energyMax ?? 1) >= 1;
  const danceabilityFilterIsOpen =
    (filters.danceabilityMin ?? 0) <= 0 && (filters.danceabilityMax ?? 1) >= 1;

  if (tempo !== null) {
    if (filters.tempoMin !== null && filters.tempoMin !== undefined && tempo < filters.tempoMin) return false;
    if (filters.tempoMax !== null && filters.tempoMax !== undefined && tempo > filters.tempoMax) return false;
  } else if (!tempoFilterIsOpen) {
    return false;
  }

  if (energy !== null) {
    if (filters.energyMin !== null && filters.energyMin !== undefined && energy < filters.energyMin) return false;
    if (filters.energyMax !== null && filters.energyMax !== undefined && energy > filters.energyMax) return false;
  } else if (!energyFilterIsOpen) {
    return false;
  }

  if (danceability !== null) {
    if (filters.danceabilityMin !== null && filters.danceabilityMin !== undefined && danceability < filters.danceabilityMin) return false;
    if (filters.danceabilityMax !== null && filters.danceabilityMax !== undefined && danceability > filters.danceabilityMax) return false;
  } else if (!danceabilityFilterIsOpen) {
    return false;
  }

  if (
    filters.loudnessMin !== null &&
    filters.loudnessMin !== undefined &&
    filters.loudnessMax !== null &&
    filters.loudnessMax !== undefined
  ) {
    if (loudness === null) return false;
    if (loudness < filters.loudnessMin || loudness > filters.loudnessMax) return false;
  }

  if (
    filters.brightnessMin !== null &&
    filters.brightnessMin !== undefined &&
    filters.brightnessMax !== null &&
    filters.brightnessMax !== undefined
  ) {
    if (brightness === null) return false;
    if (brightness < filters.brightnessMin || brightness > filters.brightnessMax) return false;
  }

  if (targetKey && (!key || key !== targetKey)) return false;
  return true;
}

export type PlaylistSummary = {
  id: string;
  name: string;
  image: string | null;
  owner: string | null;
  tracks: number;
  isOwner: boolean;
};

export type PlaylistMetricStats = {
  measured: number;
  avg: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
};

export type PlaylistAnalysis = {
  id: string;
  name: string;
  image: string | null;
  totalTracks: number;
  withIsrc: number;
  measuredTempo: number;
  measuredEnergy: number;
  tempo: PlaylistMetricStats;
  energy: PlaylistMetricStats;
  danceability: PlaylistMetricStats;
  loudness: PlaylistMetricStats;
  brightness: PlaylistMetricStats;
  tempoHistogram: { bucket: number; tracks: number }[];
  keys: { songKey: string; tracks: number }[];
  topArtists: { name: string; tracks: number }[];
  extremes: {
    fastest: { name: string; artistName: string | null; tempo: number } | null;
    slowest: { name: string; artistName: string | null; tempo: number } | null;
  };
  /** Set when Spotify refuses to serve this playlist (algorithmic/editorial or no access). */
  unavailable?: string | null;
};

export type PlaylistSkip = { id: string; reason: string };

export type PlaylistAnalysisResult = {
  reports: PlaylistAnalysis[];
  skipped: PlaylistSkip[];
};

type FocusedMatchRow = {
  track_id: string;
  uri: string;
  name: string | null;
  artist_name: string | null;
  album_image: string | null;
  tempo: number | null;
  energy: number | null;
  danceability: number | null;
  loudness: number | null;
  brightness: number | null;
  song_key: string | null;
  total: number;
};

/**
 * Runs the whole filter match inside Postgres (single round trip) instead of
 * downloading the library and filtering in JS.
 */
async function matchFocusedTracks(
  supabase: unknown,
  filters: {
    tempoMin: number;
    tempoMax: number;
    energyMin: number;
    energyMax: number;
    danceabilityMin: number;
    danceabilityMax: number;
    loudnessMin?: number | null;
    loudnessMax?: number | null;
    brightnessMin?: number | null;
    brightnessMax?: number | null;
    key?: string | null;
    seedTrackId?: string | null;
  },
  limit: number,
): Promise<{ rows: FocusedMatchRow[]; total: number }> {
  const client = supabase as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };

  const { data, error } = await client.rpc("match_focused_tracks", {
    p_tempo_min: filters.tempoMin,
    p_tempo_max: filters.tempoMax,
    p_energy_min: filters.energyMin,
    p_energy_max: filters.energyMax,
    p_dance_min: filters.danceabilityMin,
    p_dance_max: filters.danceabilityMax,
    p_loudness_min: filters.loudnessMin ?? null,
    p_loudness_max: filters.loudnessMax ?? null,
    p_brightness_min: filters.brightnessMin ?? null,
    p_brightness_max: filters.brightnessMax ?? null,
    p_key: filters.key ?? null,
    p_seed_track_id: filters.seedTrackId ?? null,
    p_limit: limit,
  });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as FocusedMatchRow[];
  return { rows, total: rows[0] ? Number(rows[0].total) : 0 };
}




export type BuildPlaylistResult =
  | { ok: true; playlistId: string; url: string; count: number }
  | { ok: false; message: string; needsReconnect?: boolean };

export type PlaylistListResult = {
  playlists: PlaylistSummary[];
  /** True when the stored Spotify token was issued without the playlist scopes. */
  needsReconnect: boolean;
  /** Playlists whose accessibility probe failed for transient reasons (rate limits, 5xx). */
  probeFailures?: number;
  /** How many playlists Spotify returned before filtering. */
  fetched?: number;
  /** Set when Spotify rate limited us; seconds until requests are accepted again. */
  rateLimitedSeconds?: number;
};

/** Pulls the retry-after seconds out of a Spotify rate-limit error, if it is one. */
function rateLimitRetrySeconds(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes("rate limited")) return null;
  const match = /retry after (\d+)s/.exec(message);
  return match?.[1] ? Number(match[1]) : 0;
}

/** The playlists on the signed-in Spotify account, owned and followed. */
export const listSpotifyPlaylists = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PlaylistListResult> => {
    const { getValidAccessToken, spotifyRequest } = await import("@/lib/spotify.server");
    const token = await getValidAccessToken(context.userId);
    if (!token) return { playlists: [], needsReconnect: true };

    const { data: auth } = await context.supabase
      .from("profiles")
      .select("spotify_user_id")
      .eq("id", context.userId)
      .maybeSingle();
    const me = auth?.spotify_user_id ?? null;

    const out: PlaylistSummary[] = [];
    for (let offset = 0; offset < 300; offset += 50) {
      const { playlistTrackTotal } = await import("@/lib/playlists.server");
      let page: {
        items?: Array<import("@/lib/playlists.server").SpotifyPlaylistSummaryItem>;
        next?: string | null;
      };
      try {
        page = (await spotifyRequest(
          `/me/playlists?limit=50&offset=${offset}`,
          token,
        )) as typeof page;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Tokens minted before the playlist scopes were added come back 403.
        if (message.includes("(403)")) return { playlists: out, needsReconnect: true };
        // Rate limited: keep whatever we already have instead of blanking the page.
        const retry = rateLimitRetrySeconds(error);
        if (retry !== null) {
          return { playlists: out, needsReconnect: false, rateLimitedSeconds: retry };
        }
        throw error;
      }
      for (const item of page.items ?? []) {
        if (!item?.id) continue;
        const { isPlayablePlaylistSummary } = await import("@/lib/playlists.server");
        if (!isPlayablePlaylistSummary(item, me)) continue;
        out.push({
          id: item.id,
          name: item.name ?? "Untitled playlist",
          image: item.images?.[0]?.url ?? null,
          owner: item.owner?.display_name ?? null,
          tracks: playlistTrackTotal(item),
          isOwner: Boolean(me && item.owner?.id === me),
        });
      }
      if (!page.next) break;
    }

    // Drop only what Spotify explicitly refuses; transient probe failures keep the playlist.
    const { filterAccessiblePlaylists } = await import("@/lib/playlists.server");
    // Once Spotify rate limits us, stop probing entirely — every extra call
    // just extends the cooldown — and keep the remaining playlists.
    let rateLimited: number | null = null;
    const { items: accessible, probeFailures } = await filterAccessiblePlaylists(out, async (id) => {
      if (rateLimited !== null) return;
      try {
        return await spotifyRequest(`/playlists/${id}/items?limit=1&fields=total`, token);
      } catch (error) {
        const retry = rateLimitRetrySeconds(error);
        if (retry !== null) {
          rateLimited = retry;
          return;
        }
        throw error;
      }
    });

    return {
      playlists: accessible,
      needsReconnect: false,
      probeFailures,
      fetched: out.length,
      ...(rateLimited !== null ? { rateLimitedSeconds: rateLimited as number } : {}),
    };
  });

/**
 * Reads the selected playlists straight from Spotify, joins each track to the
 * enrichment table by ISRC, and returns an audio profile per playlist. Tracks
 * we have never seen are upserted so the background lanes can measure them.
 */
export const buildFocusedPlaylist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      name: z.string().min(1).max(80),
      description: z.string().max(240).optional(),
      tempoMin: z.number().min(0).max(300),
      tempoMax: z.number().min(0).max(300),
      energyMin: z.number().min(0).max(1),
      energyMax: z.number().min(0).max(1),
      danceabilityMin: z.number().min(0).max(1),
      danceabilityMax: z.number().min(0).max(1),
      loudnessMin: z.number().min(-80).max(0).optional(),
      loudnessMax: z.number().min(-80).max(0).optional(),
      brightnessMin: z.number().min(0).max(20000).optional(),
      brightnessMax: z.number().min(0).max(20000).optional(),
      key: z.string().trim().optional(),
      limit: z.number().int().min(10).max(100).default(40),
      /** Explicit ordered track URIs picked in the app; skips filter matching. */
      uris: z.array(z.string().min(1).max(120)).min(1).max(100).optional(),
    }),
  )
  .handler(async ({ data, context }): Promise<BuildPlaylistResult> => {
    const fail = (message: string, needsReconnect = false): BuildPlaylistResult => ({
      ok: false,
      message,
      needsReconnect,
    });
    if (!data.uris) {
      if (data.tempoMin > data.tempoMax) return fail("Tempo minimum must be lower than the maximum.");
      if (data.energyMin > data.energyMax) return fail("Energy minimum must be lower than the maximum.");
      if (data.danceabilityMin > data.danceabilityMax) {
        return fail("Danceability minimum must be lower than the maximum.");
      }
      if (data.loudnessMin !== undefined && data.loudnessMax !== undefined && data.loudnessMin > data.loudnessMax) {
        return fail("Loudness minimum must be lower than the maximum.");
      }
      if (data.brightnessMin !== undefined && data.brightnessMax !== undefined && data.brightnessMin > data.brightnessMax) {
        return fail("Brightness minimum must be lower than the maximum.");
      }
    }

    const token = await (await import("@/lib/spotify.server")).getValidAccessToken(context.userId);
    if (!token) return fail("Connect your Spotify account first.", true);

    let uris: string[] = data.uris ?? [];

    if (!data.uris) {
      const { rows } = await matchFocusedTracks(
        context.supabase,
        {
          tempoMin: data.tempoMin,
          tempoMax: data.tempoMax,
          energyMin: data.energyMin,
          energyMax: data.energyMax,
          danceabilityMin: data.danceabilityMin,
          danceabilityMax: data.danceabilityMax,
          loudnessMin: data.loudnessMin ?? null,
          loudnessMax: data.loudnessMax ?? null,
          brightnessMin: data.brightnessMin ?? null,
          brightnessMax: data.brightnessMax ?? null,
          key: data.key ?? null,
        },
        data.limit,
      );
      uris = rows.map((row) => row.uri).slice(0, data.limit);
    }


    if (uris.length === 0) {
      return fail("No tracks matched those filters yet. Try widening the range or choosing a broader key.");
    }


    const createResponse = await fetch("https://api.spotify.com/v1/me/playlists", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: data.name,
        description: data.description ?? `Focused mix · ${data.tempoMin}-${data.tempoMax} BPM`,
        public: false,
      }),
    });

    const payload = (await createResponse.json()) as { id?: string; error?: { message?: string } };
    if (!createResponse.ok || !payload.id) {
      if (createResponse.status === 401) {
        return fail(
          "Your Spotify session has expired. Reconnect Spotify on the Data page, then try again.",
          true,
        );
      }
      return fail(
        payload.error?.message
          ? `Spotify could not create the playlist: ${payload.error.message}`
          : `Spotify could not create the playlist (${createResponse.status}).`,
      );
    }

    const addResponse = await fetch(`https://api.spotify.com/v1/playlists/${payload.id}/items`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uris }),
    });

    const addPayload = (await addResponse.json()) as { error?: { message?: string } };
    if (!addResponse.ok) {
      if (addResponse.status === 401) {
        return fail(
          "Your Spotify session expired before tracks were added. Reconnect Spotify on the Data page, then try again.",
          true,
        );
      }
      return fail(
        addPayload.error?.message
          ? `Spotify could not add the matching tracks: ${addPayload.error.message}`
          : `Spotify could not add the matching tracks (${addResponse.status}).`,
      );
    }

    return {
      ok: true,
      playlistId: payload.id,
      url: `https://open.spotify.com/playlist/${payload.id}`,
      count: uris.length,
    };
  });

/** How many measured tracks currently satisfy the mix filters (no Spotify write). */
export const countFocusedMatches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      tempoMin: z.number().min(0).max(300),
      tempoMax: z.number().min(0).max(300),
      energyMin: z.number().min(0).max(1),
      energyMax: z.number().min(0).max(1),
      danceabilityMin: z.number().min(0).max(1),
      danceabilityMax: z.number().min(0).max(1),
      loudnessMin: z.number().min(-80).max(0).optional(),
      loudnessMax: z.number().min(-80).max(0).optional(),
      brightnessMin: z.number().min(0).max(20000).optional(),
      brightnessMax: z.number().min(0).max(20000).optional(),
      key: z.string().trim().optional(),
    }),
  )
  .handler(async ({ data, context }): Promise<{ matches: number }> => {
    const { total } = await matchFocusedTracks(
      context.supabase,
      {
        tempoMin: data.tempoMin,
        tempoMax: data.tempoMax,
        energyMin: data.energyMin,
        energyMax: data.energyMax,
        danceabilityMin: data.danceabilityMin,
        danceabilityMax: data.danceabilityMax,
        loudnessMin: data.loudnessMin ?? null,
        loudnessMax: data.loudnessMax ?? null,
        brightnessMin: data.brightnessMin ?? null,
        brightnessMax: data.brightnessMax ?? null,
        key: data.key ?? null,
      },
      1,
    );

    return { matches: total };
  });




export const analyzePlaylists = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ playlistIds: z.array(z.string().min(1).max(64)).min(1).max(3) }))
  .handler(async ({ data, context }): Promise<PlaylistAnalysisResult> => {
    const { getValidAccessToken, spotifyRequest } = await import("@/lib/spotify.server");
    const { metricStats, playlistEntryTrack } =
      await import("@/lib/playlists.server");

    const token = await getValidAccessToken(context.userId);
    if (!token) throw new Error("Connect your Spotify account first.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const results: PlaylistAnalysis[] = [];
    const skipped: PlaylistSkip[] = [];

    const TRACK_FIELDS =
      "id,name,duration_ms,external_ids(isrc),artists(id,name),album(name,images)";

    for (const playlistId of data.playlistIds) {
      type Row = {
        trackId: string;
        name: string;
        artistName: string | null;
        artistId: string | null;
        albumName: string | null;
        albumImage: string | null;
        durationMs: number | null;
        isrc: string | null;
      };
      const rows: Row[] = [];
      let meta: { name?: string; images?: Array<{ url?: string }> };

      try {
        meta = (await spotifyRequest(`/playlists/${playlistId}?fields=name,images`, token)) as {
          name?: string;
          images?: Array<{ url?: string }>;
        };

        // Spotify's current collection endpoint is /items; /tracks now 403s for
        // many accounts. Keep the legacy path as a fallback for older responses.
        let useLegacy = false;
        for (let offset = 0; offset < 2000; offset += 100) {
          const query = `limit=100&offset=${offset}&fields=next,items(item(${TRACK_FIELDS}),track(${TRACK_FIELDS}))`;
          type Page = {
            next?: string | null;
            items?: Array<import("@/lib/playlists.server").SpotifyPlaylistEntry>;
          };
          let page: Page;
          try {
            page = (await spotifyRequest(
              `/playlists/${playlistId}/${useLegacy ? "tracks" : "items"}?${query}`,
              token,
            )) as Page;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (!useLegacy && (message.includes("(404)") || message.includes("(400)"))) {
              useLegacy = true;
              offset -= 100;
              continue;
            }
            throw error;
          }
          for (const item of page.items ?? []) {
            const track = playlistEntryTrack(item);
            if (!track?.id) continue;
            rows.push({
              trackId: track.id,
              name: track.name ?? "Unknown",
              artistName: track.artists?.[0]?.name ?? null,
              artistId: track.artists?.[0]?.id ?? null,
              albumName: track.album?.name ?? null,
              albumImage: track.album?.images?.[0]?.url ?? null,
              durationMs: track.duration_ms ?? null,
              isrc: track.external_ids?.isrc ?? null,
            });
          }
          if (!page.next) break;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Algorithmic/editorial playlists are blocked for apps — report, don't hide.
        if (message.includes("(403)") || message.includes("(404)")) {
          skipped.push({
            id: playlistId,
            reason: "Spotify wouldn't share this playlist's tracks with the app.",
          });
          continue;
        }
        skipped.push({ id: playlistId, reason: message });
        continue;
      }



      // Keep the catalog fed so the enrichment lanes can fill anything missing.
      if (rows.length) {
        await supabaseAdmin.from("tracks").upsert(
          rows.map((row) => ({
            track_id: row.trackId,
            name: row.name,
            artist_name: row.artistName,
            artist_id: row.artistId,
            album_name: row.albumName,
            album_image_url: row.albumImage,
            duration_ms: row.durationMs,
            isrc: row.isrc,
            metadata_status: row.isrc ? "resolved" : "pending",
          })) as never,
          { onConflict: "track_id", ignoreDuplicates: true },
        );
        const isrcs = [...new Set(rows.map((row) => row.isrc).filter(Boolean))] as string[];
        if (isrcs.length) {
          await supabaseAdmin
            .from("track_enrichment")
            .upsert(isrcs.map((isrc) => ({ isrc })) as never, {
              onConflict: "isrc",
              ignoreDuplicates: true,
            });
        }
      }

      const isrcs = [...new Set(rows.map((row) => row.isrc).filter(Boolean))] as string[];
      const enrichment = new Map<
        string,
        {
          tempo: number | null;
          energy: number | null;
          danceability: number | null;
          loudness: number | null;
          spectral_centroid: number | null;
          song_key: string | null;
        }
      >();
      for (let i = 0; i < isrcs.length; i += 300) {
        const { data: chunk } = await supabaseAdmin
          .from("track_enrichment")
          .select("isrc, tempo, energy, danceability, loudness, spectral_centroid, song_key")
          .in("isrc", isrcs.slice(i, i + 300));
        for (const row of chunk ?? []) enrichment.set(row.isrc, row);
      }

      const pick = (key: "tempo" | "energy" | "danceability" | "loudness" | "spectral_centroid") =>
        rows
          .map((row) => (row.isrc ? enrichment.get(row.isrc)?.[key] : null))
          .filter((value): value is number => value !== null && value !== undefined)
          .map(Number);

      const tempos = rows
        .map((row) => ({ row, tempo: row.isrc ? (enrichment.get(row.isrc)?.tempo ?? null) : null }))
        .filter((entry): entry is { row: Row; tempo: number } => entry.tempo !== null)
        .sort((a, b) => b.tempo - a.tempo);

      const buckets = new Map<number, number>();
      for (const entry of tempos) {
        const bucket = Math.max(60, Math.min(200, Math.floor(entry.tempo / 10) * 10));
        buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
      }

      const keyCounts = new Map<string, number>();
      const artistCounts = new Map<string, number>();
      for (const row of rows) {
        const songKey = row.isrc ? enrichment.get(row.isrc)?.song_key : null;
        if (songKey) keyCounts.set(songKey, (keyCounts.get(songKey) ?? 0) + 1);
        if (row.artistName)
          artistCounts.set(row.artistName, (artistCounts.get(row.artistName) ?? 0) + 1);
      }

      const fastest = tempos[0];
      const slowest = tempos[tempos.length - 1];

      results.push({
        id: playlistId,
        name: meta.name ?? "Playlist",
        image: meta.images?.[0]?.url ?? null,
        totalTracks: rows.length,
        withIsrc: isrcs.length,
        measuredTempo: tempos.length,
        measuredEnergy: pick("energy").length,
        tempo: metricStats(pick("tempo")),
        energy: metricStats(pick("energy")),
        danceability: metricStats(pick("danceability")),
        loudness: metricStats(pick("loudness")),
        brightness: metricStats(pick("spectral_centroid")),
        tempoHistogram: [...buckets.entries()]
          .map(([bucket, tracks]) => ({ bucket, tracks }))
          .sort((a, b) => a.bucket - b.bucket),
        keys: [...keyCounts.entries()]
          .map(([songKey, tracks]) => ({ songKey, tracks }))
          .sort((a, b) => b.tracks - a.tracks),
        topArtists: [...artistCounts.entries()]
          .map(([name, tracks]) => ({ name, tracks }))
          .sort((a, b) => b.tracks - a.tracks)
          .slice(0, 8),
        extremes: {
          fastest: fastest
            ? { name: fastest.row.name, artistName: fastest.row.artistName, tempo: fastest.tempo }
            : null,
          slowest: slowest
            ? { name: slowest.row.name, artistName: slowest.row.artistName, tempo: slowest.tempo }
            : null,
        },
      });
    }

    return { reports: results, skipped };
  });

export type FocusedCandidate = {
  trackId: string;
  uri: string;
  name: string;
  artistName: string | null;
  albumImage: string | null;
  tempo: number | null;
  energy: number | null;
  danceability: number | null;
  loudness?: number | null;
  brightness?: number | null;
  songKey: string | null;
};

/** The measured tracks matching the mix filters, for in-app selection and ordering. */
export const previewFocusedMatches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      tempoMin: z.number().min(0).max(300),
      tempoMax: z.number().min(0).max(300),
      energyMin: z.number().min(0).max(1),
      energyMax: z.number().min(0).max(1),
      danceabilityMin: z.number().min(0).max(1),
      danceabilityMax: z.number().min(0).max(1),
      loudnessMin: z.number().min(-80).max(0).optional(),
      loudnessMax: z.number().min(-80).max(0).optional(),
      brightnessMin: z.number().min(0).max(20000).optional(),
      brightnessMax: z.number().min(0).max(20000).optional(),
      key: z.string().trim().optional(),
      seedTrackId: z.string().trim().max(64).optional(),
      limit: z.number().int().min(1).max(200).default(200),
    }),
  )
  .handler(async ({ data, context }): Promise<{ candidates: FocusedCandidate[]; total: number }> => {
    const { rows, total } = await matchFocusedTracks(
      context.supabase,
      {
        tempoMin: data.tempoMin,
        tempoMax: data.tempoMax,
        energyMin: data.energyMin,
        energyMax: data.energyMax,
        danceabilityMin: data.danceabilityMin,
        danceabilityMax: data.danceabilityMax,
        loudnessMin: data.loudnessMin ?? null,
        loudnessMax: data.loudnessMax ?? null,
        brightnessMin: data.brightnessMin ?? null,
        brightnessMax: data.brightnessMax ?? null,
        key: data.key ?? null,
        seedTrackId: data.seedTrackId ?? null,
      },
      data.limit,
    );


    const candidates: FocusedCandidate[] = rows.map((row) => ({
      trackId: row.track_id,
      uri: row.uri,
      name: row.name ?? "Unknown track",
      artistName: row.artist_name ?? null,
      albumImage: row.album_image ?? null,
      tempo: row.tempo === null ? null : Number(row.tempo),
      energy: row.energy === null ? null : Number(row.energy),
      danceability: row.danceability === null ? null : Number(row.danceability),
      loudness: row.loudness === null ? null : Number(row.loudness),
      brightness: row.brightness === null ? null : Number(row.brightness),
      songKey: row.song_key ?? null,
    }));

    return { candidates, total };
  });


export type LibraryBounds = {
  maxTempo: number;
  maxEnergy: number;
  maxDanceability: number;
  measured: number;
};

/** Highest measured feature values across the signed-in listener's own library. */
export const getLibraryBounds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<LibraryBounds> => {
    const client = context.supabase as unknown as {
      rpc: (
        fn: string,
        args?: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
    const { data, error } = await client.rpc("library_feature_bounds", {});
    if (error) throw new Error(error.message);

    const row = ((data ?? []) as Array<{
      max_tempo: number | null;
      max_energy: number | null;
      max_danceability: number | null;
      measured: number | null;
    }>)[0];

    return {
      maxTempo: Math.max(1, Math.ceil(Number(row?.max_tempo ?? 220))),
      maxEnergy: Math.min(1, Math.max(0.1, Math.ceil(Number(row?.max_energy ?? 1) * 100) / 100)),
      maxDanceability: Math.min(1, Math.max(0.1, Math.ceil(Number(row?.max_danceability ?? 1) * 100) / 100)),
      measured: Number(row?.measured ?? 0),
    };
  });

/** Type-ahead over the listener's own tracks, used to pick a "similar to" seed. */
export const searchLibraryTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ query: z.string().trim().min(1).max(80) }))
  .handler(async ({ data, context }): Promise<{ results: FocusedCandidate[] }> => {
    const client = context.supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
    const { data: rows, error } = await client.rpc("search_library_tracks", {
      p_query: data.query,
      p_limit: 12,
    });
    if (error) throw new Error(error.message);

    const results = ((rows ?? []) as FocusedMatchRow[]).map((row) => ({
      trackId: row.track_id,
      uri: row.uri,
      name: row.name ?? "Unknown track",
      artistName: row.artist_name ?? null,
      albumImage: row.album_image ?? null,
      tempo: row.tempo === null ? null : Number(row.tempo),
      energy: row.energy === null ? null : Number(row.energy),
      danceability: row.danceability === null ? null : Number(row.danceability),
      loudness: row.loudness === null || row.loudness === undefined ? null : Number(row.loudness),
      brightness:
        row.brightness === null || row.brightness === undefined ? null : Number(row.brightness),
      songKey: row.song_key ?? null,
    }));

    return { results };
  });
