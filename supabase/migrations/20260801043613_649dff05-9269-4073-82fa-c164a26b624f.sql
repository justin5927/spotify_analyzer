-- Overview
CREATE OR REPLACE FUNCTION public.stats_overview(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (total_plays BIGINT, total_ms BIGINT, unique_tracks BIGINT, unique_artists BIGINT, first_play TIMESTAMPTZ, last_play TIMESTAMPTZ)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT count(*)::bigint,
         COALESCE(sum(p.ms_played),0)::bigint,
         count(DISTINCT p.track_id)::bigint,
         count(DISTINCT COALESCE(t.artist_id, p.artist_name))::bigint,
         min(p.played_at), max(p.played_at)
  FROM plays p LEFT JOIN tracks t ON t.track_id = p.track_id
  WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to);
$$;

-- Coverage
CREATE OR REPLACE FUNCTION public.stats_coverage()
RETURNS TABLE (earliest TIMESTAMPTZ, latest TIMESTAMPTZ, total_plays BIGINT, live_plays BIGINT, import_plays BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT min(played_at), max(played_at), count(*)::bigint,
         count(*) FILTER (WHERE 'spotify_live' = ANY(sources))::bigint,
         count(*) FILTER (WHERE 'spotify_import' = ANY(sources))::bigint
  FROM plays;
$$;

-- Top tracks
CREATE OR REPLACE FUNCTION public.stats_top_tracks(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_limit INT DEFAULT 25)
RETURNS TABLE (track_id TEXT, name TEXT, artist_name TEXT, album_image_url TEXT, plays BIGINT, ms_played BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)) AS name,
         COALESCE(t.artist_name, max(p.artist_name)) AS artist_name,
         t.album_image_url,
         count(*)::bigint,
         COALESCE(sum(p.ms_played),0)::bigint
  FROM plays p LEFT JOIN tracks t ON t.track_id = p.track_id
  WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY p.track_id, t.name, t.artist_name, t.album_image_url
  ORDER BY count(*) DESC, sum(p.ms_played) DESC NULLS LAST
  LIMIT p_limit;
$$;

-- Top artists
CREATE OR REPLACE FUNCTION public.stats_top_artists(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_limit INT DEFAULT 25)
RETURNS TABLE (artist_id TEXT, artist_name TEXT, image_url TEXT, plays BIGINT, ms_played BIGINT, tracks BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT max(t.artist_id) AS artist_id,
         COALESCE(t.artist_name, p.artist_name) AS artist_name,
         max(a.image_url) AS image_url,
         count(*)::bigint,
         COALESCE(sum(p.ms_played),0)::bigint,
         count(DISTINCT p.track_id)::bigint
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
    AND COALESCE(t.artist_name, p.artist_name) IS NOT NULL
  GROUP BY COALESCE(t.artist_name, p.artist_name)
  ORDER BY count(*) DESC
  LIMIT p_limit;
$$;

-- Top genres (Spotify artist genres primary, Apple genreNames fallback)
CREATE OR REPLACE FUNCTION public.stats_top_genres(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_limit INT DEFAULT 20)
RETURNS TABLE (genre TEXT, plays BIGINT, ms_played BIGINT, source TEXT)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH scoped AS (
    SELECT p.id, p.ms_played,
           CASE WHEN a.genres IS NOT NULL AND array_length(a.genres,1) > 0 THEN a.genres
                ELSE COALESCE(e.apple_genre_names, '{}') END AS genres,
           CASE WHEN a.genres IS NOT NULL AND array_length(a.genres,1) > 0 THEN 'spotify' ELSE 'apple' END AS src
    FROM plays p
    LEFT JOIN tracks t ON t.track_id = p.track_id
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
    WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT g AS genre, count(*)::bigint, COALESCE(sum(scoped.ms_played),0)::bigint, max(scoped.src)
  FROM scoped, unnest(scoped.genres) AS g
  WHERE g IS NOT NULL AND g <> '' AND lower(g) <> 'music'
  GROUP BY g ORDER BY count(*) DESC LIMIT p_limit;
$$;

-- Listening by hour of day
CREATE OR REPLACE FUNCTION public.stats_hour_histogram(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_tz TEXT DEFAULT 'UTC')
RETURNS TABLE (hour INT, plays BIGINT, ms_played BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT h::int AS hour,
         COALESCE(x.plays,0)::bigint,
         COALESCE(x.ms_played,0)::bigint
  FROM generate_series(0,23) AS h
  LEFT JOIN (
    SELECT EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int AS hr,
           count(*) AS plays, COALESCE(sum(p.ms_played),0) AS ms_played
    FROM plays p
    WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
    GROUP BY 1
  ) x ON x.hr = h
  ORDER BY h;
$$;

-- Listening by weekday x hour (heatmap)
CREATE OR REPLACE FUNCTION public.stats_day_hour_heatmap(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_tz TEXT DEFAULT 'UTC')
RETURNS TABLE (dow INT, hour INT, plays BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXTRACT(DOW FROM (p.played_at AT TIME ZONE p_tz))::int,
         EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int,
         count(*)::bigint
  FROM plays p
  WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1,2;
$$;

-- Genre vs tempo
CREATE OR REPLACE FUNCTION public.stats_genre_tempo(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_limit INT DEFAULT 14)
RETURNS TABLE (genre TEXT, avg_tempo NUMERIC, min_tempo NUMERIC, max_tempo NUMERIC, plays BIGINT, tracks BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH scoped AS (
    SELECT p.track_id, e.tempo,
           CASE WHEN a.genres IS NOT NULL AND array_length(a.genres,1) > 0 THEN a.genres
                ELSE COALESCE(e.apple_genre_names,'{}') END AS genres
    FROM plays p
    JOIN tracks t ON t.track_id = p.track_id
    JOIN track_enrichment e ON e.isrc = t.isrc
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    WHERE e.tempo IS NOT NULL
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT g AS genre,
         round(avg(scoped.tempo),1), round(min(scoped.tempo),1), round(max(scoped.tempo),1),
         count(*)::bigint, count(DISTINCT scoped.track_id)::bigint
  FROM scoped, unnest(scoped.genres) AS g
  WHERE g IS NOT NULL AND g <> '' AND lower(g) <> 'music'
  GROUP BY g HAVING count(DISTINCT scoped.track_id) >= 2
  ORDER BY count(*) DESC LIMIT p_limit;
$$;

-- Plays over time (bucketed)
CREATE OR REPLACE FUNCTION public.stats_timeline(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_bucket TEXT DEFAULT 'day')
RETURNS TABLE (bucket TIMESTAMPTZ, plays BIGINT, ms_played BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT date_trunc(p_bucket, p.played_at) AS bucket, count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint
  FROM plays p
  WHERE (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY 1;
$$;

-- Track detail
CREATE OR REPLACE FUNCTION public.stats_track_detail(p_track_id TEXT)
RETURNS TABLE (
  track_id TEXT, name TEXT, artist_name TEXT, artist_id TEXT, album_name TEXT, album_image_url TEXT,
  duration_ms INT, isrc TEXT, genres TEXT[], apple_genres TEXT[], tempo NUMERIC, song_key TEXT,
  time_signature TEXT, tempo_status TEXT, tempo_source TEXT, apple_status TEXT,
  total_plays BIGINT, total_ms BIGINT, first_play TIMESTAMPTZ, last_play TIMESTAMPTZ, sources TEXT[]
)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)), COALESCE(t.artist_name, max(p.artist_name)),
         t.artist_id, COALESCE(t.album_name, max(p.album_name)), t.album_image_url,
         t.duration_ms, t.isrc, COALESCE(a.genres,'{}'), COALESCE(e.apple_genre_names,'{}'),
         e.tempo, e.song_key, e.time_signature,
         COALESCE(e.tempo_status,'unknown'), e.tempo_source, COALESCE(e.apple_status,'unknown'),
         count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint, min(p.played_at), max(p.played_at),
         ARRAY(SELECT DISTINCT unnest(array_agg(p.source)))
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.track_id = p_track_id
  GROUP BY p.track_id, t.name, t.artist_name, t.artist_id, t.album_name, t.album_image_url,
           t.duration_ms, t.isrc, a.genres, e.apple_genre_names, e.tempo, e.song_key,
           e.time_signature, e.tempo_status, e.tempo_source, e.apple_status;
$$;

CREATE OR REPLACE FUNCTION public.stats_track_timeline(p_track_id TEXT, p_bucket TEXT DEFAULT 'month')
RETURNS TABLE (bucket TIMESTAMPTZ, plays BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT date_trunc(p_bucket, played_at), count(*)::bigint
  FROM plays WHERE track_id = p_track_id GROUP BY 1 ORDER BY 1;
$$;

-- Pipeline progress
CREATE OR REPLACE FUNCTION public.stats_pipeline()
RETURNS TABLE (
  total_tracks BIGINT, tracks_with_isrc BIGINT, metadata_pending BIGINT,
  enrichment_total BIGINT, enrichment_resolved BIGINT, enrichment_pending BIGINT,
  tempo_resolved BIGINT, tempo_unavailable BIGINT, tempo_pending BIGINT
)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    (SELECT count(*) FROM tracks)::bigint,
    (SELECT count(*) FROM tracks WHERE isrc IS NOT NULL)::bigint,
    (SELECT count(*) FROM tracks WHERE metadata_status = 'pending')::bigint,
    (SELECT count(*) FROM track_enrichment)::bigint,
    (SELECT count(*) FROM track_enrichment WHERE apple_status = 'resolved')::bigint,
    (SELECT count(*) FROM track_enrichment WHERE apple_status = 'pending')::bigint,
    (SELECT count(*) FROM track_enrichment WHERE tempo_status = 'resolved')::bigint,
    (SELECT count(*) FROM track_enrichment WHERE tempo_status = 'unavailable')::bigint,
    (SELECT count(*) FROM track_enrichment WHERE tempo_status = 'pending')::bigint;
$$;