# Reconnect Spotify with playlist permissions

## What's going on

The app already asks Spotify for `playlist-modify-public` and `playlist-modify-private`, but your stored token was issued before those permissions existed, so Spotify refuses playlist creation. The fix is a re-authorization, not a code change to the scopes.

A half-finished "Spotify permissions" panel is currently referenced on the Data page without being imported, which breaks the build — that gets completed first.

## Plan

1. Finish the Data page permissions panel
   - Import and render the new `SpotifyReconnectPanel` on the Data page (fixes the current build error).
   - The panel reads your connection, compares granted scopes against the ones the app needs, and shows either "All required permissions granted" or the exact missing ones.
   - A "Reconnect Spotify" button re-runs the Spotify authorization in a popup (same flow as sign-in, with `show_dialog`), stores the refreshed token, and refreshes the playlists data.

2. Give you a direct reconnect link
   - Add a copyable authorize link / button on the panel so you can also open the Spotify consent screen in a new tab yourself if the popup is blocked.
   - Surface the redirect URI the current environment uses, so it can be checked against the Spotify app settings if Spotify rejects it.

3. Wire the error into the fix
   - When playlist creation fails with the permissions message, the toast on the Playlists page links straight to the Data page permissions panel.

## Spotify API side (one-time check)

For the reconnect to succeed, the Spotify app's Redirect URIs must include:

```text
https://id-preview--bfc8631d-0190-4537-8bc6-afb57a298576.lovable.app/auth
https://tempo-tapestry-tracker.lovable.app/auth
```

No scope changes are needed in the Spotify dashboard — scopes are requested per authorization by the app.

## Technical notes

- `src/components/spotify-reconnect.tsx` — permissions panel + PKCE popup reconnect (already drafted).
- `src/routes/_authenticated/data.tsx` — add the missing import and keep the panel above the import section.
- `src/lib/spotify-auth.functions.ts` — `getSpotifyConnection` now returns `missingScopes` and `canModifyPlaylists`.
- `src/routes/_authenticated/playlists.tsx` — toast action linking to `/data`.
