# Update top-left branding to aoide

The app shell still renders the old brand name in the top-left navigation logo (`src/components/app-shell.tsx`). Update that logo text to "aoide" so the branding is consistent across the app.

## Changes
- Replace `Sound<span className="text-muted-foreground">Metrics</span>` with `aoide` in `src/components/app-shell.tsx`.

## Verification
- Search the codebase to confirm no remaining "Sound Metrics" / "SoundMetrics" visible strings.
- Refresh the preview and confirm the top-left logo reads "aoide".
