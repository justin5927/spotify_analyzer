Remove “Lovable App” from social/link previews

## Problem
The root route (`src/routes/__root.tsx`) still defines the default page title and Open Graph/Twitter title as “Lovable App”. When the site is shared, crawlers and messaging apps use this fallback, so the preview card shows “Lovable App” instead of “Aoide”.

## What we’ll change
1. Update `src/routes/__root.tsx` meta tags:
   - `title` → “Aoide”
   - `og:title` → “Aoide”
   - `twitter:title` → “Aoide”
   - Optionally rewrite the root description/og:description/twitter:description so it describes Aoide instead of the older “Your Music Story” copy.
2. Keep all existing child-route titles intact (they already say “Aoide”).
3. Run typecheck to confirm no regressions.

## Outcome
Link previews for the site will show “Aoide” (and the updated description) instead of “Lovable App”.

## Note
Because the live site only updates on publish, the change will reach the public URL after the next publish.
