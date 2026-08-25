CREATE OR REPLACE FUNCTION public.match_focused_tracks(
  p_tempo_min numeric,
  p_tempo_max numeric,
  p_energy_min numeric,
  p_energy_max numeric,
  p_dance_min numeric,
  p_dance_max numeric,
  p_key text DEFAULT NULL,
  p_limit integer DEFAULT 200
)
RETURNS TABLE(
  track_id text,
  uri text,
  name text,
  artist_name text,
  album_image text,
  tempo numeric,
  energy numeric,
  danceability numeric,
  song_key text,
  total bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH matched AS (
    SELECT DISTINCT ON (coalesce(t.spotify_uri, 'spotify:track:' || t.track_id))
      t.track_id,
      coalesce(t.spotify_uri, 'spotify:track:' || t.track_id) AS uri,
      t.name,
      t.artist_name,
      t.album_image_url AS album_image,
      e.tempo,
      e.energy,
      e.danceability,
      e.song_key
    FROM public.tracks t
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
         m.tempo, m.energy, m.danceability, m.song_key,
         count(*) OVER () AS total
  FROM matched m
  ORDER BY m.tempo DESC NULLS LAST
  LIMIT greatest(p_limit, 1)
$$;