# Restore Spotify playlist permissions

## Goal
Let a signed-in user re-authorize Spotify directly when playlist creation is blocked, then retry without having to hunt through the app.

## Changes
1. Repair the Data page by importing and rendering the existing Spotify reconnect panel correctly.
2. Reuse the existing PKCE authorization flow, which already requests `playlist-modify-public` and `playlist-modify-private`; Spotify authorization links are generated per attempt and should not be hardcoded.
3. Add a visible **Reconnect Spotify** action to the playlist permission warning and playlist-creation failure state, taking the user to the working reconnect control on Data.
4. After successful authorization, refresh the stored connection status and playlist queries so the new permissions are recognized immediately.
5. Keep permission failures non-crashing and show whether playlist scopes are still missing after reconnect.

## Verification
- Confirm the Data route renders without the missing-component error.
- Confirm the reconnect action opens Spotify consent with both playlist-write scopes.
- Confirm returning from Spotify updates connection status and allows playlist creation, or shows a clear Spotify-side restriction if permission is still denied.

## Technical notes
- Continue using the existing `/auth` redirect URI and PKCE handoff for iframe-safe authorization.
- Do not expose the Spotify client secret or create a reusable raw authorization URL.
