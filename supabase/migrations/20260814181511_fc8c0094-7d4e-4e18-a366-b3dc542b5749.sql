CREATE OR REPLACE FUNCTION public.stats_explore_bundle(
  p_from timestamptz,
  p_to timestamptz,
  p_metric text DEFAULT 'tempo',
  p_bucket text DEFAULT 'month',
  p_tz text DEFAULT 'UTC'
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  WITH scoped AS MATERIALIZED (
    SELECT p.track_id,
           p.played_at,
           COALESCE(t.name, p.track_name) AS name,
           COALESCE(t.artist_name, p.artist_name) AS artist_name,
           COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],'')) AS genre,
           e.tempo, e.energy, e.danceability, e.loudness, e.spectral_centroid, e.song_key,
           CASE p_metric
             WHEN 'tempo' THEN e.tempo
             WHEN 'energy' THEN e.energy
             WHEN 'danceability' THEN e.danceability
             WHEN 'loudness' THEN e.loudness
             WHEN 'brightness' THEN e.spectral_centroid
           END AS value
    FROM plays p
    LEFT JOIN tracks t ON t.track_id = p.track_id
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from)
      AND (p_to IS NULL OR p.played_at <= p_to)
  ),
  by_genre AS (
    SELECT genre,
           count(*)::bigint AS plays,
           count(DISTINCT track_id)::bigint AS tracks,
           round(percentile_cont(0.25) WITHIN GROUP (ORDER BY value)::numeric, 2) AS p25,
           round(percentile_cont(0.5) WITHIN GROUP (ORDER BY value)::numeric, 2) AS median,
           round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric, 2) AS p75,
           round(avg(value)::numeric, 2) AS avg_value
    FROM scoped
    WHERE genre IS NOT NULL AND lower(genre) <> 'music' AND value IS NOT NULL
    GROUP BY genre
    ORDER BY count(*) DESC
    LIMIT 12
  ),
  tempo_genres AS (
    SELECT genre FROM scoped
    WHERE tempo IS NOT NULL AND genre IS NOT NULL AND lower(genre) <> 'music'
    GROUP BY genre ORDER BY count(*) DESC LIMIT 10
  ),
  matrix AS (
    SELECT s.genre, (floor(s.tempo / 10) * 10)::int AS bucket, count(*)::bigint AS plays
    FROM scoped s JOIN tempo_genres g ON g.genre = s.genre
    WHERE s.tempo IS NOT NULL
    GROUP BY 1, 2 ORDER BY 1, 2
  ),
  scatter AS (
    SELECT track_id,
           max(name) AS name,
           max(artist_name) AS artist_name,
           max(genre) AS genre,
           tempo, energy, danceability,
           count(*)::bigint AS plays
    FROM scoped
    WHERE tempo IS NOT NULL AND energy IS NOT NULL
    GROUP BY track_id, tempo, energy, danceability
    ORDER BY count(*) DESC
    LIMIT 400
  ),
  timeline AS (
    SELECT date_trunc(p_bucket, played_at) AS bucket,
           round(avg(tempo)::numeric, 1) AS avg_tempo,
           round(avg(energy)::numeric, 3) AS avg_energy,
           round(avg(danceability)::numeric, 3) AS avg_danceability,
           count(*)::bigint AS plays
    FROM scoped
    WHERE tempo IS NOT NULL OR energy IS NOT NULL
    GROUP BY 1 ORDER BY 1
  ),
  by_dow AS (
    SELECT EXTRACT(DOW FROM (played_at AT TIME ZONE p_tz))::int AS dow,
           round(avg(tempo)::numeric, 1) AS avg_tempo,
           round(avg(energy)::numeric, 3) AS avg_energy,
           count(*)::bigint AS plays
    FROM scoped
    WHERE tempo IS NOT NULL OR energy IS NOT NULL
    GROUP BY 1 ORDER BY 1
  ),
  keys AS (
    SELECT song_key, count(*)::bigint AS plays, count(DISTINCT track_id)::bigint AS tracks
    FROM scoped
    WHERE song_key IS NOT NULL AND song_key <> ''
    GROUP BY 1 ORDER BY count(*) DESC
  ),
  coverage AS (
    SELECT count(DISTINCT track_id)::bigint AS total_tracks,
           count(DISTINCT track_id) FILTER (WHERE tempo IS NOT NULL)::bigint AS with_tempo,
           count(DISTINCT track_id) FILTER (WHERE energy IS NOT NULL)::bigint AS with_energy,
           count(DISTINCT track_id) FILTER (WHERE song_key IS NOT NULL)::bigint AS with_key,
           count(*)::bigint AS total_plays,
           count(*) FILTER (WHERE tempo IS NOT NULL)::bigint AS plays_with_tempo,
           count(*) FILTER (WHERE energy IS NOT NULL)::bigint AS plays_with_energy
    FROM scoped
  )
  SELECT jsonb_build_object(
    'by_genre', COALESCE((SELECT jsonb_agg(to_jsonb(by_genre)) FROM by_genre), '[]'::jsonb),
    'matrix', COALESCE((SELECT jsonb_agg(to_jsonb(matrix)) FROM matrix), '[]'::jsonb),
    'scatter', COALESCE((SELECT jsonb_agg(to_jsonb(scatter)) FROM scatter), '[]'::jsonb),
    'timeline', COALESCE((SELECT jsonb_agg(to_jsonb(timeline)) FROM timeline), '[]'::jsonb),
    'by_dow', COALESCE((SELECT jsonb_agg(to_jsonb(by_dow)) FROM by_dow), '[]'::jsonb),
    'keys', COALESCE((SELECT jsonb_agg(to_jsonb(keys)) FROM keys), '[]'::jsonb),
    'coverage', COALESCE((SELECT to_jsonb(coverage) FROM coverage), '{}'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.stats_explore_bundle(timestamptz, timestamptz, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stats_explore_bundle(timestamptz, timestamptz, text, text, text) TO authenticated;