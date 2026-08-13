ALTER TABLE public.track_enrichment
  ADD COLUMN IF NOT EXISTS tempo_confidence numeric,
  ADD COLUMN IF NOT EXISTS energy numeric,
  ADD COLUMN IF NOT EXISTS loudness numeric,
  ADD COLUMN IF NOT EXISTS spectral_centroid numeric,
  ADD COLUMN IF NOT EXISTS danceability numeric,
  ADD COLUMN IF NOT EXISTS analysis_source text,
  ADD COLUMN IF NOT EXISTS analysis_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS analysis_attempts integer NOT NULL DEFAULT 0;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS preview_url text,
  ADD COLUMN IF NOT EXISTS preview_status text NOT NULL DEFAULT 'pending';

CREATE INDEX IF NOT EXISTS idx_track_enrichment_tempo_status ON public.track_enrichment (tempo_status) WHERE tempo_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_track_enrichment_analysis_status ON public.track_enrichment (analysis_status) WHERE analysis_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_tracks_preview_status ON public.tracks (preview_status) WHERE preview_status = 'pending';