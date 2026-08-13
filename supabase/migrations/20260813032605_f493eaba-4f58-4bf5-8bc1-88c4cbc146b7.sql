DROP FUNCTION IF EXISTS public.stats_track_detail(text);
CREATE FUNCTION public.stats_track_detail(p_track_id text)
RETURNS TABLE(track_id text, name text, artist_name text, artist_id text, album_name text,
  album_image_url text, duration_ms integer, isrc text, genres text[], apple_genres text[],
  tempo numeric, tempo_confidence numeric, song_key text, time_signature text,
  energy numeric, loudness numeric, spectral_centroid numeric, danceability numeric,
  tempo_status text, tempo_source text, analysis_source text, apple_status text,
  total_plays bigint, total_ms bigint, first_play timestamptz, last_play timestamptz, sources text[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)), COALESCE(t.artist_name, max(p.artist_name)),
         t.artist_id, COALESCE(t.album_name, max(p.album_name)), t.album_image_url,
         t.duration_ms, t.isrc, COALESCE(a.genres,'{}'), COALESCE(e.apple_genre_names,'{}'),
         e.tempo, e.tempo_confidence, e.song_key, e.time_signature,
         e.energy, e.loudness, e.spectral_centroid, e.danceability,
         COALESCE(e.tempo_status,'unknown'), e.tempo_source, e.analysis_source,
         COALESCE(e.apple_status,'unknown'),
         count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint, min(p.played_at), max(p.played_at),
         ARRAY(SELECT DISTINCT unnest(array_agg(p.source)))
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.track_id = p_track_id AND p.user_id = auth.uid()
  GROUP BY p.track_id, t.name, t.artist_name, t.artist_id, t.album_name, t.album_image_url,
           t.duration_ms, t.isrc, a.genres, e.apple_genre_names, e.tempo, e.tempo_confidence,
           e.song_key, e.time_signature, e.energy, e.loudness, e.spectral_centroid,
           e.danceability, e.tempo_status, e.tempo_source, e.analysis_source, e.apple_status;
$$;

DROP FUNCTION IF EXISTS public.stats_top_tracks(timestamptz, timestamptz, integer);
CREATE FUNCTION public.stats_top_tracks(p_from timestamptz, p_to timestamptz, p_limit integer DEFAULT 25)
RETURNS TABLE(track_id text, name text, artist_name text, album_image_url text,
  plays bigint, ms_played bigint, tempo numeric, energy numeric, song_key text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)),
         COALESCE(t.artist_name, max(p.artist_name)),
         t.album_image_url,
         count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint,
         e.tempo, e.energy, e.song_key
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY p.track_id, t.name, t.artist_name, t.album_image_url, e.tempo, e.energy, e.song_key
  ORDER BY count(*) DESC, sum(p.ms_played) DESC NULLS LAST
  LIMIT p_limit;
$$;

CREATE OR REPLACE FUNCTION public.stats_tempo_distribution(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(bucket integer, plays bigint, tracks bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT (floor(e.tempo / 10) * 10)::int AS bucket,
         count(*)::bigint,
         count(DISTINCT p.track_id)::bigint
  FROM plays p
  JOIN tracks t ON t.track_id = p.track_id
  JOIN track_enrichment e ON e.isrc = t.isrc
  WHERE p.user_id = auth.uid() AND e.tempo IS NOT NULL
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION public.stats_energy_by_hour(p_from timestamptz, p_to timestamptz, p_tz text DEFAULT 'UTC')
RETURNS TABLE(hour integer, avg_tempo numeric, avg_energy numeric, plays bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int,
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

REVOKE ALL ON FUNCTION public.stats_track_detail(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_tempo_distribution(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stats_energy_by_hour(timestamptz, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stats_track_detail(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_tempo_distribution(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_energy_by_hour(timestamptz, timestamptz, text) TO authenticated;