# Build the playlist inside the app

Today the mix builder is blind: you set filters, hit create, and Spotify decides which tracks land in the playlist. This changes it so the whole playlist is assembled on the page — you see every matching song with its analysis, tick the ones you want, drag them into the order you like, and only then push it to Spotify.

## What you'll see

1. **Preview matches** — under the filter controls, a "Matching tracks" list appears with each candidate song: artwork, title, artist, and its measured tempo, key, energy and danceability.
2. **Pick songs** — every row has a checkbox, plus "Select all" / "Clear" and a live "24 of 62 selected" counter. Selection persists while you tweak filters (tracks that stop matching drop out).
3. **Order them** — selected songs move into an ordered tracklist you can reorder by dragging, with up/down buttons as a keyboard-friendly fallback, and a remove (x) on each row. Quick sorts: by tempo, by energy, or shuffle.
4. **Create in Spotify** — the button now reads "Create playlist with N tracks" and sends exactly your list, in your order. Success toast links to the playlist as it does today.

The existing filter sliders, track-count presets, and match counter stay; the count preset becomes the cap on how many candidates get previewed.

## Technical notes

- New server function `previewFocusedMatches` in `src/lib/playlists.functions.ts`: same filter validator as `countFocusedMatches`, but returns up to ~200 rows of `{ trackId, uri, name, artistName, albumImage, tempo, energy, danceability, songKey }` joined from `tracks` + `track_enrichment` by ISRC, reusing `matchesAudioProfile`.
- `buildFocusedPlaylist` gains an optional `uris: string[]` input (ordered, max 100). When present it skips the filter query entirely and creates the playlist from that exact list; the current filter-driven path stays as fallback. Continues using `POST /me/playlists` and `/playlists/{id}/items` and the existing `BuildPlaylistResult` union with the real Spotify error message.
- UI work in `src/routes/_authenticated/playlists.tsx`: a `useQuery` for the preview keyed on the filter values, local `selectedIds` + `order` state, and a reorder list. Drag-and-drop via native HTML5 drag events on the ordered rows (no new dependency); up/down buttons for accessibility.
- Ordering and selection are client-side only — nothing new is stored in the database.

## Verification

- Filters produce a visible candidate list with per-track analysis values.
- Selecting/deselecting and reordering updates the "Create playlist with N tracks" button.
- The created Spotify playlist contains exactly the selected songs in the chosen order.
