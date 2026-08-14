# Fix "Lifetime" on Explore showing "Not enough measured tracks"

## What's actually happening

Lifetime isn't broken — it's slow, and the page lies while it waits.

Measured on the live app signed in as your account:

- The Explore page fires two data requests. On Lifetime they take **~8 seconds** (141,220 plays, back to 2012); coverage numbers and charts only appear after ~10s.
- While those requests are in flight, Explore does **not** show a loading skeleton. Each chart receives an empty array and renders its empty state — "Not enough measured tracks", "No measured plays in this range".
- After the wait, the data does arrive and the charts fill in correctly (tempo measured on thousands of tracks, byGenre populated). Shorter ranges return fast enough that you rarely see the empty flash.

So the message is a loading state misreported as "no data".

## Fix

1. **Show loading, not emptiness.** On Explore, while the reports/explorer queries are pending, render skeletons for the coverage strip, charts and the breakdown table (same pattern already used on Patterns and Library). Only fall through to the "Not enough measured tracks" empty states once a query has actually resolved with no rows.
2. **Keep the previous range's data visible during a refetch** so switching to Lifetime dims the existing charts instead of blanking them.
3. **Make Lifetime faster.** The two round trips run seven and one RPCs. Reduce the wait by:
   - adding indexes that the lifetime scans currently lack (`plays(user_id, track_id)`, `tracks(isrc)`, `track_enrichment(isrc)` coverage for the repeated joins), then re-checking the query plans;
   - if still slow after indexing, splitting the heavy scatter/matrix reports into their own query so the coverage strip and genre bars paint as soon as their lighter queries land.
4. **Verify**: reload Explore on Lifetime and confirm skeletons appear immediately, the empty-state text never shows while loading, and the charts populate — plus re-measure request time to confirm the indexes helped.

## Technical detail

- `src/routes/_authenticated/explore.tsx`: gate on `reports.isPending` / `explorer.isPending`, add `placeholderData: keepPreviousData` to both `useQuery` calls.
- `src/components/feature-charts.tsx`: empty states stay as-is; they simply stop being reached during loading.
- Indexes added via a migration; no changes to the `stats_feature_*` function bodies unless the plans show a specific rewrite is needed.
