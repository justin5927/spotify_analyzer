# Fix Lifetime returning empty on Overview, Library and Patterns

## What's actually happening

Reproduced signed in as your account on Lifetime:

- Overview shows "No plays in this range" and Library shows "No tracks in this range", even though the header still reads 141,314 plays on record.
- Explore works on Lifetime (it uses the single-pass bundle query added earlier).
- The network requests all return HTTP 200, so nothing looks broken — the data is simply missing.

Cause, confirmed by reading the code and the database:

1. Overview, Library and Patterns all call one server function that fires **nine separate database reports in parallel**, each scanning the full play history. Measured on your data, the overview report alone takes ~1.7s standalone; run nine at once against 141k plays and the heavier ones exceed the database's 8-second statement timeout.
2. That server function **never checks the per-report error field**. A timed-out report is dropped and replaced with an empty list, so the page renders its "no data" empty state instead of an error. Explore does check errors, which is why it behaves differently.
3. `plays` has no index on `(user_id, track_id)`; the lifetime plans fall back to scanning by `track_id` and filtering.

## Fix

1. **Stop silently swallowing failures.** In the dashboard server function, check every report's error and fail loudly, so a slow range surfaces as a retryable error message rather than a fake "no plays in this range".
2. **Make Lifetime fast enough to succeed.** Replace the nine parallel scans with a single-pass bundle database function (same approach that already fixed Explore): aggregate plays per track once in a CTE, then derive overview, top tracks, top artists, top genres, hourly histogram, weekly heatmap, timeline, tempo distribution and energy-by-hour from that one scan.
3. **Add the missing index** on `plays(user_id, track_id)` and re-check the lifetime plan afterwards.
4. **Show loading, not emptiness.** Keep previous-range data on screen during a refetch (`keepPreviousData`) on Overview, Library and Patterns so switching to Lifetime dims rather than blanks the page.
5. **Verify** by loading each tab on Lifetime and confirming real numbers appear (141,314 plays, populated top tracks/artists), and re-measuring the request time.

## Technical detail

- New migration: `stats_dashboard_bundle(p_from, p_to, p_bucket, p_tz)` returning JSON, SECURITY INVOKER, RLS-scoped by `auth.uid()`, plus `CREATE INDEX ... ON public.plays (user_id, track_id)`.
- `src/lib/stats.functions.ts`: `getDashboard` calls the single RPC, throws on `error`, and maps the JSON payload to the existing return shape so no UI component changes shape.
- `src/routes/_authenticated/index.tsx`, `library.tsx`, `patterns.tsx`: add `placeholderData: keepPreviousData` and render the existing error state when the query rejects.
- Old per-report functions stay in place (still used elsewhere / harmless).
