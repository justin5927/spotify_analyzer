CREATE OR REPLACE FUNCTION public.artists_needing_artwork(p_limit integer DEFAULT 50)
RETURNS TABLE(name_key text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT lower(btrim(t.artist_name)) AS name_key,
         max(t.artist_name) AS name
  FROM tracks t
  WHERE t.artist_name IS NOT NULL
    AND btrim(t.artist_name) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM artist_images ai
      WHERE ai.name_key = lower(btrim(t.artist_name))
        AND (ai.status <> 'pending' OR ai.attempts >= 3)
    )
  GROUP BY 1
  ORDER BY count(*) DESC
  LIMIT greatest(1, least(p_limit, 200));
$fn$;

REVOKE ALL ON FUNCTION public.artists_needing_artwork(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.artists_needing_artwork(integer) TO service_role;