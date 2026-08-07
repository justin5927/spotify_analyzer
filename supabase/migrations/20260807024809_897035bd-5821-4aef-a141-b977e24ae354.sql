-- ── profiles ──────────────────────────────────────────────
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  spotify_user_id TEXT UNIQUE,
  display_name TEXT,
  email TEXT,
  product TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile write" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── plays become user-owned ───────────────────────────────
ALTER TABLE public.plays ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.plays DROP CONSTRAINT IF EXISTS plays_track_id_played_at_key;
DROP INDEX IF EXISTS plays_track_id_played_at_key;
CREATE UNIQUE INDEX plays_user_track_time_key ON public.plays (user_id, track_id, played_at);
CREATE INDEX IF NOT EXISTS plays_user_played_at_idx ON public.plays (user_id, played_at DESC);
GRANT SELECT ON public.plays TO authenticated;
GRANT ALL ON public.plays TO service_role;
ALTER TABLE public.plays ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own plays" ON public.plays FOR SELECT TO authenticated USING (user_id = auth.uid());

-- legacy rows are reserved for the original Spotify account and claimed on first login
CREATE TABLE public.legacy_claim (
  spotify_user_id TEXT PRIMARY KEY,
  claimed_by UUID
);
GRANT ALL ON public.legacy_claim TO service_role;
ALTER TABLE public.legacy_claim ENABLE ROW LEVEL SECURITY;
INSERT INTO public.legacy_claim (spotify_user_id) VALUES ('1236543738');

-- ── per-user spotify connection ───────────────────────────
DROP TABLE public.spotify_auth;
CREATE TABLE public.spotify_auth (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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
CREATE TRIGGER trg_spotify_auth_updated BEFORE UPDATE ON public.spotify_auth FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── per-user poll state ───────────────────────────────────
DROP TABLE public.poll_state;
CREATE TABLE public.poll_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_after_cursor BIGINT,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_status TEXT,
  last_error TEXT,
  plays_added INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.poll_state TO authenticated;
GRANT ALL ON public.poll_state TO service_role;
ALTER TABLE public.poll_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own poll state" ON public.poll_state FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE TRIGGER trg_poll_state_updated BEFORE UPDATE ON public.poll_state FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── per-user import jobs ──────────────────────────────────
DELETE FROM public.import_jobs;
ALTER TABLE public.import_jobs ADD COLUMN user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX import_jobs_user_idx ON public.import_jobs (user_id);
GRANT SELECT ON public.import_jobs TO authenticated;
GRANT ALL ON public.import_jobs TO service_role;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own import jobs" ON public.import_jobs FOR SELECT TO authenticated USING (user_id = auth.uid());

-- shared catalog tables stay readable by signed-in users
GRANT SELECT ON public.tracks TO authenticated;
GRANT SELECT ON public.artists TO authenticated;
GRANT SELECT ON public.track_enrichment TO authenticated;
GRANT ALL ON public.tracks TO service_role;
GRANT ALL ON public.artists TO service_role;
GRANT ALL ON public.track_enrichment TO service_role;
CREATE POLICY "catalog read" ON public.tracks FOR SELECT TO authenticated USING (true);
CREATE POLICY "catalog read" ON public.artists FOR SELECT TO authenticated USING (true);
CREATE POLICY "catalog read" ON public.track_enrichment FOR SELECT TO authenticated USING (true);

-- ── ingest is now per-user ────────────────────────────────
DROP FUNCTION IF EXISTS public.ingest_plays(jsonb);
CREATE OR REPLACE FUNCTION public.ingest_plays(p_user_id uuid, p_rows jsonb)
RETURNS TABLE(inserted bigint, merged bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_before BIGINT; v_after BIGINT; v_count BIGINT;
BEGIN
  SELECT count(*) INTO v_before FROM plays WHERE user_id = p_user_id;
  v_count := jsonb_array_length(p_rows);

  INSERT INTO tracks (track_id, name, artist_name, album_name)
  SELECT DISTINCT ON (r.track_id)
    r.track_id,
    COALESCE(NULLIF(r.track_name,''), 'Unknown track'),
    NULLIF(r.artist_name,''),
    NULLIF(r.album_name,'')
  FROM jsonb_to_recordset(p_rows) AS r(
    track_id TEXT, played_at TIMESTAMPTZ, ms_played INT,
    source TEXT, track_name TEXT, artist_name TEXT, album_name TEXT
  )
  WHERE r.track_id IS NOT NULL
  ON CONFLICT (track_id) DO NOTHING;

  INSERT INTO plays (user_id, track_id, played_at, ms_played, source, sources, track_name, artist_name, album_name)
  SELECT p_user_id, r.track_id, r.played_at, r.ms_played, r.source, ARRAY[r.source],
         NULLIF(r.track_name,''), NULLIF(r.artist_name,''), NULLIF(r.album_name,'')
  FROM jsonb_to_recordset(p_rows) AS r(
    track_id TEXT, played_at TIMESTAMPTZ, ms_played INT,
    source TEXT, track_name TEXT, artist_name TEXT, album_name TEXT
  )
  WHERE r.track_id IS NOT NULL AND r.played_at IS NOT NULL
  ON CONFLICT (user_id, track_id, played_at) DO UPDATE SET
    sources = ARRAY(SELECT DISTINCT unnest(plays.sources || EXCLUDED.sources)),
    ms_played = CASE WHEN EXCLUDED.source = 'spotify_import' AND EXCLUDED.ms_played IS NOT NULL
                     THEN EXCLUDED.ms_played ELSE COALESCE(plays.ms_played, EXCLUDED.ms_played) END,
    source = CASE WHEN 'spotify_import' = ANY(plays.sources || EXCLUDED.sources)
                  THEN 'spotify_import' ELSE plays.source END,
    track_name = COALESCE(plays.track_name, EXCLUDED.track_name),
    artist_name = COALESCE(plays.artist_name, EXCLUDED.artist_name),
    album_name = COALESCE(plays.album_name, EXCLUDED.album_name);

  SELECT count(*) INTO v_after FROM plays WHERE user_id = p_user_id;
  RETURN QUERY SELECT (v_after - v_before), GREATEST(v_count - (v_after - v_before), 0);
END; $function$;
REVOKE ALL ON FUNCTION public.ingest_plays(uuid, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_plays(uuid, jsonb) TO service_role;

-- ── stats functions scoped to the signed-in user ──────────
DROP FUNCTION IF EXISTS public.stats_genre_tempo(timestamptz, timestamptz, integer);

CREATE OR REPLACE FUNCTION public.stats_coverage()
RETURNS TABLE(earliest timestamptz, latest timestamptz, total_plays bigint, live_plays bigint, import_plays bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT min(played_at), max(played_at), count(*)::bigint,
         count(*) FILTER (WHERE 'spotify_live' = ANY(sources))::bigint,
         count(*) FILTER (WHERE 'spotify_import' = ANY(sources))::bigint
  FROM plays WHERE user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.stats_overview(p_from timestamptz, p_to timestamptz)
RETURNS TABLE(total_plays bigint, total_ms bigint, unique_tracks bigint, unique_artists bigint, first_play timestamptz, last_play timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint,
         count(DISTINCT p.track_id)::bigint,
         count(DISTINCT COALESCE(t.artist_id, p.artist_name))::bigint,
         min(p.played_at), max(p.played_at)
  FROM plays p LEFT JOIN tracks t ON t.track_id = p.track_id
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to);
$function$;

CREATE OR REPLACE FUNCTION public.stats_top_tracks(p_from timestamptz, p_to timestamptz, p_limit integer DEFAULT 25)
RETURNS TABLE(track_id text, name text, artist_name text, album_image_url text, plays bigint, ms_played bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.track_id,
         COALESCE(t.name, max(p.track_name)),
         COALESCE(t.artist_name, max(p.artist_name)),
         t.album_image_url,
         count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint
  FROM plays p LEFT JOIN tracks t ON t.track_id = p.track_id
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY p.track_id, t.name, t.artist_name, t.album_image_url
  ORDER BY count(*) DESC, sum(p.ms_played) DESC NULLS LAST
  LIMIT p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.stats_top_artists(p_from timestamptz, p_to timestamptz, p_limit integer DEFAULT 25)
RETURNS TABLE(artist_id text, artist_name text, image_url text, plays bigint, ms_played bigint, tracks bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT max(t.artist_id), COALESCE(t.artist_name, p.artist_name), max(a.image_url),
         count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint, count(DISTINCT p.track_id)::bigint
  FROM plays p
  LEFT JOIN tracks t ON t.track_id = p.track_id
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
    AND COALESCE(t.artist_name, p.artist_name) IS NOT NULL
  GROUP BY COALESCE(t.artist_name, p.artist_name)
  ORDER BY count(*) DESC LIMIT p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.stats_top_genres(p_from timestamptz, p_to timestamptz, p_limit integer DEFAULT 20)
RETURNS TABLE(genre text, plays bigint, ms_played bigint, source text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH scoped AS (
    SELECT p.id, p.ms_played,
           CASE WHEN a.genres IS NOT NULL AND array_length(a.genres,1) > 0 THEN a.genres
                ELSE COALESCE(e.apple_genre_names, '{}') END AS genres,
           CASE WHEN a.genres IS NOT NULL AND array_length(a.genres,1) > 0 THEN 'spotify' ELSE 'apple' END AS src
    FROM plays p
    LEFT JOIN tracks t ON t.track_id = p.track_id
    LEFT JOIN artists a ON a.artist_id = t.artist_id
    LEFT JOIN track_enrichment e ON e.isrc = t.isrc
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  )
  SELECT g, count(*)::bigint, COALESCE(sum(scoped.ms_played),0)::bigint, max(scoped.src)
  FROM scoped, unnest(scoped.genres) AS g
  WHERE g IS NOT NULL AND g <> '' AND lower(g) <> 'music'
  GROUP BY g ORDER BY count(*) DESC LIMIT p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.stats_hour_histogram(p_from timestamptz, p_to timestamptz, p_tz text DEFAULT 'UTC')
RETURNS TABLE(hour integer, plays bigint, ms_played bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT h::int, COALESCE(x.plays,0)::bigint, COALESCE(x.ms_played,0)::bigint
  FROM generate_series(0,23) AS h
  LEFT JOIN (
    SELECT EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int AS hr,
           count(*) AS plays, COALESCE(sum(p.ms_played),0) AS ms_played
    FROM plays p
    WHERE p.user_id = auth.uid()
      AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
    GROUP BY 1
  ) x ON x.hr = h
  ORDER BY h;
$function$;

CREATE OR REPLACE FUNCTION public.stats_day_hour_heatmap(p_from timestamptz, p_to timestamptz, p_tz text DEFAULT 'UTC')
RETURNS TABLE(dow integer, hour integer, plays bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXTRACT(DOW FROM (p.played_at AT TIME ZONE p_tz))::int,
         EXTRACT(HOUR FROM (p.played_at AT TIME ZONE p_tz))::int,
         count(*)::bigint
  FROM plays p
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1,2;
$function$;

CREATE OR REPLACE FUNCTION public.stats_timeline(p_from timestamptz, p_to timestamptz, p_bucket text DEFAULT 'day')
RETURNS TABLE(bucket timestamptz, plays bigint, ms_played bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT date_trunc(p_bucket, p.played_at), count(*)::bigint, COALESCE(sum(p.ms_played),0)::bigint
  FROM plays p
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from) AND (p_to IS NULL OR p.played_at <= p_to)
  GROUP BY 1 ORDER BY 1;
$function$;

CREATE OR REPLACE FUNCTION public.stats_track_timeline(p_track_id text, p_bucket text DEFAULT 'month')
RETURNS TABLE(bucket timestamptz, plays bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT date_trunc(p_bucket, played_at), count(*)::bigint
  FROM plays WHERE track_id = p_track_id AND user_id = auth.uid()
  GROUP BY 1 ORDER BY 1;
$function$;

CREATE OR REPLACE FUNCTION public.stats_track_detail(p_track_id text)
RETURNS TABLE(track_id text, name text, artist_name text, artist_id text, album_name text, album_image_url text, duration_ms integer, isrc text, genres text[], apple_genres text[], tempo numeric, song_key text, time_signature text, tempo_status text, tempo_source text, apple_status text, total_plays bigint, total_ms bigint, first_play timestamptz, last_play timestamptz, sources text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
  WHERE p.track_id = p_track_id AND p.user_id = auth.uid()
  GROUP BY p.track_id, t.name, t.artist_name, t.artist_id, t.album_name, t.album_image_url,
           t.duration_ms, t.isrc, a.genres, e.apple_genre_names, e.tempo, e.song_key,
           e.time_signature, e.tempo_status, e.tempo_source, e.apple_status;
$function$;

CREATE OR REPLACE FUNCTION public.stats_pipeline()
RETURNS TABLE(total_tracks bigint, tracks_with_isrc bigint, metadata_pending bigint, enrichment_total bigint, enrichment_resolved bigint, enrichment_pending bigint, tempo_resolved bigint, tempo_unavailable bigint, tempo_pending bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH mine AS (
    SELECT DISTINCT t.* FROM tracks t
    JOIN plays p ON p.track_id = t.track_id AND p.user_id = auth.uid()
  )
  SELECT
    (SELECT count(*) FROM mine)::bigint,
    (SELECT count(*) FROM mine WHERE isrc IS NOT NULL)::bigint,
    (SELECT count(*) FROM mine WHERE metadata_status = 'pending')::bigint,
    (SELECT count(*) FROM track_enrichment e JOIN mine m ON m.isrc = e.isrc)::bigint,
    (SELECT count(*) FROM track_enrichment e JOIN mine m ON m.isrc = e.isrc WHERE e.apple_status = 'resolved')::bigint,
    (SELECT count(*) FROM track_enrichment e JOIN mine m ON m.isrc = e.isrc WHERE e.apple_status = 'pending')::bigint,
    0::bigint, 0::bigint, 0::bigint;
$function$;

GRANT EXECUTE ON FUNCTION public.stats_coverage() TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_overview(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_tracks(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_artists(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_top_genres(timestamptz, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_hour_histogram(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_day_hour_heatmap(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_timeline(timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_track_timeline(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_track_detail(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stats_pipeline() TO authenticated;