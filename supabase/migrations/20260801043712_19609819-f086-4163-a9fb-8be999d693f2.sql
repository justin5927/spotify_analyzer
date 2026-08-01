CREATE OR REPLACE FUNCTION public.ingest_plays(p_rows JSONB)
RETURNS TABLE (inserted BIGINT, merged BIGINT)
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_before BIGINT; v_after BIGINT; v_count BIGINT;
BEGIN
  SELECT count(*) INTO v_before FROM plays;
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

  INSERT INTO plays (track_id, played_at, ms_played, source, sources, track_name, artist_name, album_name)
  SELECT r.track_id, r.played_at, r.ms_played, r.source, ARRAY[r.source],
         NULLIF(r.track_name,''), NULLIF(r.artist_name,''), NULLIF(r.album_name,'')
  FROM jsonb_to_recordset(p_rows) AS r(
    track_id TEXT, played_at TIMESTAMPTZ, ms_played INT,
    source TEXT, track_name TEXT, artist_name TEXT, album_name TEXT
  )
  WHERE r.track_id IS NOT NULL AND r.played_at IS NOT NULL
  ON CONFLICT (track_id, played_at) DO UPDATE SET
    sources = ARRAY(SELECT DISTINCT unnest(plays.sources || EXCLUDED.sources)),
    -- import data carries real listening duration; prefer it over the live estimate
    ms_played = CASE WHEN EXCLUDED.source = 'spotify_import' AND EXCLUDED.ms_played IS NOT NULL
                     THEN EXCLUDED.ms_played ELSE COALESCE(plays.ms_played, EXCLUDED.ms_played) END,
    source = CASE WHEN 'spotify_import' = ANY(plays.sources || EXCLUDED.sources)
                  THEN 'spotify_import' ELSE plays.source END,
    track_name = COALESCE(plays.track_name, EXCLUDED.track_name),
    artist_name = COALESCE(plays.artist_name, EXCLUDED.artist_name),
    album_name = COALESCE(plays.album_name, EXCLUDED.album_name);

  SELECT count(*) INTO v_after FROM plays;
  RETURN QUERY SELECT (v_after - v_before), GREATEST(v_count - (v_after - v_before), 0);
END; $$;