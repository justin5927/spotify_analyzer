-- 1. Analytics functions: run as invoker (RLS applies), revoke anon
ALTER FUNCTION public.stats_coverage() SECURITY INVOKER;
ALTER FUNCTION public.stats_pipeline() SECURITY INVOKER;
ALTER FUNCTION public.stats_overview(timestamptz, timestamptz) SECURITY INVOKER;
ALTER FUNCTION public.stats_timeline(timestamptz, timestamptz, text) SECURITY INVOKER;
ALTER FUNCTION public.stats_hour_histogram(timestamptz, timestamptz, text) SECURITY INVOKER;
ALTER FUNCTION public.stats_day_hour_heatmap(timestamptz, timestamptz, text) SECURITY INVOKER;
ALTER FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) SECURITY INVOKER;
ALTER FUNCTION public.stats_top_artists(timestamptz, timestamptz, integer) SECURITY INVOKER;
ALTER FUNCTION public.stats_top_genres(timestamptz, timestamptz, integer) SECURITY INVOKER;
ALTER FUNCTION public.stats_track_detail(text) SECURITY INVOKER;
ALTER FUNCTION public.stats_track_timeline(text, text) SECURITY INVOKER;

REVOKE EXECUTE ON FUNCTION public.stats_coverage() FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_pipeline() FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_overview(timestamptz, timestamptz) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_timeline(timestamptz, timestamptz, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_hour_histogram(timestamptz, timestamptz, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_day_hour_heatmap(timestamptz, timestamptz, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_top_artists(timestamptz, timestamptz, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_top_genres(timestamptz, timestamptz, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_track_detail(text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.stats_track_timeline(text, text) FROM anon;

GRANT EXECUTE ON FUNCTION public.stats_coverage() TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_pipeline() TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_overview(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_timeline(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_hour_histogram(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_day_hour_heatmap(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_artists(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_genres(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_track_detail(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_track_timeline(text, text) TO authenticated;

-- 2. Ingestion routine stays privileged but is backend-only
REVOKE EXECUTE ON FUNCTION public.ingest_plays(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_plays(uuid, jsonb) TO service_role;

-- 3. import_jobs: owner-scoped write policies
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_jobs TO authenticated;
GRANT ALL ON public.import_jobs TO service_role;

CREATE POLICY "own import jobs insert" ON public.import_jobs
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own import jobs update" ON public.import_jobs
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own import jobs delete" ON public.import_jobs
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 4. spotify_auth: explicit deny for all client roles (backend service role only)
ALTER TABLE public.spotify_auth ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spotify_auth FROM anon, authenticated;
GRANT ALL ON public.spotify_auth TO service_role;
CREATE POLICY "no client access to spotify tokens" ON public.spotify_auth
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 5. legacy_claim: explicit deny for all client roles
ALTER TABLE public.legacy_claim ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legacy_claim FROM anon, authenticated;
GRANT ALL ON public.legacy_claim TO service_role;
CREATE POLICY "no client access to legacy claims" ON public.legacy_claim
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 6. storage.objects: owner-scoped policies for the private spotify-imports bucket
CREATE POLICY "own spotify import files read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'spotify-imports' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own spotify import files insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'spotify-imports' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own spotify import files update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'spotify-imports' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'spotify-imports' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own spotify import files delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'spotify-imports' AND (storage.foldername(name))[1] = auth.uid()::text);