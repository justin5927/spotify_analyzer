# Fix empty playlist list + add track-count control

## What's happening

Your Spotify connection is healthy — the stored token was refreshed minutes ago and carries all playlist read/modify permissions. So the empty list is not a permissions problem.

The likely culprit is the accessibility check: before showing the picker, the app probes every playlist with a separate Spotify request (8 at a time) and silently drops any playlist whose probe throws. A rate-limit (429) or transient error makes that check drop good playlists — potentially all of them. This diagnosis is not yet confirmed against a live response, so step 1 is to confirm it before changing behavior.

## Plan

1. Confirm the cause: log the probe outcome per playlist (status code and count) for one real load of the playlists page, and check whether Spotify returns 429/5xx rather than 403/404.
2. Make the filter fail-open:
   - Only drop a playlist when Spotify explicitly says forbidden or not found (403/404).
   - Keep playlists on rate-limit, timeout, or server errors instead of hiding them.
   - Reduce probe concurrency and skip probing playlists the user owns (always accessible).
3. Surface the truth in the UI: if the raw Spotify list had playlists but all were filtered out, show a "Couldn't verify playlists right now — retry" state with a retry button instead of a bare "No playlists found".

## Track count for the focused mix

- Add a "Number of tracks" control to the mix builder (currently hardcoded at 50): a slider or preset chips for 10 / 25 / 50 / 75 / 100, capped at Spotify's practical limit of 100.
- Show how many tracks currently match the chosen filters so you know whether the target is reachable, and note it when fewer tracks match than requested.
- Pass the chosen value through as the existing `limit` argument.

## Technical notes

- `src/lib/playlists.server.ts` — rework `filterAccessiblePlaylists` to fail-open, take a status-aware predicate, and lower concurrency.
- `src/lib/spotify.server.ts` — ensure request errors carry the HTTP status so the filter can distinguish 403/404 from 429/5xx.
- `src/lib/playlists.functions.ts` — skip probes for owned playlists; return a flag when the filter removed everything.
- `src/routes/_authenticated/playlists.tsx` — retry-aware empty state, and a track-count control wired into the `limit` field of `buildFocusedPlaylist`.
