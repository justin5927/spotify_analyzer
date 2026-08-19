# Clickable artists in Library

Make each artist row in Library open an artist page showing their tracks and listening stats.

## Artist page contents

- Header: artist portrait (same image logic as the list), total plays, listening time, unique tracks, first and last play.
- Top tracks by that artist in the selected range — same row layout as Library tracks, each linking to the existing track page.
- Listening timeline (plays per month) for that artist.
- Sound profile summary: average tempo, average energy, most common key, and top genres seen across their tracks (shown only where data exists).
- Range picker at the top, matching the rest of the app; defaults to lifetime.

## Behaviour

- Artist rows in Library become links; hover state matches the track rows.
- If an artist has no plays in the chosen range, the page shows an empty state instead of blank panels.

## Technical details

- Artists are identified by name, not Spotify id: only 9 of 19,952 tracks carry an `artist_id`, so the route is `/_authenticated/artists/$artistName` with a URL-encoded name, and all queries match on `plays.artist_name` / `tracks.artist_name`.
- New database function `stats_artist_detail(p_name, p_from, p_to)` returning the summary, top tracks, monthly timeline, and aggregate audio/genre figures in one call — single-pass over the play history like `stats_dashboard_bundle`, to stay inside the statement timeout on lifetime ranges.
- New server function `getArtistDetail` in `src/lib/stats.functions.ts` (auth middleware, POST) wrapping that RPC.
- New route file with its own `head()` metadata using the artist name in the title and description.
- Artist image resolved the same way as the Library list: stored artist portrait, else the album cover of their top track.

## Verification

- Clicking any artist in Library opens their page with correct play counts matching the list row.
- Lifetime range loads without timing out.
- Track rows on the artist page navigate to the existing track detail page.
