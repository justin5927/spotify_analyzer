# Fix "user is not registered for this application"

## What's actually happening

This is not an app bug. Your Spotify app is in **Development Mode** on the Spotify Developer Dashboard. In that mode, only Spotify accounts you have explicitly added to the app's user list can sign in — everyone else gets exactly this 403: "The user is not registered for this application."

The sign-in flow itself works; Spotify rejects the token holder at the `/me` call.

## What you need to do (outside the app)

1. Open the Spotify Developer Dashboard and select the SoundMetrics app.
2. Go to **Settings → User Management**.
3. Add each friend's **Spotify account name and the email on their Spotify account**.
4. They sign in again — it works immediately, no redeploy needed.

Development Mode caps this at 25 users. Beyond that, you'd submit the app for **Extended Quota Mode** (Spotify review), which removes the allow-list entirely.

## What I'll change in the app

Right now the raw Spotify error string is dumped into a toast, which is confusing for a friend who has no idea what a developer dashboard is. I'll:

- Detect this specific failure (403 + "not registered") in the auth callback path.
- Replace the raw message with a friendly explanation on the sign-in screen: "This Spotify account hasn't been granted access yet. Ask the app owner to add your Spotify email to the access list, then try again."
- Show it as a persistent panel under the sign-in card instead of a transient toast, so they can read it.

## Technical detail

- `src/lib/spotify.server.ts` throws `Spotify ${path} failed (${status}): ...`. I'll add a recognizable error code/marker for the 403 "not registered" case so the client can map it.
- `src/routes/auth.tsx` renders the mapped, human-readable message in place of the raw string.

No database, auth, or polling changes.
