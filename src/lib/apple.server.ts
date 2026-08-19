// Apple Music catalog lookups (ISRC -> genreNames). Catalog access only:
// no Apple user auth, since we never touch a user's library.

const APPLE_API = "https://api.music.apple.com/v1/catalog/us/songs";

let cached: { token: string; expiresAt: number } | undefined;

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function appleConfigured(): boolean {
  return Boolean(
    process.env["APPLE_TEAM_ID"] && process.env["APPLE_KEY_ID"] && process.env["APPLE_PRIVATE_KEY"],
  );
}

/** Signs an ES256 developer token (valid 30 days; Apple's max is 6 months). */
export async function getDeveloperToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const teamId = process.env["APPLE_TEAM_ID"];
  const keyId = process.env["APPLE_KEY_ID"];
  const privateKeyPem = process.env["APPLE_PRIVATE_KEY"];
  if (!teamId || !keyId || !privateKeyPem) throw new Error("Apple Music credentials are not configured");

  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + 60 * 60 * 24 * 30;

  const header = base64Url(
    new TextEncoder().encode(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" })),
  );
  const payload = base64Url(
    new TextEncoder().encode(JSON.stringify({ iss: teamId, iat: issuedAt, exp: expiresAt })),
  );
  const signingInput = `${header}.${payload}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(privateKeyPem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto ECDSA emits raw r||s, which is exactly the JWS ES256 format.
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signingInput),
  );

  const token = `${signingInput}.${base64Url(new Uint8Array(signature))}`;
  cached = { token, expiresAt: expiresAt * 1000 };
  return token;
}

export type AppleSong = {
  isrc: string;
  appleId: string;
  genreNames: string[];
  previewUrl: string | null;
};

/** Looks up up to 25 ISRCs in one catalog request. */
export async function lookupByIsrc(isrcs: string[]): Promise<Map<string, AppleSong>> {
  const results = new Map<string, AppleSong>();
  if (isrcs.length === 0) return results;

  const token = await getDeveloperToken();
  const url = `${APPLE_API}?filter[isrc]=${encodeURIComponent(isrcs.join(","))}&limit=25`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (!response.ok) {
    throw new Error(`Apple catalog lookup failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  }

  const body = (await response.json()) as {
    data?: Array<{
      id: string;
      attributes?: {
        isrc?: string;
        genreNames?: string[];
        previews?: Array<{ url?: string }>;
      };
    }>;
  };

  for (const song of body.data ?? []) {
    const isrc = song.attributes?.isrc;
    if (!isrc || results.has(isrc)) continue;
    results.set(isrc, {
      isrc,
      appleId: song.id,
      genreNames: (song.attributes?.genreNames ?? []).filter((g) => g.toLowerCase() !== "music"),
      previewUrl: song.attributes?.previews?.[0]?.url ?? null,
    });
  }
  return results;
}


export type AppleSearchResult = {
  appleId: string;
  isrc: string | null;
  name: string;
  artistName: string | null;
  albumName: string | null;
  artworkUrl: string | null;
  durationMs: number | null;
  genreNames: string[];
  previewUrl: string | null;
};


/** Finds one song in Apple's catalog by track + artist name. */
export async function searchSong(
  trackName: string,
  artistName?: string | null,
): Promise<AppleSearchResult | null> {
  const token = await getDeveloperToken();
  const term = [trackName, artistName].filter(Boolean).join(" ");
  const params = new URLSearchParams({ term, types: "songs", limit: "1" });
  const response = await fetch(`https://api.music.apple.com/v1/catalog/us/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`Apple search failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  }
  const body = (await response.json()) as {
    results?: {
      songs?: {
        data?: Array<{
          id: string;
          attributes?: {
            isrc?: string;
            name?: string;
            artistName?: string;
            albumName?: string;
            durationInMillis?: number;
            genreNames?: string[];
            previews?: Array<{ url?: string }>;
            artwork?: { url?: string; width?: number; height?: number };
          };
        }>;
      };
    };
  };
  const song = body.results?.songs?.data?.[0];
  if (!song) return null;
  const attributes = song.attributes ?? {};
  const artwork = attributes.artwork?.url
    ? attributes.artwork.url.replace("{w}", "600").replace("{h}", "600")
    : null;
  return {
    appleId: song.id,
    isrc: attributes.isrc ?? null,
    name: attributes.name ?? trackName,
    artistName: attributes.artistName ?? artistName ?? null,
    albumName: attributes.albumName ?? null,
    artworkUrl: artwork,
    durationMs: attributes.durationInMillis ?? null,
    genreNames: (attributes.genreNames ?? []).filter((g) => g.toLowerCase() !== "music"),
    previewUrl: attributes.previews?.[0]?.url ?? null,
  };
}

export type AppleArtistResult = {
  appleArtistId: string;
  name: string;
  artworkUrl: string | null;
};

/** Finds one artist in Apple's catalog by name (used for artist portraits). */
export async function searchArtist(artistName: string): Promise<AppleArtistResult | null> {
  const token = await getDeveloperToken();
  const params = new URLSearchParams({ term: artistName, types: "artists", limit: "1" });
  const response = await fetch(`https://api.music.apple.com/v1/catalog/us/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`Apple artist search failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  }
  const body = (await response.json()) as {
    results?: {
      artists?: {
        data?: Array<{
          id: string;
          attributes?: { name?: string; artwork?: { url?: string } };
        }>;
      };
    };
  };
  const artist = body.results?.artists?.data?.[0];
  if (!artist) return null;
  const name = artist.attributes?.name ?? artistName;
  // Guard against Apple returning a loosely related artist.
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (normalize(name) !== normalize(artistName)) return null;
  const rawArtwork = artist.attributes?.artwork?.url ?? null;
  return {
    appleArtistId: artist.id,
    name,
    artworkUrl: rawArtwork ? rawArtwork.replace("{w}", "600").replace("{h}", "600") : null,
  };
}


