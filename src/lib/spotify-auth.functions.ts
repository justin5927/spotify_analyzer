import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const startSpotifyAuth = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        redirectUri: z.string().url(),
        codeChallenge: z.string().min(20).max(200),
        state: z.string().min(8).max(128),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { buildAuthorizeUrl } = await import("@/lib/spotify.server");
    try {
      return { url: buildAuthorizeUrl(data), error: null as string | null };
    } catch (error) {
      return { url: null, error: error instanceof Error ? error.message : "Spotify is not configured" };
    }
  });

export const completeSpotifyAuth = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        code: z.string().min(10),
        codeVerifier: z.string().min(20).max(200),
        redirectUri: z.string().url(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { exchangeAuthorizationCode } = await import("@/lib/spotify.server");
    try {
      const result = await exchangeAuthorizationCode(data);
      return { ok: true as const, displayName: result.displayName, error: null as string | null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not connect to Spotify";
      console.error("[spotify] auth exchange failed", message);
      return { ok: false as const, displayName: null, error: message };
    }
  });

export const getSpotifyConnection = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("spotify_auth")
    .select("display_name, spotify_user_id, email, scope, expires_at, updated_at")
    .eq("id", true)
    .maybeSingle();

  const { data: poll } = await supabaseAdmin
    .from("poll_state")
    .select("last_run_at, last_success_at, last_status, last_error, plays_added")
    .eq("id", true)
    .maybeSingle();

  return {
    connected: Boolean(data),
    displayName: data?.display_name ?? data?.spotify_user_id ?? null,
    email: data?.email ?? null,
    connectedAt: data?.updated_at ?? null,
    configured: Boolean(process.env["SPOTIFY_CLIENT_ID"]),
    appleConfigured: Boolean(
      process.env["APPLE_TEAM_ID"] && process.env["APPLE_KEY_ID"] && process.env["APPLE_PRIVATE_KEY"],
    ),
    tempoConfigured: Boolean(process.env["GETSONGBPM_API_KEY"]),
    poll: {
      lastRunAt: poll?.last_run_at ?? null,
      lastSuccessAt: poll?.last_success_at ?? null,
      status: poll?.last_status ?? null,
      error: poll?.last_error ?? null,
      lastAdded: poll?.plays_added ?? 0,
    },
  };
});

export const disconnectSpotify = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("spotify_auth").delete().eq("id", true);
  await supabaseAdmin
    .from("poll_state")
    .update({ last_after_cursor: null, last_status: "not_connected", last_error: null })
    .eq("id", true);
  return { ok: true };
});
