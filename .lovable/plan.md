# Fix Spotify sign-in on the published site

## What's going on

Sign-in works in the preview but not on the public site because Spotify only accepts redirect URIs that are listed, character-for-character, in your Spotify app settings. The app sends whichever address the browser is currently on:

- Preview: `https://id-preview--bfc8631d-0190-4537-8bc6-afb57a298576.lovable.app/auth` (registered — works)
- Published: `https://tempo-tapestry-tracker.lovable.app/auth` (not registered — "redirect_uri: Not matching configuration")

No code is broken. The published address simply isn't on Spotify's allow-list.

## Step 1 — Register the published URI (you do this)

In the Spotify Developer Dashboard, open your app, then Settings, then Redirect URIs, and add:

```text
https://tempo-tapestry-tracker.lovable.app/auth
https://project--bfc8631d-0190-4537-8bc6-afb57a298576.lovable.app/auth
https://project--bfc8631d-0190-4537-8bc6-afb57a298576-dev.lovable.app/auth
```

The first is your published site. The other two are the stable Lovable addresses that keep working if the project is renamed. Keep the preview URI you already added. Save, then retry sign-in on the public site.

Also check whether the app is still in Development mode: in that mode only Spotify accounts you explicitly add under "User Management" can sign in — everyone else gets rejected even with a correct redirect URI. If you want other people to use the app, either add them there or request extended quota.

## Step 2 — Make the error self-explaining (I do this)

So this never turns into guesswork again, on the sign-in page:

- When Spotify returns with `error=invalid_redirect_uri` (or the sign-in fails to start), show a short inline note stating the exact redirect URI this site needs, with a copy button — instead of only a generic toast.
- The note is shown only after a failure, so the normal sign-in screen stays clean as you asked.

### Technical detail

- `src/routes/auth.tsx`: add a `failedUri` state set in the error branch of the redirect-back effect and in the `signIn()` catch; render a small bordered block under the button with `` `${window.location.origin}/auth` `` and a copy-to-clipboard action. No changes to the PKCE/popup flow, server functions, or database.
