import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Public: builds the Spotify authorize URL that doubles as the app's login. */
export const startSpotifyAuth = createServerFn({ method: "POST" })
  .validator(
    z.object({
      redirectUri: z.string().url(),
      codeChallenge: z.string().min(20).max(200),
      state: z.string().min(8).max(128),
      /** The person's own Spotify developer app. */
      clientId: z.string().regex(/^[0-9a-fA-F]{32}$/).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const { buildAuthorizeUrl } = await import("@/lib/spotify.server");
    try {
      return { url: buildAuthorizeUrl(data), error: null as string | null };
    } catch (error) {
      return { url: null, error: error instanceof Error ? error.message : "Spotify is not configured" };
    }
  });

/**
 * Public: exchanges the PKCE code, finds or creates the matching app account,
 * stores that user's Spotify tokens, and returns a session for the browser.
 */
export const signInWithSpotify = createServerFn({ method: "POST" })
  .validator(
    z.object({
      code: z.string().min(10),
      codeVerifier: z.string().min(20).max(200),
      redirectUri: z.string().url(),
      clientId: z.string().regex(/^[0-9a-fA-F]{32}$/).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const { signInWithSpotifyCode } = await import("@/lib/auth.server");
    try {
      const result = await signInWithSpotifyCode(data);
      return {
        ok: true as const,
        displayName: result.displayName,
        session: result.session,
        error: null as string | null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not sign in with Spotify";
      console.error("[spotify] sign-in failed", message);
      return { ok: false as const, displayName: null, session: null, error: message };
    }
  });


export const getSpotifyConnection = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("spotify_auth")
      .select("display_name, spotify_user_id, email, scope, expires_at, updated_at, client_id")
      .eq("user_id", context.userId)
      .maybeSingle();


    const { data: poll } = await supabaseAdmin
      .from("poll_state")
      .select("last_run_at, last_success_at, last_status, last_error, plays_added")
      .eq("user_id", context.userId)
      .maybeSingle();

    const { SPOTIFY_SCOPES } = await import("@/lib/spotify.server");
    const granted = new Set((data?.scope ?? "").split(/\s+/).filter(Boolean));
    const missingScopes = SPOTIFY_SCOPES.split(" ").filter((scope) => !granted.has(scope));

    return {
      connected: Boolean(data),
      missingScopes,
      canModifyPlaylists:
        granted.has("playlist-modify-private") && granted.has("playlist-modify-public"),
      displayName: data?.display_name ?? data?.spotify_user_id ?? null,
      email: data?.email ?? null,
      connectedAt: data?.updated_at ?? null,
      clientId: data?.client_id ?? null,
      usesOwnApp: Boolean(data?.client_id),
      configured: Boolean(process.env["SPOTIFY_CLIENT_ID"]),
      appleConfigured: Boolean(
        process.env["APPLE_TEAM_ID"] && process.env["APPLE_KEY_ID"] && process.env["APPLE_PRIVATE_KEY"],
      ),
      poll: {
        lastRunAt: poll?.last_run_at ?? null,
        lastSuccessAt: poll?.last_success_at ?? null,
        status: poll?.last_status ?? null,
        error: poll?.last_error ?? null,
        lastAdded: poll?.plays_added ?? 0,
      },
    };
  });

export const disconnectSpotify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("spotify_auth").delete().eq("user_id", context.userId);
    await supabaseAdmin
      .from("poll_state")
      .update({ last_after_cursor: null, last_status: "not_connected", last_error: null })
      .eq("user_id", context.userId);
    return { ok: true };
  });
