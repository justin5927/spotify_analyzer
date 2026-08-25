# Fix "Analyze" producing no output

## What's happening
The Analyze action calls Spotify's older playlist-tracks endpoint, while the rest of the app (playlist creation) already uses Spotify's current items endpoint. When that older call is rejected, the analysis code treats the playlist as inaccessible and skips it **silently** — no report, no error, no message. That's why the button spins and then nothing appears.

Note: the exact Spotify response for your account isn't confirmed yet, so step 1 verifies it before the fix is finalized.

## Plan
1. Verify by calling both endpoints for one of your selected playlists and comparing responses/status codes.
2. Switch playlist analysis to the current items endpoint, keeping the legacy shape as a fallback, and accept both `entry.item` and `entry.track` when reading each row (same approach already used elsewhere in the app).
3. Stop silently swallowing skipped playlists: collect a per-playlist status (analyzed / unavailable / failed) and return it alongside the reports.
4. Show that status in the Playlists page — if every selected playlist was skipped, display a clear message with the Spotify reason and a Reconnect Spotify action, instead of a blank area.
5. Also surface a plain "no measured tracks yet" state when a playlist loads fine but none of its songs have tempo/energy measured yet.

## Technical details
- `src/lib/playlists.functions.ts` → `analyzePlaylists`: use `/playlists/{id}/items` with the same field projection, fall back to `/tracks` on 404; normalize via the existing `playlistEntryTrack` helper; return `{ reports, skipped }`.
- `src/routes/_authenticated/playlists.tsx`: read the new shape, render skipped/empty states next to `report.isError`.
- Add a test in `tests/playlists.server.test.ts` covering both response shapes so a silent zero-result can't recur.

## Verification
- Analyze a normal owned playlist and confirm charts and stats render.
- Analyze a restricted playlist and confirm an explicit "unavailable" message appears rather than nothing.
