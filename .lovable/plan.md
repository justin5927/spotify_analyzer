# Always-on analysis and polling

No start/stop control anywhere. While the app is open, it quietly keeps working through the recording queue and keeps pulling in recently played tracks.

## What changes

### 1. Background analysis runs by itself
- A single background worker starts once when you're signed in (mounted in the authenticated layout), instead of tiny 3–5 clip bursts on Overview and Explore.
- It loops continuously: fetch a small batch, analyze, save, repeat. When the queue is empty it idles and re-checks every couple of minutes, so newly imported tracks get picked up automatically.
- Clips that fail for network reasons are retried on a later pass instead of being deferred forever for the session.
- Failures never stop the loop; a broken analyzer pauses and retries with backoff.
- The per-page `useAudioAnalysis({ limit: 3 })` kicks on Overview and Explore are removed (the shared worker covers them). Track detail keeps its single-track "analyze this one" path.

### 2. Recent-play polling keeps running
- The same background worker polls Spotify for recently played tracks every 2 minutes while a tab is open, on top of the existing hourly cron job.
- Polling pauses while the tab is hidden and resumes (with an immediate poll) when you come back.

### 3. Progress you can see, nothing to press
- Data page shows live counts: remaining in the queue, analyzed this session, and last poll time — no buttons.
- Coverage/queued numbers refresh as work completes, so the queued count visibly ticks down.

## Technical notes
- New `src/components/background-worker.tsx` (or a context provider) mounted in `src/routes/_authenticated/route.tsx`; uses `useAudioAnalysis` in continuous mode plus `runPipelineStep({ step: "poll" })` on an interval.
- Shared React context exposes `{ analyzed, failed, remaining, status, lastPollAt }` so `data.tsx` can render progress without owning the loop.
- Batch size stays small (5–10) with a short pause between batches to avoid saturating the browser or the API; single-flight guard so only one loop runs even with route changes.
- On completion of each batch, invalidate the `getAudioCoverage` query key.
