CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_tracks_name_trgm ON public.tracks USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tracks_artist_name_trgm ON public.tracks USING gin (artist_name gin_trgm_ops);

DROP FUNCTION IF EXISTS public.search_library_tracks(text, integer);

CREATE OR REPLACE FUNCTION public.search_library_tracks(p_query text, p_limit integer DEFAULT 12)
RETURNS TABLE(track_id text, uri text, name text, artist_name text, album_image text, tempo numeric, energy numeric, danceability numeric, loudness numeric, brightness numeric, song_key text, plays bigint)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH hits AS (
    SELECT t.track_id, t.spotify_uri, t.name, t.artist_name, t.album_image_url, t.isrc
    FROM public.tracks t
    WHERE coalesce(p_query, '') <> ''
      AND (t.name ILIKE '%' || p_query || '%' OR t.artist_name ILIKE '%' || p_query || '%')
      AND EXISTS (
        SELECT 1 FROM public.plays p
        WHERE p.user_id = auth.uid() AND p.track_id = t.track_id
      )
    LIMIT greatest(p_limit, 1) * 4
  )
  SELECT
    h.track_id,
    coalesce(h.spotify_uri, 'spotify:track:' || h.track_id) AS uri,
    h.name,
    h.artist_name,
    h.album_image_url AS album_image,
    e.tempo, e.energy, e.danceability, e.loudness, e.spectral_centroid AS brightness, e.song_key,
    (SELECT count(*)::bigint FROM public.plays p WHERE p.user_id = auth.uid() AND p.track_id = h.track_id) AS plays
  FROM hits h
  LEFT JOIN public.track_enrichment e ON e.isrc = h.isrc
  ORDER BY plays DESC
  LIMIT greatest(p_limit, 1)
$function$;

GRANT EXECUTE ON FUNCTION public.search_library_tracks(text, integer) TO authenticated;