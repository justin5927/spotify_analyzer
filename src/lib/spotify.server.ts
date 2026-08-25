import { decryptSecret, encryptSecret } from "./crypto.server";

export const SPOTIFY_SCOPES = [
  "user-read-recently-played",
  "user-top-read",
  "user-read-private",
  "user-read-email",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-public",
  "playlist-modify-private",
].join(" ");

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const API_BASE = "https://api.spotify.com/v1";

/**
 * Every person brings their own Spotify developer app, so the client id comes
 * from their own connection. The env var is only a legacy fallback for the
 * accounts that connected before bring-your-own-app existed.
 */
export function resolveClientId(explicit?: string | null): string {
  const id = explicit?.trim() || process.env["SPOTIFY_CLIENT_ID"];
  if (!id) throw new Error("MISSING_CLIENT_ID");
  return id;
}

export function buildAuthorizeUrl(input: {
  redirectUri: string;
  codeChallenge: string;
  state: string;
  clientId?: string | null | undefined;
}): string {
  const params = new URLSearchParams({
    client_id: resolveClientId(input.clientId),
    response_type: "code",
    redirect_uri: input.redirectUri,
    code_challenge_method: "S256",
    code_challenge: input.codeChallenge,
    state: input.state,
    scope: SPOTIFY_SCOPES,
    show_dialog: "true",
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}


export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
};

export type SpotifyProfile = {
  id?: string;
  display_name?: string;
  email?: string;
  product?: string;
  images?: Array<{ url?: string }>;
};

async function postToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Spotify token request failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return JSON.parse(text) as TokenResponse;
}

/**
 * PKCE authorization-code exchange. No client secret is used or required.
 * Returns the tokens plus the Spotify profile; persistence is the caller's job
 * because the tokens are stored against the app user that signs in.
 */
export async function exchangeAuthorizationCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId?: string | null | undefined;
}): Promise<{ tokens: TokenResponse; profile: SpotifyProfile }> {
  const tokens = await postToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: resolveClientId(input.clientId),
      code_verifier: input.codeVerifier,
    }),
  );
  if (!tokens.refresh_token) throw new Error("Spotify did not return a refresh token");

  const profile = (await spotifyRequest("/me", tokens.access_token)) as SpotifyProfile;
  return { tokens, profile };
}

export async function persistSpotifyTokens(
  userId: string,
  tokens: TokenResponse,
  profile: SpotifyProfile,
  clientId?: string | null,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("spotify_auth").upsert(
    {
      user_id: userId,
      spotify_user_id: profile.id ?? null,
      display_name: profile.display_name ?? null,
      email: profile.email ?? null,
      product: profile.product ?? null,
      client_id: clientId?.trim() || null,
      access_token_enc: await encryptSecret(tokens.access_token),
      refresh_token_enc: await encryptSecret(tokens.refresh_token!),
      expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      scope: tokens.scope ?? SPOTIFY_SCOPES,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}


/**
 * Returns a usable access token for one app user, refreshing it transparently
 * when it is within 60s of expiry. Returns null when that user has no account
 * connected.
 */
export async function getValidAccessToken(userId: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("spotify_auth")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;

  if (new Date(data.expires_at).getTime() - Date.now() > 60_000) {
    return decryptSecret(data.access_token_enc);
  }

  const refreshToken = await decryptSecret(data.refresh_token_enc);
  const tokens = await postToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: resolveClientId(data.client_id),
    }),
  );

  await supabaseAdmin
    .from("spotify_auth")
    .update({
      access_token_enc: await encryptSecret(tokens.access_token),
      // Spotify rotates refresh tokens on some responses; keep the newest one.
      refresh_token_enc: tokens.refresh_token
        ? await encryptSecret(tokens.refresh_token)
        : data.refresh_token_enc,
      expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    })
    .eq("user_id", userId);

  return tokens.access_token;
}

export class SpotifyRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "SpotifyRequestError";
    this.status = status;
  }
}

export async function spotifyRequest(path: string, accessToken: string): Promise<unknown> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 429) {
    throw new SpotifyRequestError(
      `Spotify rate limited; retry after ${response.headers.get("retry-after")}s`,
      429,
    );
  }
  if (!response.ok) {
    throw new SpotifyRequestError(
      `Spotify ${path} failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
      response.status,
    );
  }
  return response.json();
}
