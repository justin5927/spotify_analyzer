DROP FUNCTION IF EXISTS public.match_focused_tracks(uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer);
DROP FUNCTION IF EXISTS public.library_feature_bounds(uuid);
DROP FUNCTION IF EXISTS public.search_library_tracks(uuid,text,integer);

CREATE OR REPLACE FUNCTION public.match_focused_tracks(
  p_tempo_min numeric,
  p_tempo_max numeric,
  p_energy_min numeric,
  p_energy_max numeric,
  p_dance_min numeric,
  p_dance_max numeric,
  p_key text DEFAULT NULL::text,
  p_seed_track_id text DEFAULT NULL::text,
  p_limit integer DEFAULT 200
)
RETURNS TABLE(track_id text, uri text, name text, artist_name text, album_image text,
              tempo numeric, energy numeric, danceability numeric, song_key text,
              plays bigint, total bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
  WITH seed AS (
    SELECT e.tempo, e.energy, e.danceability
    FROM public.tracks t
    JOIN public.track_enrichment e ON e.isrc = t.isrc
    WHERE p_seed_track_id IS NOT NULL AND t.track_id = p_seed_track_id
    LIMIT 1
  ),
  mine AS (
    SELECT p.track_id, count(*)::bigint AS plays
    FROM public.plays p
    WHERE p.user_id = auth.uid()
    GROUP BY p.track_id
  ),
  matched AS (
    SELECT DISTINCT ON (coalesce(t.spotify_uri, 'spotify:track:' || t.track_id))
      t.track_id,
      coalesce(t.spotify_uri, 'spotify:track:' || t.track_id) AS uri,
      t.name,
      t.artist_name,
      t.album_image_url AS album_image,
      e.tempo,
      e.energy,
      e.danceability,
      e.song_key,
      m.plays
    FROM mine m
    JOIN public.tracks t ON t.track_id = m.track_id
    JOIN public.track_enrichment e ON e.isrc = t.isrc
    WHERE t.isrc IS NOT NULL
      AND (
        (e.tempo IS NOT NULL AND e.tempo >= p_tempo_min AND e.tempo <= p_tempo_max)
        OR (e.tempo IS NULL AND p_tempo_min <= 0 AND p_tempo_max >= 300)
      )
      AND (
        (e.energy IS NOT NULL AND e.energy >= p_energy_min AND e.energy <= p_energy_max)
        OR (e.energy IS NULL AND p_energy_min <= 0 AND p_energy_max >= 1)
      )
      AND (
        (e.danceability IS NOT NULL AND e.danceability >= p_dance_min AND e.danceability <= p_dance_max)
        OR (e.danceability IS NULL AND p_dance_min <= 0 AND p_dance_max >= 1)
      )
      AND (
        public.normalize_song_key(p_key) IS NULL
        OR public.normalize_song_key(e.song_key) = public.normalize_song_key(p_key)
      )
    ORDER BY coalesce(t.spotify_uri, 'spotify:track:' || t.track_id), e.tempo DESC NULLS LAST
  )
  SELECT m.track_id, m.uri, m.name, m.artist_name, m.album_image,
         m.tempo, m.energy, m.danceability, m.song_key, m.plays,
         count(*) OVER () AS total
  FROM matched m
  LEFT JOIN seed s ON true
  ORDER BY
    CASE WHEN s.tempo IS NULL AND s.energy IS NULL AND s.danceability IS NULL THEN NULL
         ELSE (
           abs(coalesce(m.tempo, 0) - coalesce(s.tempo, 0)) / 40.0
           + abs(coalesce(m.energy, 0) - coalesce(s.energy, 0))
           + abs(coalesce(m.danceability, 0) - coalesce(s.danceability, 0))
         )
    END ASC NULLS LAST,
    m.plays DESC,
    m.tempo DESC NULLS LAST
  LIMIT greatest(p_limit, 1)
$function$;

CREATE OR REPLACE FUNCTION public.library_feature_bounds()
RETURNS TABLE(max_tempo numeric, max_energy numeric, max_danceability numeric, measured bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
  WITH mine AS (
    SELECT DISTINCT p.track_id FROM public.plays p WHERE p.user_id = auth.uid()
  ),
  feats AS (
    SELECT e.tempo, e.energy, e.danceability
    FROM mine m
    JOIN public.tracks t ON t.track_id = m.track_id
    JOIN public.track_enrichment e ON e.isrc = t.isrc
    WHERE t.isrc IS NOT NULL
  )
  SELECT
    coalesce(max(tempo), 220)::numeric,
    coalesce(max(energy), 1)::numeric,
    coalesce(max(danceability), 1)::numeric,
    count(*) FILTER (WHERE tempo IS NOT NULL OR energy IS NOT NULL OR danceability IS NOT NULL)::bigint
  FROM feats
$function$;

CREATE OR REPLACE FUNCTION public.search_library_tracks(p_query text, p_limit integer DEFAULT 12)
RETURNS TABLE(track_id text, uri text, name text, artist_name text, album_image text,
              tempo numeric, energy numeric, danceability numeric, song_key text, plays bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
  WITH mine AS (
    SELECT p.track_id, count(*)::bigint AS plays
    FROM public.plays p
    WHERE p.user_id = auth.uid()
    GROUP BY p.track_id
  )
  SELECT DISTINCT ON (t.track_id)
    t.track_id,
    coalesce(t.spotify_uri, 'spotify:track:' || t.track_id) AS uri,
    t.name,
    t.artist_name,
    t.album_image_url AS album_image,
    e.tempo, e.energy, e.danceability, e.song_key,
    m.plays
  FROM mine m
  JOIN public.tracks t ON t.track_id = m.track_id
  LEFT JOIN public.track_enrichment e ON e.isrc = t.isrc
  WHERE coalesce(p_query, '') <> ''
    AND (t.name ILIKE '%' || p_query || '%' OR t.artist_name ILIKE '%' || p_query || '%')
  ORDER BY t.track_id, m.plays DESC
  LIMIT greatest(p_limit, 1)
$function$;

REVOKE EXECUTE ON FUNCTION public.match_focused_tracks(numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.library_feature_bounds() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.search_library_tracks(text,integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.match_focused_tracks(numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_feature_bounds() TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_library_tracks(text,integer) TO authenticated;