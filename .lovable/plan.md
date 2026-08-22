# Why the audio queue stalls — and how to make it drain

## What the data shows

Queried the enrichment table just now:

- 10,340 recordings have tempo; 1,050 of those came from in-browser preview analysis (so that lane works).
- 7,399 recordings are still `pending` — none of them are stuck at the 3-attempt cap, and 7,383 of them have a preview clip on file, so they are all reachable.
- The background lookup lane has nothing pending; every remaining item can only be measured in the browser.

## Why the number barely moves

The browser lane only runs in tiny opportunistic bursts:

- Overview page: analyzes **3** clips, once, 4 seconds after the page loads.
- Explore page: analyzes **5** on load, or **10** per click of "Analyze more previews".
- The hook supports a `continuous` loop, but nothing passes it — every run stops after one batch.
- The Data page — the page that *displays* "queued" — never starts the analyzer at all, and its coverage number is fetched once and never refreshed, so it looks frozen even when work happens elsewhere.

At ~5 clips per page visit against 7,383 remaining, the counter effectively never moves.

## The change

1. **Add a real control on the Data page**: a "Analyze previews" / "Stop" button next to the queued metric that runs the analyzer in continuous mode, plus the live status line ("Analyzing X…", counts of analyzed/failed).
2. **Use the continuous loop**: the run keeps pulling batches until the queue is empty, the user stops, or the page is closed — instead of stopping after one batch.
3. **Live counter**: refresh the coverage numbers as tracks complete (invalidate the coverage query every batch), so "queued" visibly ticks down.
4. **Progress feedback**: show analyzed-this-session and an estimate of remaining, and keep the existing per-clip retry/deferral behaviour untouched.
5. Leave the small opportunistic runs on Overview/Explore as they are.

## Worth knowing

Analysis needs the browser's audio decoder, so it can't run on a schedule — it only progresses while a SoundMetrics tab is open and running. Expect roughly a few clips per second of wall time; draining ~7.4k will mean leaving the Data page open for a while. Closing the tab pauses, it doesn't lose progress.

## Technical detail

- `src/routes/_authenticated/data.tsx`: wire `useAudioAnalysis`, add start/stop button and status text next to the audio metric; invalidate `["audio-coverage"]` on progress and on completion.
- `src/hooks/use-audio-analysis.ts`: pass `continuous: true` from the new control; add an `onProgress` callback (or expose the analyzed counter as the trigger) so the coverage query can refresh mid-run. No change to retry, deferral, or save logic.
