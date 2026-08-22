# Always-on analysis and polling

No start/stop control anywhere. Work continues on its own — some of it server-side even when no browser is open.

## What runs where

| Job | Runs while app is closed? |
| --- | --- |
| Poll recently played from Spotify | Yes — server-side cron |
| Apple lookup / metadata enrichment | Yes — server-side cron (already every 5 min) |
| Import processing | Yes — server-side cron (already every 2 min) |
| Preview clip audio analysis (tempo/key) | No — needs the browser's audio decoder |

Apple's preview clips are AAC and are decoded with the browser audio engine plus a WebAssembly analyzer. The server runtime has no audio decoder, so that one lane can only progress while a tab is open. Everything else moves without you.

## Changes

### 1. Faster server-side polling (works with the app closed)
- The `poll` cron job currently runs hourly. Move it to every 5 minutes so recent plays keep arriving even when nobody is on the site.
- Spotify only returns the last 50 plays, so a 5-minute cadence also reduces the chance of missing plays on heavy listening days.

### 2. Background analysis while a tab is open — no buttons
- One shared background worker starts when you're signed in (mounted in the authenticated layout), replacing the tiny 3–5 clip bursts on Overview and Explore.
- It loops continuously: fetch a small batch, analyze, save, repeat; when the queue empties it idles and re-checks every couple of minutes so newly imported tracks get picked up.
- Network failures are retried on a later pass instead of being dropped for the session; a failure never stops the loop.
- Per-page analysis kicks on Overview and Explore are removed. Track detail keeps its single-track analyze path.

### 3. Recent-play polling also runs in the open tab
- The same worker triggers a poll every 2 minutes while the tab is visible (pauses when hidden, polls immediately on return), on top of the cron job.

### 4. Visible progress, nothing to press
- Data page shows live counts: remaining in the queue, analyzed this session, last poll time — no start/stop UI.
- Coverage numbers refresh as work completes so the queued count visibly ticks down.

## Technical notes
- New `src/components/background-worker.tsx` mounted in `src/routes/_authenticated/route.tsx`; uses `useAudioAnalysis` in continuous mode plus `runPipelineStep({ step: "poll" })` on an interval, with a single-flight guard so route changes don't start a second loop.
- React context exposes `{ analyzed, failed, remaining, status, lastPollAt }` for `data.tsx` to render.
- Batch size 5–10 with a short pause between batches; invalidate the `getAudioCoverage` query after each batch.
- Cron change applied with `cron.alter_job` on `soundmetrics-poll` → `*/5 * * * *` (existing `soundmetrics-audio`, `soundmetrics-enrich`, `soundmetrics-import` jobs stay as-is).
