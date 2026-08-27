DROP FUNCTION IF EXISTS public.match_focused_tracks(numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer);

CREATE FUNCTION public.match_focused_tracks(p_tempo_min numeric, p_tempo_max numeric, p_energy_min numeric, p_energy_max numeric, p_dance_min numeric, p_dance_max numeric, p_loudness_min numeric DEFAULT NULL::numeric, p_loudness_max numeric DEFAULT NULL::numeric, p_brightness_min numeric DEFAULT NULL::numeric, p_brightness_max numeric DEFAULT NULL::numeric, p_key text DEFAULT NULL::text, p_seed_track_id text DEFAULT NULL::text, p_limit integer DEFAULT 200)
 RETURNS TABLE(track_id text, uri text, name text, artist_name text, album_image text, tempo numeric, energy numeric, danceability numeric, loudness numeric, brightness numeric, song_key text, plays bigint, total bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH seed AS (
    SELECT e.tempo, e.energy, e.danceability, e.loudness, e.spectral_centroid AS brightness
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
      e.loudness,
      e.spectral_centroid AS brightness,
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
        p_loudness_min IS NULL OR (e.loudness IS NOT NULL AND e.loudness >= p_loudness_min)
      )
      AND (
        p_loudness_max IS NULL OR (e.loudness IS NOT NULL AND e.loudness <= p_loudness_max)
      )
      AND (
        p_brightness_min IS NULL OR (e.spectral_centroid IS NOT NULL AND e.spectral_centroid >= p_brightness_min)
      )
      AND (
        p_brightness_max IS NULL OR (e.spectral_centroid IS NOT NULL AND e.spectral_centroid <= p_brightness_max)
      )
      AND (
        public.normalize_song_key(p_key) IS NULL
        OR public.normalize_song_key(e.song_key) = public.normalize_song_key(p_key)
      )
    ORDER BY coalesce(t.spotify_uri, 'spotify:track:' || t.track_id), e.tempo DESC NULLS LAST
  )
  SELECT m.track_id, m.uri, m.name, m.artist_name, m.album_image,
         m.tempo, m.energy, m.danceability, m.loudness, m.brightness, m.song_key, m.plays,
         count(*) OVER () AS total
  FROM matched m
  LEFT JOIN seed s ON true
  ORDER BY
    CASE WHEN s.tempo IS NULL AND s.energy IS NULL AND s.danceability IS NULL THEN NULL
         ELSE (
           abs(coalesce(m.tempo, 0) - coalesce(s.tempo, 0)) / 40.0
           + abs(coalesce(m.energy, 0) - coalesce(s.energy, 0))
           + abs(coalesce(m.danceability, 0) - coalesce(s.danceability, 0))
           + abs(coalesce(m.loudness, 0) - coalesce(s.loudness, 0)) / 30.0
           + abs(coalesce(m.brightness, 0) - coalesce(s.brightness, 0)) / 4000.0
         )
    END ASC NULLS LAST,
    m.plays DESC,
    m.tempo DESC NULLS LAST
  LIMIT greatest(p_limit, 1)
$function$;

GRANT EXECUTE ON FUNCTION public.match_focused_tracks(numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.match_focused_tracks(numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text,text,integer) TO service_role;

NOTIFY pgrst, 'reload schema';