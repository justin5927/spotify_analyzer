CREATE OR REPLACE FUNCTION public.stats_artist_detail(p_name text, p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
WITH key AS (SELECT lower(btrim(p_name)) AS k),
scoped AS MATERIALIZED (
  SELECT p.track_id, p.played_at, p.ms_played, p.track_name, p.artist_name
  FROM plays p, key
  WHERE p.user_id = auth.uid()
    AND lower(btrim(p.artist_name)) = key.k
    AND (p_from IS NULL OR p.played_at >= p_from)
    AND (p_to IS NULL OR p.played_at <= p_to)
),
per_track AS MATERIALIZED (
  SELECT s.track_id,
         count(*)::bigint AS plays,
         COALESCE(sum(s.ms_played),0)::bigint AS ms_played,
         max(s.track_name) AS play_track_name,
         max(s.artist_name) AS play_artist_name
  FROM scoped s GROUP BY s.track_id
),
meta AS MATERIALIZED (
  SELECT pt.*, t.name, t.artist_id, t.artist_name, t.album_image_url, t.album_name,
         e.tempo, e.energy, e.danceability, e.song_key, e.apple_genre_names,
         a.image_url AS artist_image, a.genres AS artist_genres,
         ai.image_url AS apple_artist_image
  FROM per_track pt
  LEFT JOIN tracks t ON t.track_id = pt.track_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  LEFT JOIN artist_images ai ON ai.name_key = lower(btrim(COALESCE(t.artist_name, pt.play_artist_name)))
)
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM scoped) THEN NULL ELSE jsonb_build_object(
  'name', (SELECT COALESCE(max(m.artist_name), max(m.play_artist_name)) FROM meta m),
  'image', (SELECT COALESCE(
       max(m.artist_image), max(m.apple_artist_image),
       (array_agg(m.album_image_url ORDER BY m.plays DESC) FILTER (WHERE m.album_image_url IS NOT NULL))[1]
     ) FROM meta m),
  'overview', (SELECT jsonb_build_object(
       'total_plays', COALESCE(sum(m.plays),0),
       'total_ms', COALESCE(sum(m.ms_played),0),
       'unique_tracks', count(*),
       'first_play', (SELECT min(played_at) FROM scoped),
       'last_play', (SELECT max(played_at) FROM scoped)
     ) FROM meta m),
  'audio', (SELECT jsonb_build_object(
       'avg_tempo', avg(m.tempo) FILTER (WHERE m.tempo IS NOT NULL),
       'avg_energy', avg(m.energy) FILTER (WHERE m.energy IS NOT NULL),
       'avg_danceability', avg(m.danceability) FILTER (WHERE m.danceability IS NOT NULL),
       'top_key', (SELECT m2.song_key FROM meta m2 WHERE m2.song_key IS NOT NULL
                   GROUP BY m2.song_key ORDER BY sum(m2.plays) DESC LIMIT 1),
       'measured_tracks', count(*) FILTER (WHERE m.tempo IS NOT NULL OR m.energy IS NOT NULL)
     ) FROM meta m),
  'genres', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT g AS genre, sum(src.plays)::bigint AS plays
      FROM (
        SELECT m.plays,
               CASE WHEN m.artist_genres IS NOT NULL AND array_length(m.artist_genres,1) > 0
                    THEN m.artist_genres ELSE COALESCE(m.apple_genre_names, '{}') END AS genres
        FROM meta m
      ) src, unnest(src.genres) AS g
      WHERE g IS NOT NULL AND g <> '' AND lower(g) <> 'music'
      GROUP BY g ORDER BY sum(src.plays) DESC LIMIT 10
    ) x
  ), '[]'::jsonb),
  'top_tracks', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT m.track_id, COALESCE(m.name, m.play_track_name) AS name,
             m.album_name, m.album_image_url, m.plays, m.ms_played,
             m.tempo, m.energy, m.song_key
      FROM meta m
      ORDER BY m.plays DESC, m.ms_played DESC NULLS LAST
      LIMIT 50
    ) x
  ), '[]'::jsonb),
  'timeline', COALESCE((
    SELECT jsonb_agg(x ORDER BY x.bucket) FROM (
      SELECT date_trunc('month', s.played_at) AS bucket,
             count(*)::bigint AS plays,
             COALESCE(sum(s.ms_played),0)::bigint AS ms_played
      FROM scoped s GROUP BY 1
    ) x
  ), '[]'::jsonb)
) END
$function$;

GRANT EXECUTE ON FUNCTION public.stats_artist_detail(text, timestamptz, timestamptz) TO authenticated;