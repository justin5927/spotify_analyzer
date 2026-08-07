# Fix "Sign-in state mismatch" on Spotify sign-in

## What's happening

Sign-in is started inside the Lovable preview, which runs the app in an iframe. The random security values (PKCE verifier + state) are saved to browser storage from inside that iframe. The Spotify window opens as a normal top-level window — and modern browsers keep storage for an embedded iframe separate from storage for a top-level window on the same site.

So when Spotify redirects back into the popup, the popup looks for the saved state, finds nothing, and shows "Sign-in state mismatch — please try again."

The same split also explains why the opener sometimes never notices the sign-in: it polls for a session that was written in the popup's separate storage.

## The fix

Stop relying on shared storage between the iframe and the popup. Instead:

1. When the button is clicked from inside the preview, open the popup at a same-origin handoff step and pass the verifier + state to it in the URL fragment (never sent to any server).
2. The popup — a real top-level window with its own working storage — saves those values, then sends the user to Spotify.
3. Spotify returns to the popup at `/auth`, where the stored values now match, and sign-in completes.
4. The popup sends the resulting session back to the opener via `postMessage`; the opener applies it and navigates to the dashboard. Session polling stays as a fallback for the non-iframe case.

Outside the preview (published site, opened in its own tab), the flow stays a plain full-page redirect, unchanged.

## Technical detail

- `src/routes/auth.tsx`
  - `signIn()` in iframe mode: generate verifier/state as today, but open `window.open('/auth#pkce=<verifier>|<state>|<authUrlEncoded>', 'spotify-auth', ...)` instead of opening Spotify directly.
  - New early effect in `AuthPage`: if `location.hash` carries the handoff payload, write `PKCE_VERIFIER_KEY` / `PKCE_STATE_KEY` to this window's `localStorage`, clear the hash, and `location.replace(authUrl)`.
  - Redirect-back branch: keep the state check, but on success `postMessage({ type: 'soundmetrics:signed-in', session: { access_token, refresh_token } }, origin)` to the opener before closing.
  - Opener: add a `message` listener that validates `event.origin === window.location.origin` and the source is the popup, calls `supabase.auth.setSession(...)`, then navigates to `/`. Keep the 1.5s session poll and the 5-minute/closed-popup timeout as fallback.
  - Also guard the "already signed in → redirect to /" effect so it doesn't fire in the handoff window.
- No server, database, or Spotify dashboard changes; the redirect URI stays `<origin>/auth`.

## Verification

Drive the preview and confirm the popup reaches Spotify's consent page without the mismatch toast, and that after consent the opener lands on the dashboard with a session.
