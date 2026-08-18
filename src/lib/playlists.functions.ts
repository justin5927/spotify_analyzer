import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

const EMPTY_STATS: PlaylistMetricStats = {
  measured: 0,
  avg: null,
  median: null,
  min: null,
  max: null,
};

function unavailablePlaylist(id: string, reason: string): PlaylistAnalysis {
  return {
    id,
    name: "Unavailable playlist",
    image: null,
    totalTracks: 0,
    withIsrc: 0,
    measuredTempo: 0,
    measuredEnergy: 0,
    tempo: EMPTY_STATS,
    energy: EMPTY_STATS,
    danceability: EMPTY_STATS,
    loudness: EMPTY_STATS,
    brightness: EMPTY_STATS,
    tempoHistogram: [],
    keys: [],
    topArtists: [],
    extremes: { fastest: null, slowest: null },
    unavailable: reason,
  };
}

function stats(values: number[]): PlaylistMetricStats {
  if (values.length === 0) return { measured: 0, avg: null, median: null, min: null, max: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    measured: sorted.length,
    avg: values.reduce((sum, value) => sum + value, 0) / values.length,
    median:
      sorted.length % 2 === 0 ? ((sorted[mid - 1]! + sorted[mid]!) / 2) : sorted[mid]!,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
  };
}

export type PlaylistListResult = {
  playlists: PlaylistSummary[];
  /** True when the stored Spotify token was issued without the playlist scopes. */
  needsReconnect: boolean;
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
      let page: {
        items?: Array<{
          id?: string;
          name?: string;
          images?: Array<{ url?: string }>;
          owner?: { id?: string; display_name?: string };
          tracks?: { total?: number };
        }>;
        next?: string | null;
      };
      try {
        page = (await spotifyRequest(`/me/playlists?limit=50&offset=${offset}`, token)) as typeof page;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Tokens minted before the playlist scopes were added come back 403.
        if (message.includes("(403)")) return { playlists: out, needsReconnect: true };
        throw error;
      }
      for (const item of page.items ?? []) {
        if (!item?.id) continue;
        out.push({
          id: item.id,
          name: item.name ?? "Untitled playlist",
          image: item.images?.[0]?.url ?? null,
          owner: item.owner?.display_name ?? null,
          tracks: item.tracks?.total ?? 0,
          isOwner: Boolean(me && item.owner?.id === me),
        });
      }
      if (!page.next) break;
    }
    return { playlists: out, needsReconnect: false };
  });

/**
 * Reads the selected playlists straight from Spotify, joins each track to the
 * enrichment table by ISRC, and returns an audio profile per playlist. Tracks
 * we have never seen are upserted so the background lanes can measure them.
 */
export const analyzePlaylists = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ playlistIds: z.array(z.string().min(1).max(64)).min(1).max(3) }))
  .handler(async ({ data, context }): Promise<PlaylistAnalysis[]> => {
    const { getValidAccessToken, spotifyRequest } = await import("@/lib/spotify.server");
    const token = await getValidAccessToken(context.userId);
    if (!token) throw new Error("Connect your Spotify account first.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const results: PlaylistAnalysis[] = [];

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

        for (let offset = 0; offset < 2000; offset += 100) {
          const page = (await spotifyRequest(
            `/playlists/${playlistId}/tracks?limit=100&offset=${offset}&fields=next,items(track(id,name,duration_ms,external_ids(isrc),artists(id,name),album(name,images)))`,
            token,
          )) as {
            next?: string | null;
            items?: Array<{
              track?: {
                id?: string | null;
                name?: string;
                duration_ms?: number;
                external_ids?: { isrc?: string };
                artists?: Array<{ id?: string; name?: string }>;
                album?: { name?: string; images?: Array<{ url?: string }> };
              } | null;
            }>;
          };
          for (const item of page.items ?? []) {
            const track = item?.track;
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
        if (message.includes("(403)") || message.includes("(404)")) {
          results.push(
            unavailablePlaylist(
              playlistId,
              "Spotify won't share this playlist's tracks (algorithmic or editorial playlists like Discover Weekly and Release Radar are blocked for apps). Pick a playlist you or another user created.",
            ),
          );
          continue;
        }
        throw error;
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
        .map((row) => ({ row, tempo: row.isrc ? enrichment.get(row.isrc)?.tempo ?? null : null }))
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
        tempo: stats(pick("tempo")),
        energy: stats(pick("energy")),
        danceability: stats(pick("danceability")),
        loudness: stats(pick("loudness")),
        brightness: stats(pick("spectral_centroid")),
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

    return results;
  });
