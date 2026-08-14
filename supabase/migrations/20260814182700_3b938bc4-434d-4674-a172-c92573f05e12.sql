CREATE OR REPLACE FUNCTION public.stats_explore_bundle(p_from timestamp with time zone, p_to timestamp with time zone, p_metric text DEFAULT 'tempo'::text, p_bucket text DEFAULT 'month'::text, p_tz text DEFAULT 'UTC'::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH pt AS MATERIALIZED (
    SELECT p.track_id,
           count(*)::bigint AS plays,
           max(p.track_name) AS fb_name,
           max(p.artist_name) AS fb_artist
    FROM plays p
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from)
      AND (p_to IS NULL OR p.played_at <= p_to)
    GROUP BY p.track_id
  ),
  tr AS MATERIALIZED (
    SELECT pt.track_id,
           pt.plays,
           COALESCE(t.name, pt.fb_name) AS name,
           COALESCE(t.artist_name, pt.fb_artist) AS artist_name,
           COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],'')) AS genre,
           e.tempo, e.energy, e.danceability, e.song_key,
           CASE p_metric
             WHEN 'tempo' THEN e.tempo
             WHEN 'energy' THEN e.energy
             WHEN 'danceability' THEN e.danceability
             WHEN 'loudness' THEN e.loudness
             WHEN 'brightness' THEN e.spectral_centroid
           END AS value
    FROM pt
    LEFT JOIN tracks t ON t.track_id = pt.track_id
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  ),
  measured AS MATERIALIZED (
    SELECT track_id, tempo, energy, danceability
    FROM tr
    WHERE tempo IS NOT NULL OR energy IS NOT NULL
  ),
  mplays AS MATERIALIZED (
    SELECT p.played_at, m.tempo, m.energy, m.danceability
    FROM plays p
    JOIN measured m ON m.track_id = p.track_id
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from)
      AND (p_to IS NULL OR p.played_at <= p_to)
  ),
  by_genre AS (
    SELECT genre,
           sum(plays)::bigint AS plays,
           count(*)::bigint AS tracks,
           round(percentile_cont(0.25) WITHIN GROUP (ORDER BY value)::numeric, 2) AS p25,
           round(percentile_cont(0.5) WITHIN GROUP (ORDER BY value)::numeric, 2) AS median,
           round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric, 2) AS p75,
           round((sum(value * plays) / NULLIF(sum(plays), 0))::numeric, 2) AS avg_value
    FROM tr
    WHERE genre IS NOT NULL AND lower(genre) <> 'music' AND value IS NOT NULL
    GROUP BY genre
    ORDER BY sum(plays) DESC
    LIMIT 12
  ),
  tempo_genres AS (
    SELECT genre FROM tr
    WHERE tempo IS NOT NULL AND genre IS NOT NULL AND lower(genre) <> 'music'
    GROUP BY genre ORDER BY sum(plays) DESC LIMIT 10
  ),
  matrix AS (
    SELECT s.genre, (floor(s.tempo / 10) * 10)::int AS bucket, sum(s.plays)::bigint AS plays
    FROM tr s JOIN tempo_genres g ON g.genre = s.genre
    WHERE s.tempo IS NOT NULL
    GROUP BY 1, 2 ORDER BY 1, 2
  ),
  scatter AS (
    SELECT track_id, name, artist_name, genre, tempo, energy, danceability, plays
    FROM tr
    WHERE tempo IS NOT NULL AND energy IS NOT NULL
    ORDER BY plays DESC
    LIMIT 400
  ),
  timeline AS (
    SELECT date_trunc(p_bucket, played_at) AS bucket,
           round(avg(tempo)::numeric, 1) AS avg_tempo,
           round(avg(energy)::numeric, 3) AS avg_energy,
           round(avg(danceability)::numeric, 3) AS avg_danceability,
           count(*)::bigint AS plays
    FROM mplays
    GROUP BY 1 ORDER BY 1
  ),
  by_dow AS (
    SELECT EXTRACT(DOW FROM (played_at AT TIME ZONE p_tz))::int AS dow,
           round(avg(tempo)::numeric, 1) AS avg_tempo,
           round(avg(energy)::numeric, 3) AS avg_energy,
           count(*)::bigint AS plays
    FROM mplays
    GROUP BY 1 ORDER BY 1
  ),
  keys AS (
    SELECT song_key, sum(plays)::bigint AS plays, count(*)::bigint AS tracks
    FROM tr
    WHERE song_key IS NOT NULL AND song_key <> ''
    GROUP BY 1 ORDER BY sum(plays) DESC
  ),
  coverage AS (
    SELECT count(*)::bigint AS total_tracks,
           count(*) FILTER (WHERE tempo IS NOT NULL)::bigint AS with_tempo,
           count(*) FILTER (WHERE energy IS NOT NULL)::bigint AS with_energy,
           count(*) FILTER (WHERE song_key IS NOT NULL)::bigint AS with_key,
           sum(plays)::bigint AS total_plays,
           COALESCE(sum(plays) FILTER (WHERE tempo IS NOT NULL), 0)::bigint AS plays_with_tempo,
           COALESCE(sum(plays) FILTER (WHERE energy IS NOT NULL), 0)::bigint AS plays_with_energy
    FROM tr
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
$function$;