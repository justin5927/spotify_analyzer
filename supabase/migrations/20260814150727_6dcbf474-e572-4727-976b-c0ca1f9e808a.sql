CREATE OR REPLACE FUNCTION public.stats_audio_coverage()
RETURNS TABLE(
  total bigint,
  previews bigint,
  tempo_known bigint,
  tempo_queued bigint,
  queued_from_preview bigint,
  analyzed bigint,
  no_source bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  WITH e AS (
    SELECT er.isrc,
           er.tempo,
           er.tempo_status,
           er.attempts,
           er.analysis_status,
           er.analysis_attempts,
           EXISTS (
             SELECT 1 FROM tracks t
             WHERE t.isrc = er.isrc AND t.preview_url IS NOT NULL
           ) AS has_preview
    FROM track_enrichment er
  ), f AS (
    SELECT e.*,
           (e.tempo IS NULL AND e.tempo_status = 'pending' AND e.attempts < 3) AS lookup_queued,
           (e.tempo IS NULL AND e.analysis_status = 'pending' AND e.analysis_attempts < 3 AND e.has_preview) AS browser_queued
    FROM e
  )
  SELECT count(*)::bigint,
         count(*) FILTER (WHERE has_preview)::bigint,
         count(*) FILTER (WHERE tempo IS NOT NULL)::bigint,
         count(*) FILTER (WHERE lookup_queued OR browser_queued)::bigint,
         count(*) FILTER (WHERE browser_queued)::bigint,
         count(*) FILTER (WHERE analysis_status = 'resolved')::bigint,
         count(*) FILTER (WHERE tempo IS NULL AND NOT lookup_queued AND NOT browser_queued)::bigint
  FROM f;
$$;

REVOKE ALL ON FUNCTION public.stats_audio_coverage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stats_audio_coverage() TO authenticated;