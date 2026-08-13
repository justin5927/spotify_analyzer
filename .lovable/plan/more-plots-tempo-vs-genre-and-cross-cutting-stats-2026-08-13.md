# More plots: tempo vs genre and cross-cutting stats

Add an "Explore" section that plots your audio features (tempo, energy, danceability, loudness, key) against genre, time, and artist — plus controls to switch dimensions so you can slice the data yourself.

## New charts

On Patterns (extended) and a new **Explore** page:

1. **Tempo by genre** — horizontal box-style bars showing each genre's median BPM with a low/high spread, sorted by median. Answers "which of my genres run fast?"
2. **Genre x tempo band heatmap** — genres on one axis, 10 BPM bands on the other, cell shade = plays.
3. **Energy vs tempo scatter** — one dot per track, dot size = play count, colour = top genre. Hover for track name.
4. **Feature radar per genre** — energy, danceability, brightness, loudness normalised 0-1, one shape per selected genre (pick up to 3 to compare).
5. **Tempo over time** — average BPM of what you played, per month, so you can see drift across years.
6. **Energy / tempo by day of week** — small multiples next to the existing hour chart.
7. **Key distribution** — circle-of-fifths style bar count of musical keys, with major/minor split.

An **Explore** page ties it together: pick a metric (tempo, energy, danceability, loudness, brightness), pick a grouping (genre, artist, decade, hour, day of week), and get one chart plus a sortable table underneath. Range picker applies throughout.

## Coverage caveat

Tempo and key currently exist for a very small number of tracks; energy and danceability come from browser preview analysis, which has only just started. Every new chart will show an explicit "measured on N of M played tracks" line and an empty state until enough tracks are analysed, so a sparse chart is never mistaken for a wrong one. To speed this up, the plan also raises the background lookup batch size and lets the Explore page trickle-analyse previews while you browse it.

## Technical notes

- Migration adds report functions: `stats_feature_by_genre` (median/p25/p75 per genre per metric), `stats_genre_tempo_matrix`, `stats_feature_scatter` (track-level tempo/energy/plays/genre), `stats_feature_timeline` (avg metric per month bucket), `stats_feature_by_dow`, `stats_key_distribution`, and a generic `stats_feature_breakdown(p_metric, p_group)` backing the Explore controls. All `SECURITY INVOKER`, scoped by `auth.uid()`, granted to `authenticated` only — matching the existing stats functions.
- Genre per play resolves from `track_enrichment.apple_genre_names[1]`, falling back to `artists.genres[1]`, same rule the existing genre report uses.
- `src/lib/stats.functions.ts` gains `getFeatureExplorer` (metric + group + range params) and extends `getDashboard` with the new report payloads.
- `src/components/charts.tsx` gains `FeatureRangeBars`, `GenreTempoMatrix`, `FeatureScatter`, `GenreRadar`, `FeatureTimeline`, and `KeyDistribution`, all Recharts, all using existing design tokens.
- New route `src/routes/_authenticated/explore.tsx` with its own head metadata, added to the nav in `app-shell.tsx`.
- Background audio batch size raised in `src/lib/pipeline.server.ts`; Explore mounts the existing `useAudioAnalysis` trickle.
