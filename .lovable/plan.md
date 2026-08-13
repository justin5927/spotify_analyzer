# Audio analysis from Apple Music preview clips (Essentia)

Yes — Essentia works here, with one constraint: it has to run in the browser, not the backend. Essentia.js is a WebAssembly build and needs decoded audio samples; the backend runtime has no audio decoder, while the browser's audio engine decodes Apple's 30-second AAC previews natively. So the app fetches the preview, decodes it, runs Essentia on the samples, and saves only the resulting numbers.

## What gets extracted

Per track, from the 30s preview:

- Tempo (BPM) plus a confidence value — Essentia `RhythmExtractor2013`
- Musical key and scale (e.g. F# minor) with strength — `KeyExtractor`
- Energy and loudness — integrated loudness and dynamic range
- Brightness (spectral centroid) and beat regularity, used as a danceability-style vibe score

Honest caveats: a preview is a 30s excerpt, so metrics describe that section, not the whole song. Tempo can land on half or double the true value on sparse or rubato music; confidence values are stored so low-confidence results can be flagged in the UI rather than shown as fact.

## How it runs

1. **Preview URLs** — Apple's catalog responses already include preview links; the enrichment step starts saving them alongside artwork and ISRC. Tracks without a preview are marked unavailable and skipped.
2. **Background trickle** — while the dashboard is open, a browser worker picks up a few unanalyzed tracks at a time, analyzes them off the main thread, and saves results. Progress is visible on the Data page ("312 of 1,204 tracks analyzed") with pause/resume.
3. **Manual analyze** — a button on a track's detail page analyzes that one track immediately, and a "Analyze now" control on the Data page runs a larger foreground batch.

## Where it shows up

- **Track detail**: tempo, key, energy, loudness, brightness, each with a confidence indicator and a note that it is measured from the preview.
- **Patterns**: tempo distribution histogram, average tempo over time, energy-by-hour (does listening get more energetic at night), and a key distribution.
- **Library**: sortable tempo and energy columns, plus filters (e.g. tracks above 120 BPM).

## Technical notes

- Add `essentia.js` and run it inside a dedicated Web Worker; the module is browser-only and must never enter the server render graph (dynamic import from the worker only).
- Preview fetch happens client-side; if Apple's CDN rejects cross-origin reads, a small backend proxy route streams the clip instead. This gets verified early since it decides the shape of step 2.
- Schema: extend `track_enrichment` (already has `tempo`, `song_key`, `time_signature`) with confidence, energy, loudness, spectral centroid, danceability proxy, analysis status/attempts, and analysis source; add `preview_url` and preview status to `tracks`.
- Writes go through a new authenticated server function that validates the payload and upserts by ISRC — the browser never writes to the catalog tables directly.
- Files touched: `src/lib/apple.server.ts` (capture preview URLs), `src/lib/pipeline.server.ts` (store them), new `src/lib/audio-analysis.functions.ts` + worker module, `src/routes/_authenticated/data.tsx`, `tracks.$trackId.tsx`, `patterns.tsx`, `library.tsx`, and one migration.
- Cost: zero external API spend; analysis is CPU on the user's machine, roughly 1-2s per track.
