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
  key?: string | null;
};

export function matchesAudioProfile(
  track: {
    tempo?: number | null;
    energy?: number | null;
    danceability?: number | null;
    songKey?: string | null;
  },
  filters: AudioProfileFilters,
): boolean {
  const normalizeKey = (value: string | null | undefined) => {
    const raw = value?.toUpperCase().replace(/♯/g, "#").replace(/♭/g, "b").trim() ?? null;
    if (!raw) return null;

    const root = raw.split(/\s+/)[0].replace(/[^A-G#B]/g, "");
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

async function fetchAllMeasuredTracks() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const rows: Array<{
    track_id: string | null;
    isrc: string | null;
    spotify_uri: string | null;
    name: string | null;
    artist_name: string | null;
    album_image_url: string | null;
  }> = [];

  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from("tracks")
      .select("track_id, isrc, spotify_uri, name, artist_name, album_image_url")
      .not("isrc", "is", null)
      .range(offset, offset + pageSize - 1);

    if (error) throw error;

    const chunk = (data ?? []) as typeof rows;
    rows.push(...chunk);

    if (chunk.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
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
};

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
    const { items: accessible, probeFailures } = await filterAccessiblePlaylists(out, (id) =>
      spotifyRequest(`/playlists/${id}/items?limit=1&fields=total`, token),
    );

    return { playlists: accessible, needsReconnect: false, probeFailures, fetched: out.length };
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
    }

    const token = await (await import("@/lib/spotify.server")).getValidAccessToken(context.userId);
    if (!token) return fail("Connect your Spotify account first.", true);

    let uris: string[] = data.uris ?? [];

    if (!data.uris) {
    const trackRows = await fetchAllMeasuredTracks();

    const isrcs = [...new Set(trackRows.map((row) => row.isrc).filter(Boolean) as string[])];
    const featureMap = new Map<string, { tempo: number | null; energy: number | null; danceability: number | null; songKey: string | null }>();

    for (let i = 0; i < isrcs.length; i += 300) {
      const { data: rows } = await supabaseAdmin
        .from("track_enrichment")
        .select("isrc, tempo, energy, danceability, song_key")
        .in("isrc", isrcs.slice(i, i + 300));

      for (const row of rows ?? []) {
        featureMap.set(row.isrc, {
          tempo: row.tempo === null ? null : Number(row.tempo),
          energy: row.energy === null ? null : Number(row.energy),
          danceability: row.danceability === null ? null : Number(row.danceability),
          songKey: row.song_key ?? null,
        });
      }
    }

    uris = (trackRows ?? [])
      .map((track) => {
        const feature = track.isrc ? featureMap.get(track.isrc) : null;
        if (!feature) return null;
        if (
          !matchesAudioProfile(
            {
              tempo: feature.tempo,
              energy: feature.energy,
              danceability: feature.danceability,
              songKey: feature.songKey,
            },
            {
              tempoMin: data.tempoMin,
              tempoMax: data.tempoMax,
              energyMin: data.energyMin,
              energyMax: data.energyMax,
              danceabilityMin: data.danceabilityMin,
              danceabilityMax: data.danceabilityMax,
              key: data.key ?? null,
            },
          )
        ) {
          return null;
        }
        return track.spotify_uri ?? (track.track_id ? `spotify:track:${track.track_id}` : null);
      })
      .filter((value): value is string => Boolean(value))
      .slice(0, data.limit);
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
      key: z.string().trim().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ matches: number }> => {
    const trackRows = await fetchAllMeasuredTracks();

    const isrcs = [...new Set(trackRows.map((row) => row.isrc).filter(Boolean) as string[])];
    let matches = 0;

    for (let i = 0; i < isrcs.length; i += 300) {
      const { data: rows } = await supabaseAdmin
        .from("track_enrichment")
        .select("isrc, tempo, energy, danceability, song_key")
        .in("isrc", isrcs.slice(i, i + 300));

      for (const row of rows ?? []) {
        const ok = matchesAudioProfile(
          {
            tempo: row.tempo === null ? null : Number(row.tempo),
            energy: row.energy === null ? null : Number(row.energy),
            danceability: row.danceability === null ? null : Number(row.danceability),
            songKey: row.song_key ?? null,
          },
          {
            tempoMin: data.tempoMin,
            tempoMax: data.tempoMax,
            energyMin: data.energyMin,
            energyMax: data.energyMax,
            danceabilityMin: data.danceabilityMin,
            danceabilityMax: data.danceabilityMax,
            key: data.key ?? null,
          },
        );
        if (ok) matches += 1;
      }
    }

    return { matches };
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
      key: z.string().trim().optional(),
      limit: z.number().int().min(1).max(200).default(200),
    }),
  )
  .handler(async ({ data }): Promise<{ candidates: FocusedCandidate[]; total: number }> => {
    const rows = await fetchAllMeasuredTracks();
    const isrcs = [...new Set(rows.map((row) => row.isrc).filter(Boolean) as string[])];
    const featureMap = new Map<
      string,
      { tempo: number | null; energy: number | null; danceability: number | null; songKey: string | null }
    >();

    for (let i = 0; i < isrcs.length; i += 300) {
      const { data: chunk } = await supabaseAdmin
        .from("track_enrichment")
        .select("isrc, tempo, energy, danceability, song_key")
        .in("isrc", isrcs.slice(i, i + 300));
      for (const row of chunk ?? []) {
        featureMap.set(row.isrc, {
          tempo: row.tempo === null ? null : Number(row.tempo),
          energy: row.energy === null ? null : Number(row.energy),
          danceability: row.danceability === null ? null : Number(row.danceability),
          songKey: row.song_key ?? null,
        });
      }
    }

    const filters = {
      tempoMin: data.tempoMin,
      tempoMax: data.tempoMax,
      energyMin: data.energyMin,
      energyMax: data.energyMax,
      danceabilityMin: data.danceabilityMin,
      danceabilityMax: data.danceabilityMax,
      key: data.key ?? null,
    };

    const candidates: FocusedCandidate[] = [];
    let total = 0;
    const seen = new Set<string>();

    for (const row of rows) {
      const feature = row.isrc ? featureMap.get(row.isrc) : null;
      if (!feature) continue;
      if (!matchesAudioProfile(feature, filters)) continue;
      const uri = row.spotify_uri ?? (row.track_id ? `spotify:track:${row.track_id}` : null);
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      total += 1;
      if (candidates.length >= data.limit) continue;
      candidates.push({
        trackId: row.track_id,
        uri,
        name: row.name ?? "Unknown track",
        artistName: row.artist_name ?? null,
        albumImage: row.album_image_url ?? null,
        tempo: feature.tempo,
        energy: feature.energy,
        danceability: feature.danceability,
        songKey: feature.songKey,
      });
    }

    candidates.sort((a, b) => (b.tempo ?? 0) - (a.tempo ?? 0));
    return { candidates, total };
  });
