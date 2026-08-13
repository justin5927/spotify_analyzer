# Tempo and audio stats that fill in without the app open

The honest constraint first: Essentia needs decoded audio samples, and the backend runtime has no audio decoder built in. So "analyze previews with Essentia" only runs where a browser is open. To get results that keep arriving while you're away, the work has to come from a source that doesn't require decoding audio on our side.

The plan uses two lanes.

## Lane 1 (primary, fully background): metadata lookup

An hourly job — same style as the polling job already running — walks the unanalyzed tracks and fills in:

- Tempo (BPM)
- Musical key and mode
- A time signature where the source has one

Source: AcousticBrainz, the free open dataset of audio features, looked up through MusicBrainz using the ISRC already stored for each track (with a track + artist name fallback). No API key or cost. Coverage is strong on catalog that's been around a while, thinner on very new or obscure releases; tracks that miss are marked unavailable after a few attempts so the queue drains instead of looping.

This lane needs nothing open, costs nothing per track, and is where tempo and key actually come from day to day.

## Lane 2 (opportunistic): Essentia on previews

Energy, loudness, brightness, and the beat-regularity/danceability proxy have no metadata source — they can only be measured from audio. When the dashboard is open, a browser worker analyzes a few preview clips at a time with Essentia and saves the numbers. It also fills tempo/key for tracks Lane 1 couldn't match, with the analysis source recorded so you can tell measured values from looked-up ones.

If you'd rather skip this lane entirely, the dashboard still gets tempo and key from Lane 1 — you'd just lose the energy/loudness/brightness metrics.

## Worth knowing

A third option exists — running Essentia plus an audio decoder as WebAssembly inside the hourly backend job, which would make everything background. It's plausible but not safe to promise: the backend has hard limits on bundle size and per-request CPU, and decoding plus analyzing 30s of audio is expensive. I'd build lanes 1 and 2 first, then spike this separately and, if it holds up, move lane 2's work into the hourly job with no UI changes.

## Where it shows up

- **Track detail**: tempo, key, and (when analyzed) energy, loudness, brightness — each labeled with its source and confidence.
- **Patterns**: tempo distribution, average tempo over time, energy by hour, key distribution.
- **Library**: sortable tempo/energy columns and filters (e.g. above 120 BPM).
- **Data page**: a coverage line — "tempo known for 812 of 1,204 tracks" — with a manual "run now" button.

## Technical notes

- Migration: extend `track_enrichment` with tempo confidence, energy, loudness, spectral centroid, danceability proxy, `analysis_source`, and analysis status/attempts; add `preview_url` + preview status to `tracks`.
- New backend route `src/routes/api/public/hooks/analyze-audio.ts` plus a `runTempoBatch()` step in `src/lib/pipeline.server.ts`; a new `src/lib/tempo.server.ts` for the GetSongBPM client (rate-limited, batched, attempt-capped).
- Schedule it hourly with pg_cron against the same endpoint pattern as the existing hooks.
- Lane 2: `essentia.js` loaded only inside a dedicated Web Worker (browser-only, never in the server render graph); results saved through a new authenticated server function that validates the payload and upserts by ISRC.
- Apple preview URLs get captured in `src/lib/apple.server.ts` during the existing enrichment pass; if Apple's CDN blocks cross-origin reads, a small backend proxy route streams the clip.
- UI files touched: `data.tsx`, `tracks.$trackId.tsx`, `patterns.tsx`, `library.tsx`.
