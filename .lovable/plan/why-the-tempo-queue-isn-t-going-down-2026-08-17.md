# Why the tempo queue isn't going down

## What the data shows

- Background lookup lane (AcousticBrainz): **finished**. 9,241 recordings resolved, 8,428 marked unavailable, **0 still pending**. It has nothing left to do.
- Everything still in the queue — 8,389 recordings — can only be measured by the in-browser lane from Apple preview clips.
- That lane has produced **zero** results ever: every resolved row has `analysis_source = 'acousticbrainz'`, none from Essentia.

## Root cause

The browser worker crashes on every track. Console on the Data page shows, for each queued item:

```text
[analysis] failed <track name> Error: document is not defined
```

`public/essentia/analyzer.worker.js` loads `essentia-wasm.web.js`, which is the **DOM build** — it reads `document.currentScript` (and `document.title`) to locate its `.wasm` file. Inside a Web Worker there is no `document`, so the module throws before Essentia ever initializes. The hook then records a failed attempt, and after 3 failures a recording is flipped to `unavailable`. So the queue only ever shrinks by turning into dead ends, never into measurements (37 rows already burned through their 3 attempts this way).

## The fix

1. Make the WASM module load in a worker: before `importScripts`, shim the two properties the Emscripten build touches (`self.document = { currentScript: { src: self.location.href }, title: "" }`), and pass an explicit `locateFile` so the runtime resolves `/essentia/essentia-wasm.web.wasm` instead of guessing from `document`. Verify in the preview that one track returns a real BPM before doing anything else.
2. Reset the collateral damage: recordings marked `analysis_status = 'unavailable'` with `analysis_attempts >= 3` that failed only because of this crash go back to `pending` with attempts reset, so they re-enter the queue.
3. Surface the failure instead of silently retrying: if the worker fails to initialize at all (as opposed to one clip failing to decode), stop the batch, show the error in the Data page status line, and do **not** burn an attempt on the remaining tracks.

## Worth knowing

Even fixed, this lane only runs while the Data page is open and you press "Analyze previews" — it needs the browser's audio decoder, so it can't run on a schedule. With ~8.4k recordings left, expect to leave the page running in batches. If you want, a follow-up can make it loop continuously while the page stays open rather than 10 at a time.

## Technical detail

- `public/essentia/analyzer.worker.js` — add the `document` shim + `EssentiaWASM({ locateFile })`, and report an init failure distinctly from a per-clip failure.
- `src/hooks/use-audio-analysis.ts` — abort the batch on worker-init failure without calling `saveAudioAnalysis(..., failed: true)`.
- Data fix (one-off update, not schema): reset `analysis_status`/`analysis_attempts` on the rows stranded by the crash.
