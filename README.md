# Your Music Story

Build a music analytics dashboard called "SoundMetrics" that tracks a single user's Spotify listening history over time, backfills it with their official Spotify data export, and enriches it with tempo/genre data from Apple Music's catalog — visualized across multiple timelines. This is a solo/single-user build for now (no multi-user auth isolation needed yet).

═══════════════════════════════════════

AUTH

═══════════════════════════════════════

- Spotify: OAuth 2.0 Authorization Code flow with PKCE. Scopes: user-read-recently-played, user-top-read, user-read-private, user-read-email. Redirect URI must use 127.0.0.1 (not localhost, per Spotify's current requirements). Store access + refresh tokens in Supabase, encrypted, with automatic refresh handling.

- Apple Music: MusicKit JS used only for catalog/enrichment lookups, not user login — developer token signed with Team ID / Key ID / .p8 private key (ES256 JWT, valid up to 6 months). No Apple user auth needed since we only query Apple's public catalog by ISRC.

═══════════════════════════════════════

DATA COLLECTION — THREE SOURCES FEEDING ONE HISTORY TABLE

═══════════════════════════════════════

1. LIVE POLLING (builds history going forward)

   - Supabase scheduled Edge Function (cron, every 15–20 min) calls Spotify's GET /me/player/recently-played (limit=50, using the `after` cursor from the last successful poll to avoid gaps/duplicates)

   - Each play upserts into a `plays` table: { track_id, played_at (from Spotify's played_at field), source: 'spotify_live' }

   - Deduplicate on (track_id, played_at) so overlapping poll windows don't double-count

2. EXTENDED STREAMING HISTORY IMPORT (backfills lifetime data instantly)

   - File upload flow for the JSON files from Spotify's "Extended Streaming History" data request (requested from Spotify's privacy page, arrives as a zip of files like Streaming_History_Audio_2019-2021.json)

   - Parse each file: fields include ts (timestamp), master_metadata_track_name, master_metadata_album_artist_name, master_metadata_album_album_name, ms_played, spotify_track_uri

   - Upsert into the same `plays` table with source: 'spotify_import', deduped against live-polled data by matching track + timestamp

   - Show import progress (these files can be large — years of history, possibly 10k+ entries); process in batches, don't block the UI

3. TEMPO/GENRE ENRICHMENT (Apple Music catalog, resolved via ISRC)

   - For each unique track in `plays`, fetch its ISRC from Spotify's track object (GET /tracks/{id}, external_ids.isrc)

   - Look up that ISRC in Apple's public catalog: GET /v1/catalog/us/songs?filter[isrc]={isrc} using the developer token

   - Cache results in a `track_enrichment` table: { isrc, tempo, key, time_signature, apple_genre_names }

   - If no ISRC match exists in Apple's catalog, mark tempo as unavailable — don't block the rest of the pipeline

   - Genre: Spotify's artist genres (GET /artists/{id}) as primary source, Apple's genreNames as fallback

═══════════════════════════════════════

CORE VIEWS

═══════════════════════════════════════

1. TIMELINE SELECTOR: Recent (last 50 live) / Week / Month / Quarter / Year / Lifetime

   - All ranges filter the unified `plays` table by played_at — real date-range filters, not Spotify's vague short/medium/long_term buckets

   - Show a "coverage" indicator (e.g., "History available from March 2019") once import data is processed

2. TOP TRACKS / TOP ARTISTS / TOP GENRES — for the selected timeline, aggregate from `plays` joined to track/artist/genre metadata, ranked by play count (and by ms_played where available from import data)

3. LISTENING BY TIME OF DAY — heatmap or radial chart bucketing played_at by hour (0–23), filterable by the same timeline selector

4. GENRE vs. TEMPO scatter/grouped bar — average BPM (from Apple enrichment) per genre (from Spotify artist genres), across the selected timeline. Tracks without resolved tempo are excluded from this chart only, but still appear everywhere else.

5. TRACK DETAIL VIEW — play count over time, genre, tempo/key (if resolved), and which source(s) captured it (live vs. import)

═══════════════════════════════════════

TECH

═══════════════════════════════════════

- React + Tailwind frontend, charts via Recharts

- Supabase: Postgres for `plays` / `track_enrichment` / `import_jobs` tables, Edge Functions for the cron poller, Storage for temporarily holding uploaded export files during parsing

- Background job pattern for both the import parser and enrichment lookups — neither runs synchronously in a request; show status ("processing", "N of M tracks enriched") in the UI

═══════════════════════════════════════

EDGE CASES

═══════════════════════════════════════

- No Extended Streaming History import yet — timelines beyond "Recent" show an empty state prompting upload or wait-for-live-data

- Import overlaps with already-polled live data — dedupe on track + timestamp, prefer import's ms_played detail when both exist

- Spotify token expires mid-poll — refresh automatically, skip that cycle silently on failure rather than erroring loudly

- Track has no ISRC or no Apple catalog match — tempo shows "unavailable," track still appears everywhere else

- Extended Streaming History files are large — parse in chunks, don't load the whole zip into memory at once

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://tempo-tapestry-tracker.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bfc8631d-0190-4537-8bc6-afb57a298576).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
