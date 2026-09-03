# Replace favicon with uploaded Aoide mark

Replace the default `public/favicon.ico` with the uploaded lime-green waveform icon, and update the root route so browsers use the new mark.

## Technical steps

1. Convert the uploaded image (`user-uploads://image-3.png`) to a 64×64 square PNG at `public/favicon.png`, preserving proportions on a transparent background.
2. Update `src/routes/__root.tsx`:
   - Replace the existing `{ rel: "icon", href: "/favicon.ico", type: "image/x-icon" }` link entry with `{ rel: "icon", type: "image/png", href: "/favicon.png" }`.
3. Delete the old `public/favicon.ico`.
4. Run typecheck to confirm no build errors.

## Files changed

- `public/favicon.png` (new)
- `public/favicon.ico` (removed)
- `src/routes/__root.tsx`
