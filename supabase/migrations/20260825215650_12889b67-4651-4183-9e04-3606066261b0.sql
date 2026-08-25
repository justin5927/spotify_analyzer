CREATE OR REPLACE FUNCTION public.normalize_song_key(p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE upper(regexp_replace(split_part(replace(replace(coalesce(p_key,''),'♯','#'),'♭','b'), ' ', 1), '[^A-Ga-g#bB]', '', 'g'))
    WHEN 'CB' THEN 'B'
    WHEN 'DB' THEN 'C#'
    WHEN 'EB' THEN 'D#'
    WHEN 'GB' THEN 'F#'
    WHEN 'AB' THEN 'G#'
    WHEN 'BB' THEN 'A#'
    ELSE nullif(upper(regexp_replace(split_part(replace(replace(coalesce(p_key,''),'♯','#'),'♭','b'), ' ', 1), '[^A-Ga-g#bB]', '', 'g')), '')
  END
$$;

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
  ), counted AS (
    SELECT count(*) AS total FROM matched
  )
  SELECT m.track_id, m.uri, m.name, m.artist_name, m.album_image,
         m.tempo, m.energy, m.danceability, m.song_key, c.total
  FROM matched m CROSS JOIN counted c
  ORDER BY m.tempo DESC NULLS LAST
  LIMIT greatest(p_limit, 1)
$$;

GRANT EXECUTE ON FUNCTION public.match_focused_tracks(numeric, numeric, numeric, numeric, numeric, numeric, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.normalize_song_key(text) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS idx_track_enrichment_features ON public.track_enrichment (tempo, energy, danceability);