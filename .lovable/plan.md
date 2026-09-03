# Fix: signing in lands on an empty account

## What's actually happening

This is not caused by the new domain. When the app was renamed to Aoide, the internal
login email pattern changed from `...@soundmetrics.app` to `...@aoide.app`.

Sign-in still correctly finds your existing account by Spotify ID, but the final
step — creating the session — asks for a session by *email* using the new pattern.
Since no account had that email, a brand-new empty account was silently created on
Sep 2, and that's the one you're now signed into. Your 141,473 plays are still safe
on the original account; you're just looking at a different, empty one.

## The fix

1. Create the session for the account that was actually matched (by its real stored
   email / user id), instead of the freshly computed name-based email. This stops any
   new empty accounts from being created and makes future logins land on the right one.
2. Keep the new email pattern only for genuinely brand-new users.
3. Clean up: delete the stray empty account created on Sep 2 (no data on it), so a
   future sign-in cannot land there again. Jonathan's account is unaffected.

## Verification

After the change: sign in on aoide.xyz, confirm the Overview shows the full play
count again, and confirm no new empty account appears in the accounts list.

## Technical notes

- `src/lib/auth.server.ts`: `mintSession(email)` is called with `syntheticEmail(...)`.
  `auth.admin.generateLink({ type: 'magiclink' })` creates the user when the email is
  unknown. Look up the existing auth user by `profiles.id` and pass that user's actual
  email; only fall back to the synthetic email on the create-new path.
- Cleanup deletes auth user `acde325a-…` (0 plays, no profile row) via admin API.
- No schema changes.
