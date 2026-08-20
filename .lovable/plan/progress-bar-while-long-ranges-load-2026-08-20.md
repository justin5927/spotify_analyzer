# Progress bar while long ranges load

Today every page swaps in grey skeleton blocks while a range loads. On 90d/1y/Lifetime that wait can be several seconds with no sign of progress. Add a real progress indicator on top of the existing skeletons.

## What you'll see

- A thin progress bar pinned just under the page header (next to the range picker) whenever a range query is loading.
- It fills based on an expected duration for the selected range (short ranges finish almost instantly; Lifetime is given the longest budget), eases toward ~90% and holds there, then snaps to 100% and fades out when the data arrives.
- Below the bar, a small line of text: "Loading Lifetime — scanning your full history, this can take a few seconds." Shorter ranges get a simpler "Loading 30 days…".
- Elapsed seconds counter appears once a load passes ~3s, so a slow load never looks frozen.
- Existing skeletons stay underneath, so layout doesn't jump.

Applies to Overview, Library, Patterns, and Explore (both the reports and the breakdown table), and it also shows during a refetch when switching ranges, not just first load.

## Technical detail

- New `src/components/range-progress.tsx`: `<RangeProgress active range />` built on the existing `@/components/ui/progress`, with a per-range expected-duration map (e.g. 24h/7d 600ms, 30d 900ms, 90d 1.5s, 365d 3s, lifetime 8s) and an interval that advances an eased value capped at 90%.
- Duration map lives beside `RANGE_OPTIONS` in `src/lib/ranges.ts` as `RANGE_EXPECTED_MS` so labels and budgets stay together.
- Each route renders it with `active={query.isPending || query.isFetching}` right under its header block; no data-fetching or server changes.
