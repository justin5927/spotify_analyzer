UPDATE public.track_enrichment
SET analysis_attempts = 0, analysis_status = 'pending'
WHERE analysis_status IN ('pending','unavailable') AND analysis_attempts > 0;