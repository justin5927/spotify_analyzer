# Why tempo lookup only fills a few tracks — and how to speed it up

## What's actually happening

Checked the queue and the job schedule:

- 17,513 tracks still pending, 94 resolved, 51 marked unavailable.
- The background job runs once an hour and processes at most **20 tracks per run**.
- Inside that run it looks up each track one at a time against MusicBrainz with a mandatory ~1.1 second pause between requests (their published rate limit), so a run takes ~25 seconds and stops.

20 tracks per hour against 17.5k pending is roughly **36 days** to drain the queue. Nothing is broken — the throughput is just tiny.

A second, smaller factor: of the tracks that finished, about a third came back with no data (65% hit rate), which is normal for AcousticBrainz — that dataset is thin on newer and obscure releases.

## The fix

**1. Batch the MusicBrainz step instead of one request per track.**
Today: 1 track = 1 request = 1.1s. Instead, query many ISRCs in a single search request (`isrc:A OR isrc:B OR ...`, ~50 per request). That turns 50 requests into 1, so the same one-second rate limit now covers 50 tracks instead of one. Roughly a 50x speedup with no extra load on MusicBrainz.

**2. Raise the per-run batch to what a single run can safely finish.**
With batched lookups, ~300 tracks per run fits comfortably inside the request budget (about 6 MusicBrainz requests + 12 AcousticBrainz bulk requests).

**3. Run the job every 5 minutes instead of hourly**, matching the existing enrichment job.

Combined: ~3,600 tracks/hour instead of 20 — the backlog drains in about **5 hours** rather than 5 weeks.

**4. Write results in bulk.**
The current loop issues one database update per track. Switch to a single upsert per run so the run time is spent on lookups, not round-trips.

**5. Add a progress line on the Data page** so the queue is visible: "tempo known for 94 of 17,658 tracks · ~17,513 queued", updating as it drains.

## Worth knowing

Expect roughly 60-70% of tracks to end with tempo/key; the rest have no AcousticBrainz entry and get marked unavailable after 3 attempts. Those remain candidates for the in-browser preview analysis lane, which measures tempo directly from the audio clip.

## Technical notes

- `src/lib/tempo.server.ts`: add `findRecordingIdsBulk(isrcs)` using a single MusicBrainz `/recording?query=isrc:(...)` search per ~50 ISRCs, returning an ISRC→MBID map; keep the existing per-track name-search fallback only for ISRC-less rows.
- `src/lib/pipeline.server.ts`: `fetchAudioFeatures()` — raise `TEMPO_BATCH` to 300, replace the per-row sleep loop with chunked bulk lookups (1.1s pause between MusicBrainz chunks only), and replace the per-row updates with batched `upsert` calls for both the resolved and the attempt-increment paths.
- Reschedule the `soundmetrics-audio` cron job to `*/5 * * * *` via migration.
- `src/routes/_authenticated/data.tsx`: extend the existing audio-features panel with a queued/pending count from `getAudioCoverage`.
