# Make the audio coverage numbers tell the truth

## What the data actually shows

Current counts in your database:

- Tracks with a preview clip: 19,645 rows — but only 17,660 distinct recordings (some recordings exist under several track ids, so the same song is counted twice).
- Tempo known: 9,241 — all of it from the background lookup (AcousticBrainz).
- Tempo queued: 0.
- Still to be measured in the browser: 8,405, and 9,060 of the unmeasured rows do have a preview clip available.

So "Tempo queued: 0" is wrong in spirit. The background lookup gave up on those 8,417 recordings (marked unavailable), so they fall out of the queued count — but the browser lane can still measure tempo from their preview clips, and it does exactly that when a preview yields a result. They are pending work, not dead ends.

## The change

Rework the coverage panel so the three numbers add up the way you'd expect:

1. **Previews found** counts distinct recordings, not duplicate track rows — so it lines up with the tempo numbers instead of overshooting by ~2,000.
2. **Tempo queued** counts every recording that can still gain a tempo:
   - background lookup still pending and under its retry cap, plus
   - browser analysis still pending, under its retry cap, and a preview clip on file.
   With today's data that reads roughly 9,060 instead of 0.
3. The summary line becomes "Tempo known for X of Y recordings — Z still queued (N of them from preview clips)", plus a note that recordings with no preview and no lookup result are out of reach for now.
4. Add a fourth small metric, **No source**, for recordings with neither a lookup result nor a preview — so the gap between "previews found" and "tempo known + queued" is visible rather than unexplained.

## Technical detail

- `src/lib/audio-analysis.functions.ts` — `getAudioCoverage`: count previews over distinct ISRCs joined to `track_enrichment` rather than `tracks.preview_status`; compute `tempoQueued` as the union of (`tempo_status = 'pending' AND attempts < 3`) and (`tempo IS NULL AND analysis_status = 'pending' AND analysis_attempts < 3 AND preview_url IS NOT NULL`); return an extra `noSource` count. These need a join/OR that PostgREST can't express cleanly, so add a small `SECURITY INVOKER` SQL function `stats_audio_coverage()` (granted to `authenticated`) returning one row of counts, and call it via `supabase.rpc`.
- `src/routes/_authenticated/data.tsx` — update the metric tiles and the summary sentence to the wording above.

No change to how tempo is fetched or measured; this is a reporting fix only.
