# Make Spotify polling run automatically every hour

## What's actually wrong

Automatic polling is already scheduled — a background job fires every 5 minutes — but every call is failing. I checked the job history and the HTTP responses it gets back: each one returns **404 Not Found** (an HTML page, not the app's endpoint).

The reason: the scheduled jobs call the **published** app URL (`project--...lovable.app`), and this project has never been published. Nothing is served there, so the poll never runs. That's why plays only appear when you press "Poll now" from the Data page.

## Fix

1. Point the three scheduled jobs at a URL that actually serves the app.
   - Preferred: **publish the app**, which makes the existing production URL live. This is the durable option.
   - Otherwise: repoint the jobs at the preview URL (`project--...-dev.lovable.app`), which serves the latest preview build.
2. Change the Spotify poll schedule from every 5 minutes to **every hour** (`0 * * * *`), as requested.
3. Leave the import job (every 2 min) and enrichment job (every 5 min) on their current cadence, just fixed to the working URL.
4. Verify: after rescheduling, re-check the job run log and confirm responses come back `200` with a JSON body instead of `404`, and that the Data page shows a fresh "last poll" timestamp without pressing the button.

## Technical detail

- Jobs `soundmetrics-poll`, `soundmetrics-import`, `soundmetrics-enrich` in `cron.job` are rescheduled with `cron.schedule(...)` using the corrected `net.http_post` URL and the anon key `apikey` header (unchanged auth pattern, matching `src/lib/cron-auth.ts`).
- No application code changes needed; the hook routes under `src/routes/api/public/hooks/` are correct as written.
- Note on hourly polling: Spotify's recently-played endpoint returns the last 50 tracks. An hour of heavy listening rarely exceeds 50 plays, so an hourly cadence is safe, but 15 minutes would be safer against gaps if you listen a lot.
