# Fix zero playlist track counts

## Goal
Show accurate track counts for every accessible Spotify playlist and ensure selected playlists can load their tracks for analysis.

## Implementation
1. Update playlist summary parsing to support Spotify’s current `items.total` field, with `tracks.total` retained as a legacy fallback.
2. Update playlist analysis to use Spotify’s current playlist items endpoint and parse the current `item` payload shape, while retaining compatibility with the legacy `track` shape where returned.
3. Keep the existing unavailable-playlist handling for genuine 403/404 responses, but distinguish those from an accessible playlist that is truly empty.
4. Add focused tests for current and legacy Spotify response shapes so track counts and analysis rows cannot silently fall back to zero again.

## Technical details
- Primary count: `playlist.items.total`; fallback: `playlist.tracks.total`.
- Primary collection endpoint: `/playlists/{id}/items`.
- Accept both `entry.item` and `entry.track` when normalizing track records.
- Preserve pagination, ISRC enrichment, and the current three-playlist selection limit.

## Verification
- Confirm non-empty playlists display their Spotify track totals in the playlist grid.
- Analyze an accessible playlist and verify the report total is non-zero and matches the loaded item count.
- Verify an actually empty playlist remains at zero and a restricted playlist still shows the unavailable state.