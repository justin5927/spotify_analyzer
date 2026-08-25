/**
 * Turns raw Spotify/API failures into something a friend who has never seen a
 * developer dashboard can act on. Shared by the sign-in screen and the Data
 * page reconnect panel so the wording never drifts.
 */
export function friendlySpotifyError(raw: string | null | undefined, redirectUri?: string): string {
  const message = (raw ?? "").trim();
  const lower = message.toLowerCase();

  if (!message) return "Could not sign in with Spotify. Please try again.";

  if (lower.includes("missing_client_id")) {
    return "Add your Spotify Client ID first, then continue.";
  }
  if (lower.includes("invalid client") || lower.includes("invalid_client")) {
    return "Spotify didn't recognize that Client ID — check you copied it from your app's settings.";
  }
  if (lower.includes("redirect_uri") || lower.includes("redirect uri")) {
    return redirectUri
      ? `Your Spotify app is missing a redirect URI. Add exactly this one in its settings, then try again: ${redirectUri}`
      : "Your Spotify app is missing the redirect URI. Add it in the app's settings, then try again.";
  }
  if (lower.includes("not registered for this application")) {
    return "That Spotify account isn't on your own app's user list. In your Spotify app go to Settings → User Management and add your Spotify name and email, then try again.";
  }
  if (lower.includes("invalid_grant")) {
    return "That sign-in link expired. Please start the Spotify sign-in again.";
  }
  return message;
}

/** Spotify client IDs are 32 lowercase hex characters. */
export function isValidClientId(value: string): boolean {
  return /^[0-9a-f]{32}$/i.test(value.trim());
}

export const CLIENT_ID_KEY = "soundmetrics:spotify_client_id";
