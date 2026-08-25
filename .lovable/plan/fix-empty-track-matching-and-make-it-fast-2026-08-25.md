# Fix empty track matching and make it fast

## What's happening

The mix builder shows "Match count unavailable right now" and "No measured tracks match" — so nothing can be selected. The data is fine: 19,784 tracks have an ISRC and 19,774 of them join to measured tempo/energy/danceability rows.

There are two problems, and the first one alone breaks matching outright:

**1. The matching code crashes.** In `src/lib/playlists.functions.ts`, three handlers (`countFocusedMatches`, `previewFocusedMatches`, and the filter path of `buildFocusedPlaylist`) reference `supabaseAdmin` without importing it inside the handler — it's a `Cannot find name 'supabaseAdmin'` error at lines 293, 425 and 700. Every enrichment lookup throws, so zero tracks ever match. Two related type errors sit in the same file (key normalization at line 29, and a nullable track id at line 738).

**2. Matching is architecturally slow.** Both the counter and the preview:

1. download the whole `tracks` table (20k rows, page by page),
2. fire ~66 sequential follow-up queries pulling enrichment in 300-ISRC chunks,
3. filter in JavaScript.

Two of those run in parallel on every filter change. The same work as a single database join returns in ~2.5 ms.


## Plan

1. Fix the broken build in `src/lib/playlists.functions.ts`: import the admin client inside each handler that uses it, and clear the two type errors (key lookup and nullable track id).

2. Replace the fetch-everything approach with one database query that joins `tracks` to `track_enrichment` and applies the tempo / energy / danceability / key filters in SQL, returning only the rows needed:
   - preview: matching rows capped at the preview limit, plus a total count
   - counter: a count-only query (no rows transferred)
3. Collapse the two round trips into one: the preview response already knows the total, so the separate count call goes away and the "N tracks match" line reads from the preview result. One request per filter change instead of two.
4. Keep the tempo/energy/dance range semantics identical, including "filter off = accept tracks with no measurement", so results match today's intent.
5. Debounce filter-slider changes (~250 ms) so dragging a slider doesn't fire a request per pixel, and keep the previous list visible while the next one loads instead of blanking to the empty state.
6. Improve the empty state: distinguish "no tracks matched these filters" from "the match lookup failed" and offer a retry in the failure case, so this can't silently look like zero matches again.

## Technical notes

- `src/lib/playlists.functions.ts`: drop `fetchAllMeasuredTracks` from the matching path. Add a Postgres function (via migration) `match_focused_tracks(filters..., limit)` returning the candidate rows plus a total count, and call it with `supabaseAdmin.rpc(...)`. `matchesAudioProfile` stays exported for the analysis path and tests.
- `buildFocusedPlaylist`'s filter-driven fallback path uses the same RPC so the created playlist and the previewed list can't diverge.
- Add an index on `track_enrichment (tempo, energy, danceability)` if the plan shows a benefit at scale; the join already uses `idx_tracks_isrc`.
- `src/routes/_authenticated/playlists.tsx`: remove the `countFocusedMatches` query, read `total` from the preview query, add `placeholderData: keepPreviousData`, and debounce the filter state feeding the query key.

## Verification

- The Matching tracks panel lists candidates with tempo/energy/dance values and the counter shows a non-zero total.
- Selecting, ordering and creating a playlist still works end to end.
- Moving a slider updates the list in well under a second.
