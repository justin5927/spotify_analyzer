CREATE OR REPLACE FUNCTION public.ingest_plays(p_user_id uuid, p_rows jsonb)
 RETURNS TABLE(inserted bigint, merged bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_before BIGINT; v_after BIGINT; v_count BIGINT;
BEGIN
  SELECT count(*) INTO v_before FROM plays WHERE user_id = p_user_id;
  v_count := jsonb_array_length(p_rows);

  CREATE TEMP TABLE _ingest_rows ON COMMIT DROP AS
  SELECT DISTINCT ON (r.track_id, r.played_at)
    r.track_id, r.played_at, r.ms_played, r.source,
    r.track_name, r.artist_name, r.album_name
  FROM jsonb_to_recordset(p_rows) AS r(
    track_id TEXT, played_at TIMESTAMPTZ, ms_played INT,
    source TEXT, track_name TEXT, artist_name TEXT, album_name TEXT
  )
  WHERE r.track_id IS NOT NULL AND r.played_at IS NOT NULL
  ORDER BY r.track_id, r.played_at, r.ms_played DESC NULLS LAST;

  INSERT INTO tracks (track_id, name, artist_name, album_name)
  SELECT DISTINCT ON (t.track_id)
    t.track_id,
    COALESCE(NULLIF(t.track_name,''), 'Unknown track'),
    NULLIF(t.artist_name,''),
    NULLIF(t.album_name,'')
  FROM _ingest_rows t
  ON CONFLICT (track_id) DO NOTHING;

  INSERT INTO plays (user_id, track_id, played_at, ms_played, source, sources, track_name, artist_name, album_name)
  SELECT p_user_id, t.track_id, t.played_at, t.ms_played, t.source, ARRAY[t.source],
         NULLIF(t.track_name,''), NULLIF(t.artist_name,''), NULLIF(t.album_name,'')
  FROM _ingest_rows t
  ON CONFLICT (user_id, track_id, played_at) DO UPDATE SET
    sources = ARRAY(SELECT DISTINCT unnest(plays.sources || EXCLUDED.sources)),
    ms_played = CASE WHEN EXCLUDED.source = 'spotify_import' AND EXCLUDED.ms_played IS NOT NULL
                     THEN EXCLUDED.ms_played ELSE COALESCE(plays.ms_played, EXCLUDED.ms_played) END,
    source = CASE WHEN 'spotify_import' = ANY(plays.sources || EXCLUDED.sources)
                  THEN 'spotify_import' ELSE plays.source END,
    track_name = COALESCE(plays.track_name, EXCLUDED.track_name),
    artist_name = COALESCE(plays.artist_name, EXCLUDED.artist_name),
    album_name = COALESCE(plays.album_name, EXCLUDED.album_name);

  DROP TABLE IF EXISTS _ingest_rows;

  SELECT count(*) INTO v_after FROM plays WHERE user_id = p_user_id;
  RETURN QUERY SELECT (v_after - v_before), GREATEST(v_count - (v_after - v_before), 0);
END; $function$;