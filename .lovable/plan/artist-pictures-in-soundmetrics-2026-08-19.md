# Artist pictures in SoundMetrics

## Current state
The artists table is empty (0 rows), and only 9 of 19,952 tracks carry a Spotify `artist_id`. Artist metadata comes from the Spotify `/artists` endpoint, which never runs because track metadata is being resolved through the Apple Music fallback (Spotify catalog returns 403 for this app). So the artist list in Library always renders the grey placeholder square, while album art is present on 19,677 tracks.

## Approach — two layers

### 1. Immediate fallback: representative album art
Artists in the top-artist list fall back to the album cover of their most played track when no artist image exists. This makes every artist row show a picture right away with no extra API calls.

- Update `stats_dashboard_bundle` so `top_artists.image_url` is `COALESCE(artist image, album art of that artist's top track)`.

### 2. Real artist portraits from Apple Music
Add an artist-artwork enrichment lane that reuses the existing Apple Music developer token:

- New `artist_artwork` state on the `artists` table (`image_url`, `apple_artist_id`, `artwork_status`, `attempts`) keyed by artist name for the Apple lane.
- Background step in the enrichment pipeline: take artist names seen in tracks that have no image yet, search Apple's catalog for the artist, store the artwork URL (rendered at 600x600).
- Runs on the existing enrichment cron alongside genre lookups, batched and retry-limited like the other lanes.
- Precedence: Spotify artist image (when available) > Apple artist artwork > album cover fallback.

## Technical details
- Apple endpoint: `/v1/catalog/us/search?types=artists&term=<name>&limit=1`; take `attributes.artwork.url` with `{w}/{h}` replaced. Not every artist has artwork; those fall back to album art and are marked so they aren't retried forever.
- Match guard: accept the Apple result only when the normalized artist name matches, to avoid wrong portraits.
- Artist rows currently have no `artist_id` for most artists, so the new lane keys on normalized artist name; the schema keeps `artist_id` for the Spotify path.
- Library and Overview keep using `topArtists.image`; no UI change beyond images now resolving.

## Verification
- Library > Artists shows a picture on every row for the lifetime range.
- After the enrichment lane runs, well-known artists show real portraits rather than album covers.
- Artists with no Apple match still render the album-art fallback, never a broken image.
