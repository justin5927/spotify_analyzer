# Fix: uploaded history files sit in the queue

## What's actually happening

Your uploads did work — the files are in storage and 26 import jobs exist. The problem is how slowly they drain:

- The background worker processes **one file per run**, and the schedule fires every 2 minutes, so 24 remaining files would take roughly an hour before anything shows up.
- I triggered one run manually just now and it imported **331 plays** from a single file, so the parsing itself is healthy.
- Current state: 2 files completed, 24 still queued, 338 imported plays in the database.
- Several of the uploaded files are `Streaming_History_Video_*.json` (podcast/video history). Those contain no music track IDs, so they will complete with 0 rows inserted — expected, not a bug.

## The fix

1. **Drain more per run.** Change the import worker to keep processing jobs in a loop until it hits a row budget or a time budget, instead of stopping after one job. Same for continuing a partially-read large file.
2. **Kick off immediately after upload.** After the Data page registers the uploaded files, call the import step right away so progress starts within seconds instead of waiting for the next scheduled tick.
3. **Progress feedback on the Data page.** Show a queue summary ("3 of 26 files processed, 24 queued") above the job list so it's obvious work is in flight, and keep the existing per-job row counts refreshing.
4. **Label zero-music files clearly.** When a job completes with 0 inserted rows, show "no music plays in this file" instead of a bare 0, so video/podcast exports don't look like failures.
5. **Backfill now.** After the change, run the import step repeatedly until the queue is empty, then confirm the play count and the date range on the dashboard.

## Technical notes

- `processImportBatch()` in `src/lib/pipeline.server.ts` currently selects a single job with `.limit(1).maybeSingle()` and returns. Wrap that in a loop with a cumulative row cap (~40k rows) and an elapsed-time cap (~20s) to stay inside the request budget, returning per-job results.
- `src/routes/api/public/hooks/process-imports.ts` needs no signature change; it just returns the richer result.
- `src/routes/_authenticated/data.tsx`: after `registerImportJob` for all files, call `runPipelineStep({ data: { step: "import" } })`; add the queue summary and the zero-row label in the job list.
- No schema or RLS changes needed.
