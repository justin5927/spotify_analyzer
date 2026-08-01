CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- ============ spotify_auth (singleton) ============
CREATE TABLE public.spotify_auth (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  spotify_user_id TEXT,
  display_name TEXT,
  email TEXT,
  product TEXT,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  scope TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.spotify_auth TO service_role;
ALTER TABLE public.spotify_auth ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_spotify_auth_updated BEFORE UPDATE ON public.spotify_auth
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ artists ============
CREATE TABLE public.artists (
  artist_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  genres TEXT[] NOT NULL DEFAULT '{}',
  popularity INTEGER,
  image_url TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.artists TO service_role;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;

-- ============ tracks ============
CREATE TABLE public.tracks (
  track_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  artist_name TEXT,
  artist_id TEXT,
  album_name TEXT,
  album_image_url TEXT,
  duration_ms INTEGER,
  isrc TEXT,
  spotify_uri TEXT,
  metadata_status TEXT NOT NULL DEFAULT 'pending',
  metadata_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.tracks TO service_role;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_tracks_isrc ON public.tracks (isrc) WHERE isrc IS NOT NULL;
CREATE INDEX idx_tracks_metadata_status ON public.tracks (metadata_status);
CREATE INDEX idx_tracks_artist_id ON public.tracks (artist_id);
CREATE TRIGGER trg_tracks_updated BEFORE UPDATE ON public.tracks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ plays ============
CREATE TABLE public.plays (
  id BIGSERIAL PRIMARY KEY,
  track_id TEXT NOT NULL,
  played_at TIMESTAMPTZ NOT NULL,
  ms_played INTEGER,
  source TEXT NOT NULL CHECK (source IN ('spotify_live','spotify_import')),
  sources TEXT[] NOT NULL DEFAULT '{}',
  track_name TEXT,
  artist_name TEXT,
  album_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.plays TO service_role;
ALTER TABLE public.plays ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX idx_plays_unique ON public.plays (track_id, played_at);
CREATE INDEX idx_plays_played_at ON public.plays (played_at DESC);
CREATE INDEX idx_plays_track ON public.plays (track_id);

-- ============ track_enrichment (keyed by ISRC) ============
CREATE TABLE public.track_enrichment (
  isrc TEXT PRIMARY KEY,
  tempo NUMERIC,
  song_key TEXT,
  time_signature TEXT,
  apple_genre_names TEXT[] NOT NULL DEFAULT '{}',
  apple_song_id TEXT,
  apple_status TEXT NOT NULL DEFAULT 'pending',
  tempo_status TEXT NOT NULL DEFAULT 'pending',
  tempo_source TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.track_enrichment TO service_role;
ALTER TABLE public.track_enrichment ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_enrichment_pending ON public.track_enrichment (apple_status, tempo_status);
CREATE TRIGGER trg_enrichment_updated BEFORE UPDATE ON public.track_enrichment
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ import_jobs ============
CREATE TABLE public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  total_rows INTEGER NOT NULL DEFAULT 0,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  inserted_rows INTEGER NOT NULL DEFAULT 0,
  skipped_rows INTEGER NOT NULL DEFAULT 0,
  cursor_offset INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.import_jobs TO service_role;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_import_jobs_status ON public.import_jobs (status, created_at);
CREATE TRIGGER trg_import_jobs_updated BEFORE UPDATE ON public.import_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ poll_state (singleton) ============
CREATE TABLE public.poll_state (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  last_after_cursor BIGINT,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_status TEXT,
  last_error TEXT,
  plays_added INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.poll_state TO service_role;
ALTER TABLE public.poll_state ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_poll_state_updated BEFORE UPDATE ON public.poll_state
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
INSERT INTO public.poll_state (id) VALUES (true);