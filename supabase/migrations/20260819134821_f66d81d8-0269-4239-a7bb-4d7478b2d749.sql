CREATE TABLE IF NOT EXISTS public.artist_images (
  name_key text PRIMARY KEY,
  name text NOT NULL,
  image_url text,
  apple_artist_id text,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.artist_images TO authenticated;
GRANT ALL ON public.artist_images TO service_role;

ALTER TABLE public.artist_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "artist images read" ON public.artist_images;
CREATE POLICY "artist images read" ON public.artist_images
  FOR SELECT TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS artist_images_status_idx ON public.artist_images (status) WHERE status = 'pending';

DROP TRIGGER IF EXISTS artist_images_updated_at ON public.artist_images;
CREATE TRIGGER artist_images_updated_at
  BEFORE UPDATE ON public.artist_images
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.stats_dashboard_bundle(
  p_from timestamptz, p_to timestamptz, p_bucket text, p_tz text
) RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $fn$
WITH scoped AS MATERIALIZED (
  SELECT p.track_id, p.played_at, p.ms_played, p.track_name, p.artist_name
  FROM plays p
  WHERE p.user_id = auth.uid()
    AND (p_from IS NULL OR p.played_at >= p_from)
    AND (p_to IS NULL OR p.played_at <= p_to)
),
per_track AS MATERIALIZED (
  SELECT s.track_id,
         count(*)::bigint AS plays,
         COALESCE(sum(s.ms_played),0)::bigint AS ms_played,
         max(s.track_name) AS play_track_name,
         max(s.artist_name) AS play_artist_name
  FROM scoped s
  GROUP BY s.track_id
),
meta AS MATERIALIZED (
  SELECT pt.track_id, pt.plays, pt.ms_played, pt.play_track_name, pt.play_artist_name,
         t.name, t.artist_id, t.artist_name, t.album_image_url, t.isrc,
         e.tempo, e.energy, e.song_key, e.apple_genre_names,
         a.image_url AS artist_image, a.genres AS artist_genres,
         ai.image_url AS apple_artist_image
  FROM per_track pt
  LEFT JOIN tracks t ON t.track_id = pt.track_id
  LEFT JOIN track_enrichment e ON e.isrc = t.isrc
  LEFT JOIN artists a ON a.artist_id = t.artist_id
  LEFT JOIN artist_images ai ON ai.name_key = lower(btrim(COALESCE(t.artist_name, pt.play_artist_name)))
),
local AS MATERIALIZED (
  SELECT s.track_id, s.ms_played,
         (s.played_at AT TIME ZONE p_tz) AS local_ts,
         s.played_at
  FROM scoped s
)
SELECT jsonb_build_object(
  'overview', (
    SELECT jsonb_build_object(
      'total_plays', COALESCE(sum(m.plays),0),
      'total_ms', COALESCE(sum(m.ms_played),0),
      'unique_tracks', count(*),
      'unique_artists', count(DISTINCT COALESCE(m.artist_id, m.artist_name, m.play_artist_name)),
      'first_play', (SELECT min(played_at) FROM scoped),
      'last_play', (SELECT max(played_at) FROM scoped)
    ) FROM meta m
  ),
  'top_tracks', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT m.track_id, COALESCE(m.name, m.play_track_name) AS name,
             COALESCE(m.artist_name, m.play_artist_name) AS artist_name,
             m.album_image_url, m.plays, m.ms_played, m.tempo, m.energy, m.song_key
      FROM meta m
      ORDER BY m.plays DESC, m.ms_played DESC NULLS LAST
      LIMIT 20
    ) x
  ), '[]'::jsonb),
  'top_artists', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT max(m.artist_id) AS artist_id,
             COALESCE(m.artist_name, m.play_artist_name) AS artist_name,
             COALESCE(
               max(m.artist_image),
               max(m.apple_artist_image),
               (array_agg(m.album_image_url ORDER BY m.plays DESC) FILTER (WHERE m.album_image_url IS NOT NULL))[1]
             ) AS image_url,
             sum(m.plays)::bigint AS plays,
             sum(m.ms_played)::bigint AS ms_played,
             count(*)::bigint AS tracks
      FROM meta m
      WHERE COALESCE(m.artist_name, m.play_artist_name) IS NOT NULL
      GROUP BY COALESCE(m.artist_name, m.play_artist_name)
      ORDER BY sum(m.plays) DESC
      LIMIT 20
    ) x
  ), '[]'::jsonb),
  'top_genres', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT g AS genre, sum(src.plays)::bigint AS plays, sum(src.ms_played)::bigint AS ms_played,
             max(src.source) AS source
      FROM (
        SELECT m.plays, m.ms_played,
               CASE WHEN m.artist_genres IS NOT NULL AND array_length(m.artist_genres,1) > 0
                    THEN m.artist_genres ELSE COALESCE(m.apple_genre_names, '{}') END AS genres,
               CASE WHEN m.artist_genres IS NOT NULL AND array_length(m.artist_genres,1) > 0
                    THEN 'spotify' ELSE 'apple' END AS source
        FROM meta m
      ) src, unnest(src.genres) AS g
      WHERE g IS NOT NULL AND g <> '' AND lower(g) <> 'music'
      GROUP BY g
      ORDER BY sum(src.plays) DESC
      LIMIT 14
    ) x
  ), '[]'::jsonb),
  'hours', COALESCE((
    SELECT jsonb_agg(x ORDER BY x.hour) FROM (
      SELECT h AS hour, COALESCE(y.plays,0)::bigint AS plays, COALESCE(y.ms_played,0)::bigint AS ms_played
      FROM generate_series(0,23) AS h
      LEFT JOIN (
        SELECT EXTRACT(HOUR FROM l.local_ts)::int AS hr, count(*) AS plays,
               COALESCE(sum(l.ms_played),0) AS ms_played
        FROM local l GROUP BY 1
      ) y ON y.hr = h
    ) x
  ), '[]'::jsonb),
  'heatmap', COALESCE((
    SELECT jsonb_agg(x) FROM (
      SELECT EXTRACT(DOW FROM l.local_ts)::int AS dow,
             EXTRACT(HOUR FROM l.local_ts)::int AS hour,
             count(*)::bigint AS plays
      FROM local l GROUP BY 1,2
    ) x
  ), '[]'::jsonb),
  'timeline', COALESCE((
    SELECT jsonb_agg(x ORDER BY x.bucket) FROM (
      SELECT date_trunc(p_bucket, l.played_at) AS bucket, count(*)::bigint AS plays,
             COALESCE(sum(l.ms_played),0)::bigint AS ms_played
      FROM local l GROUP BY 1
    ) x
  ), '[]'::jsonb),
  'tempo_distribution', COALESCE((
    SELECT jsonb_agg(x ORDER BY x.bucket) FROM (
      SELECT (floor(m.tempo / 10) * 10)::int AS bucket,
             sum(m.plays)::bigint AS plays,
             count(*)::bigint AS tracks
      FROM meta m WHERE m.tempo IS NOT NULL
      GROUP BY 1
    ) x
  ), '[]'::jsonb),
  'energy_by_hour', COALESCE((
    SELECT jsonb_agg(x ORDER BY x.hour) FROM (
      SELECT EXTRACT(HOUR FROM l.local_ts)::int AS hour,
             round(avg(m.tempo)::numeric, 1) AS avg_tempo,
             round(avg(m.energy)::numeric, 3) AS avg_energy,
             count(*)::bigint AS plays
      FROM local l JOIN meta m ON m.track_id = l.track_id
      WHERE m.tempo IS NOT NULL OR m.energy IS NOT NULL
      GROUP BY 1
    ) x
  ), '[]'::jsonb)
);
$fn$;