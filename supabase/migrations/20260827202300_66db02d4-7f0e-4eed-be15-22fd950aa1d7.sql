DROP INDEX IF EXISTS public.idx_tracks_name_trgm;
DROP INDEX IF EXISTS public.idx_tracks_artist_name_trgm;
DROP EXTENSION IF EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS idx_tracks_name_trgm ON public.tracks USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tracks_artist_name_trgm ON public.tracks USING gin (artist_name extensions.gin_trgm_ops);