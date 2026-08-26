# Rework the playlist builder around your own library

Today the builder pulls from the whole shared track catalog (every track any user has ever enriched), shows a default list of 200 songs before you've chosen anything, guesses the slider ranges from whatever happened to load, keeps the song/artist search away from the build area, and opens Spotify in a new tab when the playlist is created.

## What changes

1. **Your library only** — candidates come from tracks you have actually played (your `plays` history) that have measured tempo/energy/danceability, instead of the global catalog.

2. **Nothing shows until you filter** — the Matching tracks panel starts with a prompt ("Set a filter to see matching songs"). Turning on tempo, energy, danceability or key — or picking a seed song — is what triggers the search. No random starter list.

3. **Static, typed min/max** — each filter's bounds are fixed to 0 → the highest value in your library (e.g. tempo 0–208, energy 0–1, danceability 0–1), computed once. Min and max become free-form number inputs you can type into, clamped to that range, with min never crossing max.

4. **Search moved into the build area** — one search box in the builder finds a song or artist in your library. Selecting a result makes it the seed: the builder shows its tempo/key/energy/danceability and lists similar tracks from your library, ranked by closeness. You can then loosen or tighten any filter from the seed's values, or clear the seed to go back to plain filtering.

5. **Created in place** — after creating the playlist you stay on the page. A success card appears in the builder with the playlist name, track count and a "Open in Spotify" link you choose to click; no automatic new tab.

## Technical notes

- New migration replacing `match_focused_tracks` with a user-scoped version (`p_user_id`, joined through `plays` on `track_id` and de-duplicated), plus a new `library_feature_bounds(p_user_id)` returning max tempo/energy/danceability and measured-track count. Both `SECURITY DEFINER` with `auth.uid()` passed from the server function; grants to `authenticated`.
- `src/lib/playlists.functions.ts`: `previewFocusedMatches` and `buildFocusedPlaylist`'s filter path call the user-scoped RPC with `context.userId`; add `getLibraryBounds` server fn; add optional `seedTrackId` to the preview validator so the server can rank by distance to the seed's features. `countFocusedMatches` follows the same scoping.
- `src/routes/_authenticated/playlists.tsx`: replace the auto-derived `numericRanges` + `initializedRangeDefaults` effect with bounds from the new server fn; swap slider-driven min/max for clamped numeric `Input`s; gate the preview query on `anyFilterActive || seedTrackId`; move the song/artist search into the builder column and turn it into a seed picker; replace `window.open(result.url)` with an in-panel result card.
- Existing selection, drag-reorder, sort and Spotify creation flow stay as they are.

## Verification

- With no filters set, the builder shows a prompt and issues no match request.
- Filter inputs reject values outside 0–library max and can be typed directly.
- Every listed candidate is a track present in your own listening history.
- Searching an artist/song surfaces that track and similar-profile tracks around it.
- Creating a playlist shows the result inline; the page does not navigate away.
