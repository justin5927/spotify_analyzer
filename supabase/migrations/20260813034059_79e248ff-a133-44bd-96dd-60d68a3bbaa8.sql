-- Feature/genre analytics reports

CREATE OR REPLACE FUNCTION public.stats_feature_by_genre(
  p_from timestamptz, p_to timestamptz, p_metric text DEFAULT 'tempo', p_limit int DEFAULT 12
) RETURNS TABLE(genre text, plays bigint, tracks bigint, p25 numeric, median numeric, p75 numeric, avg_value numeric)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH scoped AS (
    SELECT p.track_id,
           COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],'')) AS genre,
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
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT genre, count(*)::bigint, count(DISTINCT track_id)::bigint,
         round(percentile_cont(0.25) WITHIN GROUP (ORDER BY value)::numeric, 2),
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY value)::numeric, 2),
         round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric, 2),
         round(avg(value)::numeric, 2)
  FROM scoped
  WHERE genre IS NOT NULL AND lower(genre) <> 'music' AND value IS NOT NULL
  GROUP BY genre
  ORDER BY count(*) DESC
  LIMIT p_limit;
$$;

CREATE OR REPLACE FUNCTION public.stats_genre_tempo_matrix(
  p_from timestamptz, p_to timestamptz, p_limit int DEFAULT 10
) RETURNS TABLE(genre text, bucket int, plays bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH scoped AS (
    SELECT COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],'')) AS genre,
           (floor(e.tempo / 10) * 10)::int AS bucket
    FROM plays p
    LEFT JOIN tracks t ON t.track_id = p.track_id
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
    WHERE p.user_id = auth.uid() AND e.tempo IS NOT NULL
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  ), top AS (
    SELECT s.genre FROM scoped s
    WHERE s.genre IS NOT NULL AND lower(s.genre) <> 'music'
    GROUP BY s.genre ORDER BY count(*) DESC LIMIT p_limit
  )
  SELECT s.genre, s.bucket, count(*)::bigint
  FROM scoped s JOIN top ON top.genre = s.genre
  GROUP BY 1,2 ORDER BY 1,2;
$$;

CREATE OR REPLACE FUNCTION public.stats_feature_scatter(
  p_from timestamptz, p_to timestamptz, p_limit int DEFAULT 400
) RETURNS TABLE(track_id text, name text, artist_name text, genre text, tempo numeric, energy numeric, danceability numeric, plays bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)),
         COALESCE(t.artist_name, max(p.artist_name)),
         COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],'')),
         e.tempo, e.energy, e.danceability, count(*)::bigint
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid() AND e.tempo IS NOT NULL AND e.energy IS NOT NULL
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY p.track_id, t.name, t.artist_name, a.genres, e.apple_genre_names, e.tempo, e.energy, e.danceability
  ORDER BY count(*) DESC
  LIMIT p_limit;
$$;

CREATE OR REPLACE FUNCTION public.stats_feature_timeline(
  p_from timestamptz, p_to timestamptz, p_bucket text DEFAULT 'month'
) RETURNS TABLE(bucket timestamptz, avg_tempo numeric, avg_energy numeric, avg_danceability numeric, plays bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT date_trunc(p_bucket, p.played_at),
         round(avg(e.tempo)::numeric, 1),
         round(avg(e.energy)::numeric, 3),
         round(avg(e.danceability)::numeric, 3),
         count(*)::bigint
  FROM plays p
  JOIN tracks t ON t.track_id = p.track_id
  JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid()
    AND (e.tempo IS NOT NULL OR e.energy IS NOT NULL)
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION public.stats_feature_by_dow(
  p_from timestamptz, p_to timestamptz, p_tz text DEFAULT 'UTC'
) RETURNS TABLE(dow int, avg_tempo numeric, avg_energy numeric, plays bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT EXTRACT(DOW FROM (p.played_at AT TIME ZONE p_tz))::int,
         round(avg(e.tempo)::numeric, 1),
         round(avg(e.energy)::numeric, 3),
         count(*)::bigint
  FROM plays p
  JOIN tracks t ON t.track_id = p.track_id
  JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid() AND (e.tempo IS NOT NULL OR e.energy IS NOT NULL)
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION public.stats_key_distribution(
  p_from timestamptz, p_to timestamptz
) RETURNS TABLE(song_key text, plays bigint, tracks bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT e.song_key, count(*)::bigint, count(DISTINCT p.track_id)::bigint
  FROM plays p
  JOIN tracks t ON t.track_id = p.track_id
  JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid() AND e.song_key IS NOT NULL AND e.song_key <> ''
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY count(*) DESC;
$$;

CREATE OR REPLACE FUNCTION public.stats_feature_breakdown(
  p_from timestamptz, p_to timestamptz, p_metric text DEFAULT 'tempo',
  p_group text DEFAULT 'genre', p_tz text DEFAULT 'UTC', p_limit int DEFAULT 20
) RETURNS TABLE(label text, plays bigint, tracks bigint, avg_value numeric, median_value numeric, measured bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH scoped AS (
    SELECT p.track_id, p.ms_played,
           CASE p_group
             WHEN 'genre' THEN COALESCE(NULLIF(a.genres[1],''), NULLIF(e.apple_genre_names[1],''))
             WHEN 'artist' THEN COALESCE(t.artist_name, p.artist_name)
             WHEN 'decade' THEN (EXTRACT(YEAR FROM (p.played_at AT TIME ZONE p_tz))::int / 10 * 10)::text || 's'
             WHEN 'year' THEN EXTRACT(YEAR FROM (p.played_at AT TIME ZONE p_tz))::int::text
             WHEN 'hour' THEN lpad(EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int::text, 2, '0') || ':00'
             WHEN 'dow' THEN to_char(p.played_at AT TIME ZONE p_tz, 'Dy')
           END AS label,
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
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT label, count(*)::bigint, count(DISTINCT track_id)::bigint,
         round(avg(value)::numeric, 2),
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY value)::numeric, 2),
         count(value)::bigint
  FROM scoped
  WHERE label IS NOT NULL AND label <> '' AND lower(label) <> 'music'
  GROUP BY label
  ORDER BY count(*) DESC
  LIMIT p_limit;
$$;

CREATE OR REPLACE FUNCTION public.stats_feature_coverage(
  p_from timestamptz, p_to timestamptz
) RETURNS TABLE(total_tracks bigint, with_tempo bigint, with_energy bigint, with_key bigint, total_plays bigint, plays_with_tempo bigint, plays_with_energy bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH scoped AS (
    SELECT p.track_id, e.tempo, e.energy, e.song_key
    FROM plays p
    LEFT JOIN tracks t ON t.track_id = p.track_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT count(DISTINCT track_id)::bigint,
         count(DISTINCT track_id) FILTER (WHERE tempo IS NOT NULL)::bigint,
         count(DISTINCT track_id) FILTER (WHERE energy IS NOT NULL)::bigint,
         count(DISTINCT track_id) FILTER (WHERE song_key IS NOT NULL)::bigint,
         count(*)::bigint,
         count(*) FILTER (WHERE tempo IS NOT NULL)::bigint,
         count(*) FILTER (WHERE energy IS NOT NULL)::bigint
  FROM scoped;
$$;

REVOKE ALL ON FUNCTION public.stats_feature_by_genre(timestamptz, timestamptz, text, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_genre_tempo_matrix(timestamptz, timestamptz, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_feature_scatter(timestamptz, timestamptz, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_feature_timeline(timestamptz, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_feature_by_dow(timestamptz, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_key_distribution(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_feature_breakdown(timestamptz, timestamptz, text, text, text, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_feature_coverage(timestamptz, timestamptz) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.stats_feature_by_genre(timestamptz, timestamptz, text, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_genre_tempo_matrix(timestamptz, timestamptz, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_feature_scatter(timestamptz, timestamptz, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_feature_timeline(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_feature_by_dow(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_key_distribution(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_feature_breakdown(timestamptz, timestamptz, text, text, text, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_feature_coverage(timestamptz, timestamptz) TO authenticated;