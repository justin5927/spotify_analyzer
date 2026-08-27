# Freeform typing in the playlist builder filters

Make the tempo, energy, danceability, loudness and brightness fields behave like normal text boxes while you type, instead of fighting each keystroke.

## What changes

- You can clear a field, type a decimal point, or type a leading minus without the box snapping back to a number.
- Values are only interpreted when you finish (leave the field or press Enter). An empty field falls back to that filter's default bound rather than showing an error.
- Out-of-range entries are corrected on blur to the nearest allowed value, with a short hint under the field explaining the correction, rather than blocking the search or throwing an error.
- Searching stays debounced, so nothing runs mid-typing; the match count refreshes once the value settles.
- No change to which filters exist, the On/Off toggles, the key picker, seed search, selection, ordering, or playlist creation.

## Technical notes

- In `src/routes/_authenticated/playlists.tsx`, hold each numeric filter as a string draft alongside the committed number, so intermediate states (`""`, `"1."`, `"-"`) render as typed.
- Commit on blur and Enter: parse the draft, clamp it to the field's range, write the number to state, and re-sync the draft to the clamped value.
- Keep the existing clamp in `effectiveFilters` as the final safety net for the server validator ranges (tempo 0-300, energy/danceability 0-1, loudness -80-0, brightness 0-20000).
- Replace the current "Invalid" error text with a non-blocking corrected-value hint.
- No database, RPC, or server-function changes.
