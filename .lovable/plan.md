# Get past the 25-user Spotify cap: bring-your-own Spotify app

## The situation

Your Spotify app is in Development Mode, so Spotify only lets 25 named accounts use it. That cap belongs to the app, not to SoundMetrics — the way around it without waiting on Spotify's review is to let each friend use *their own* free Spotify developer app. Everyone then sits inside their own 25-user allowance, so there is no practical limit on how many friends can join, and everyone still gets full live polling, playlists and analysis.

The cost is a one-time ~3 minute setup per person, which the app will walk them through on the sign-up screen before they connect Spotify.

## The new sign-up flow

Landing screen keeps the same pitch, but the sign-in area becomes a two-step flow:

```text
Step 1  Choose how to connect
        ( ) I was given access to the SoundMetrics app   <- the 25 slots
        ( ) Use my own Spotify app (no waiting)          <- unlimited

Step 2  [only for "my own"] Guided setup
        1. Open the Spotify Developer Dashboard -> Create app
        2. Name it anything, e.g. "My SoundMetrics"
        3. Redirect URI -> copy this exact value:  [ https://.../auth ] (copy button)
        4. Check "Web API", save
        5. Paste your Client ID here:  [_______________]  (Continue with Spotify)
```

The Client ID is safe to paste — the flow uses PKCE, so no client secret is ever needed or asked for.

After that, sign-in continues exactly as it does today: Spotify consent, account created, history starts collecting.

Returning users don't see any of this. Their choice is remembered with their account, and the Data page gains a small "Spotify app: your own app / shared app" line with a way to switch or re-enter a Client ID if they ever delete their developer app.

## Guardrails

- If they paste a Client ID that isn't valid, Spotify's own error is caught and shown as: "Spotify didn't recognize that Client ID — check you copied it from your app's settings."
- If they forgot the redirect URI step, the resulting "redirect_uri not matching" error is translated into a reminder showing the exact URI to add.
- Nothing changes for the friends already using your 25 slots.

## Technical detail

- Migration: add nullable `client_id` to `spotify_auth`. Null means "use the shared `SPOTIFY_CLIENT_ID` env var", so existing rows keep working untouched. No RLS change (table is admin-accessed only).
- `src/lib/spotify.server.ts`: `getClientId()` becomes `resolveClientId(explicit?: string)`. `buildAuthorizeUrl`, `exchangeAuthorizationCode`, `getValidAccessToken` and the refresh path all take/read the per-user client id; `getValidAccessToken` reads it from the `spotify_auth` row so background polling, enrichment and playlist writes keep working on the cron path.
- `src/lib/spotify-auth.functions.ts`: `startSpotifyAuth` and `signInWithSpotify` accept an optional `clientId` (validated as 32-char hex). `persistSpotifyTokens` stores it. `getSpotifyConnection` returns `usesOwnApp` for the Data page.
- `src/routes/auth.tsx`: adds the two-step chooser + setup instructions with a copyable redirect URI (`${window.location.origin}/auth`). The chosen client id rides through the existing popup/PKCE hash handoff alongside the verifier and state, so the iframe-popup flow keeps working.
- Error mapping for 403 "not registered", invalid client, and redirect-uri mismatch lives in one helper so both the sign-in screen and the Data page reconnect panel show the same friendly text.

## Also worth knowing

You can still submit the shared app for Extended Quota Mode in parallel — if Spotify approves it, the "I was given access" path silently becomes unlimited and the BYO path just stays available as a fallback. No code change needed either way.
