# Fix missing genres (and yes — Spotify already provides them)

## What's actually wrong

Genres are empty for a reason that has nothing to do with Apple Music: **none of your tracks have been enriched at all.**

Checked in the database:
- 67 tracks, all still `metadata_status = pending`, 0 attempts
- 0 artists stored, 0 ISRCs stored, 0 rows in the enrichment table
- The hourly enrichment job runs fine and returns `{"metadata":0,"apple":0}` every time

Root cause: the `tracks`, `artists`, and `track_enrichment` tables have **no table privileges granted to any role** (`service_role` included). The backend's reads/writes against them silently return nothing, so the enrichment step exits immediately, never fetches artist/ISRC data from Spotify, and therefore never has an ISRC to send to Apple. Apple isn't failing — it's never being asked.

## On your question

Yes. Spotify genres are already the primary source: the genre query uses the Spotify artist genres first and only falls back to Apple Music's catalog genres when Spotify has none. Spotify tags genres on the **artist**, not the track, which is why the artist fetch has to succeed first. Apple stays as the fallback for artists Spotify leaves untagged.

## The fix

1. **Migration — grant privileges** on `tracks`, `artists`, and `track_enrichment`:
   - `SELECT` to `authenticated` (and `anon` only where a policy needs it)
   - `ALL` to `service_role` so the pipeline can write
   - Verify RLS policies still cover reads for signed-in users; catalog tables hold no personal data.
2. **Backfill run** — trigger the enrichment endpoint repeatedly until the pending queue drains (50 tracks per batch, so ~2 passes for 67 tracks). This fills artist name, artist genres, album art, duration, and ISRC.
3. **Verify** — confirm artists rows exist with non-empty `genres`, then confirm the Apple step resolves genres for the leftover ISRCs.
4. **Surface failures instead of swallowing them** — the enrichment step currently ignores database errors and returns `0`. Log the error and include it in the endpoint's JSON response so a silent stall like this is visible next time.

## Technical notes

- Files touched: a new SQL migration; `src/lib/pipeline.server.ts` (error surfacing only).
- No UI changes: `patterns.tsx` and the genre breakdown already render correctly once data exists.
- The "Genres appear once Apple Music enrichment has processed your tracks" empty-state copy will be reworded to mention Spotify + Apple, since Spotify is the main source.
