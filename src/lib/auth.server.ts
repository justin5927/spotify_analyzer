import { createClient } from "@supabase/supabase-js";

import {
  exchangeAuthorizationCode,
  persistSpotifyTokens,
  type SpotifyProfile,
} from "./spotify.server";

/**
 * Spotify *is* the login. Each Spotify account maps 1:1 to a Supabase auth user
 * through a deterministic email, so signing in twice always lands on the same
 * account and everyone gets their own isolated listening history.
 */
function syntheticEmail(spotifyUserId: string): string {
  return `spotify_${spotifyUserId.toLowerCase()}@aoide.app`;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Issues a real Supabase session for a user we've already verified via Spotify.
 * Always resolve the account's *stored* email first: `generateLink` silently
 * creates a brand-new (empty) user when the email is unknown, which is how a
 * rename of the synthetic email domain orphaned an existing history.
 */
async function mintSession(userId: string, fallbackEmail: string) {
  const db = await admin();
  const existing = await db.auth.admin.getUserById(userId);
  const email = existing.data?.user?.email ?? fallbackEmail;
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) {
    throw new Error(error?.message ?? "Could not create a session");
  }

  if (error || !data.properties?.hashed_token) {
    throw new Error(error?.message ?? "Could not create a session");
  }

  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["SUPABASE_ANON_KEY"]!;
  const client = createClient(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });

  const verified = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash: data.properties.hashed_token,
  });
  if (verified.error || !verified.data.session) {
    throw new Error(verified.error?.message ?? "Could not create a session");
  }
  return {
    accessToken: verified.data.session.access_token,
    refreshToken: verified.data.session.refresh_token,
  };
}

/** One-time handover of the original single-user history to its rightful owner. */
async function claimLegacyHistory(userId: string, spotifyUserId: string) {
  const db = await admin();
  const { data: claim } = await db
    .from("legacy_claim")
    .select("claimed_by")
    .eq("spotify_user_id", spotifyUserId)
    .maybeSingle();
  if (!claim || claim.claimed_by) return;

  await db.from("plays").update({ user_id: userId }).is("user_id", null);
  await db.from("legacy_claim").update({ claimed_by: userId }).eq("spotify_user_id", spotifyUserId);
}

export async function signInWithSpotifyCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId?: string | null | undefined;
}) {
  const { tokens, profile } = await exchangeAuthorizationCode(input);
  const spotifyUserId = profile.id;
  if (!spotifyUserId) throw new Error("Spotify did not return an account id");

  const db = await admin();
  const email = syntheticEmail(spotifyUserId);

  const { data: existing } = await db
    .from("profiles")
    .select("id")
    .eq("spotify_user_id", spotifyUserId)
    .maybeSingle();

  let userId = existing?.id ?? null;

  if (!userId) {
    const created = await db.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: {
        spotify_user_id: spotifyUserId,
        display_name: profile.display_name ?? spotifyUserId,
      },
    });
    if (created.error || !created.data.user) {
      throw new Error(created.error?.message ?? "Could not create your account");
    }
    userId = created.data.user.id;
  }

  await db.from("profiles").upsert(
    {
      id: userId,
      spotify_user_id: spotifyUserId,
      display_name: profile.display_name ?? spotifyUserId,
      email: profile.email ?? null,
      product: profile.product ?? null,
      image_url: profile.images?.[0]?.url ?? null,
    },
    { onConflict: "id" },
  );

  await persistSpotifyTokens(userId, tokens, profile as SpotifyProfile, input.clientId ?? null);
  await db.from("poll_state").upsert({ user_id: userId }, { onConflict: "user_id" });
  await claimLegacyHistory(userId, spotifyUserId);

  const session = await mintSession(email);
  return {
    session,
    displayName: profile.display_name ?? spotifyUserId,
  };
}
