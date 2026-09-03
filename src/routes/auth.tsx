import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Activity, Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { signInWithSpotify, startSpotifyAuth } from "@/lib/spotify-auth.functions";
import { CLIENT_ID_KEY, friendlySpotifyError, isValidClientId } from "@/lib/spotify-errors";
import { codeChallengeFrom, PKCE_STATE_KEY, PKCE_VERIFIER_KEY, randomToken } from "@/lib/pkce";
import {
  PreviewClock,
  PreviewGenres,
  PreviewHeatmap,
  PreviewPanel,
  PreviewStats,
  PreviewTimeline,
} from "@/components/auth-preview";
import playlistBuilderImg from "@/assets/playlist-builder.png";


export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in with Spotify — Aoide" },
      {
        name: "description",
        content:
          "Sign in with your Spotify account to start tracking your listening history, backfill your export, and explore your own analytics.",
      },
      { property: "og:title", content: "Sign in with Spotify — Aoide" },
      {
        property: "og:description",
        content: "Your own private listening analytics — sign in with Spotify to begin.",
      },
    ],
  }),
  component: AuthPage,
});

function redirectUri(): string {
  return `${window.location.origin}/auth`;
}

function AuthPage() {
  const navigate = useNavigate();
  const handled = useRef(false);
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [clientId, setClientId] = useState("");
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Remember the developer app between visits so a returning friend never has
  // to repeat the setup.
  useEffect(() => {
    setClientId(localStorage.getItem(CLIENT_ID_KEY) ?? "");
  }, []);

  // Popup handoff: the preview runs in an iframe whose storage is partitioned
  // away from top-level windows, so the popup receives the PKCE values in the
  // URL fragment (never sent to a server) and stores them itself.
  useEffect(() => {
    if (handled.current) return;
    const hash = window.location.hash;
    if (!hash.startsWith("#pkce=")) return;
    handled.current = true;
    try {
      const [verifier, state, handedClientId, encodedUrl] = decodeURIComponent(
        hash.slice("#pkce=".length),
      ).split("|");
      if (!verifier || !state || !encodedUrl) throw new Error("bad handoff");
      localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
      localStorage.setItem(PKCE_STATE_KEY, state);
      if (handedClientId) localStorage.setItem(CLIENT_ID_KEY, handedClientId);
      window.history.replaceState({}, "", window.location.pathname);
      window.location.replace(decodeURIComponent(encodedUrl));
    } catch {
      toast.error("Could not start the Spotify sign-in");
      handled.current = false;
    }
  }, []);


  // Already signed in? Go straight to the dashboard.
  useEffect(() => {
    if (handled.current) return;
    void supabase.auth.getUser().then(({ data }) => {
      if (data.user && !handled.current) void navigate({ to: "/", replace: true });
    });
  }, [navigate]);

  // Handle the Spotify redirect back to this page.
  useEffect(() => {
    if (handled.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const error = params.get("error");
    if (!code && !error) return;
    handled.current = true;
    window.history.replaceState({}, "", window.location.pathname);

    if (error) {
      const friendly = friendlySpotifyError(error, `${window.location.origin}/auth`);
      setProblem(friendly);
      toast.error(friendly);
      return;
    }

    const verifier = localStorage.getItem(PKCE_VERIFIER_KEY);
    const expectedState = localStorage.getItem(PKCE_STATE_KEY);
    const storedClientId = localStorage.getItem(CLIENT_ID_KEY) ?? "";
    localStorage.removeItem(PKCE_VERIFIER_KEY);
    localStorage.removeItem(PKCE_STATE_KEY);

    if (!verifier || !state || state !== expectedState) {
      toast.error("Sign-in state mismatch — please try again.");
      return;
    }

    setFinishing(true);
    void signInWithSpotify({
      data: {
        code: code!,
        codeVerifier: verifier,
        redirectUri: redirectUri(),
        ...(isValidClientId(storedClientId) ? { clientId: storedClientId.trim() } : {}),
      },
    })
      .then(async (result) => {
        if (!result.ok || !result.session) {
          const friendly = friendlySpotifyError(result.error, `${window.location.origin}/auth`);
          setProblem(friendly);
          toast.error(friendly);
          setFinishing(false);
          return;
        }

        const { error: sessionError } = await supabase.auth.setSession({
          access_token: result.session.accessToken,
          refresh_token: result.session.refreshToken,
        });
        if (sessionError) {
          toast.error(sessionError.message);
          setFinishing(false);
          return;
        }
        toast.success(`Signed in as ${result.displayName}`);
        // If this page is the popup opened from the preview iframe, hand the
        // session back to the opener (its storage is partitioned) and close.
        if (window.opener && window.opener !== window) {
          try {
            window.opener.postMessage(
              {
                type: "aoide:signed-in",
                session: {
                  access_token: result.session.accessToken,
                  refresh_token: result.session.refreshToken,
                },
              },
              window.location.origin,
            );
          } catch {
            /* ignore */
          }
          window.close();
          return;
        }

        void navigate({ to: "/", replace: true });
      })
      .catch(() => {
        toast.error("Could not complete the Spotify sign-in");
        setFinishing(false);
      });
  }, [navigate]);

  async function signIn() {
    const trimmed = clientId.trim();
    if (!isValidClientId(trimmed)) {
      setProblem("Paste the 32-character Client ID from your own Spotify app.");
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const verifier = randomToken(48);
      const state = randomToken(16);
      const challenge = await codeChallengeFrom(verifier);
      localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
      localStorage.setItem(PKCE_STATE_KEY, state);
      localStorage.setItem(CLIENT_ID_KEY, trimmed);
      const result = await startSpotifyAuth({
        data: { redirectUri: redirectUri(), codeChallenge: challenge, state, clientId: trimmed },
      });
      if (!result.url) throw new Error(friendlySpotifyError(result.error, redirectUri()));

      // Spotify refuses to render inside an iframe (the Lovable preview), so
      // open the authorization page in a top-level context instead.
      if (window.self !== window.top) {
        // Browsers partition this iframe's storage away from the top-level
        // popup, so hand the PKCE values over in the fragment instead.
        const handoff = `${window.location.origin}/auth#pkce=${encodeURIComponent(
          `${verifier}|${state}|${trimmed}|${encodeURIComponent(result.url)}`,
        )}`;

        const popup = window.open(handoff, "spotify-auth", "width=520,height=720");
        if (!popup) throw new Error("Allow pop-ups for this preview, then try again.");
        toast.info("Finish signing in to Spotify in the new window.");
        setFinishing(true);

        const finish = () => {
          handled.current = true;
          void navigate({ to: "/", replace: true });
        };

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          const payload = event.data as
            | { type?: string; session?: { access_token: string; refresh_token: string } }
            | null;
          if (!payload || payload.type !== "aoide:signed-in") return;
          window.removeEventListener("message", onMessage);
          window.clearInterval(timer);
          if (payload.session) {
            void supabase.auth
              .setSession({
                access_token: payload.session.access_token,
                refresh_token: payload.session.refresh_token,
              })
              .then(finish);
          } else {
            finish();
          }
        };
        window.addEventListener("message", onMessage);

        // Fallback for browsers that do share storage with the popup.
        const started = Date.now();
        const timer = window.setInterval(() => {
          void supabase.auth.getSession().then(({ data }) => {
            if (data.session) {
              window.clearInterval(timer);
              window.removeEventListener("message", onMessage);
              finish();
            } else if (Date.now() - started > 5 * 60_000 || (popup.closed && Date.now() - started > 3000)) {
              window.clearInterval(timer);
              window.removeEventListener("message", onMessage);
              setFinishing(false);
            }
          });
        }, 1500);
      } else {
        window.location.href = result.url;
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start sign-in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:py-12 lg:py-16">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
        {/* Left: value prop */}
        <div className="flex flex-col justify-center">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary">
              <Activity className="h-5 w-5 text-primary-foreground" strokeWidth={2.5} />
            </span>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Aoide
            </h1>
          </div>

          <p className="mt-5 text-lg leading-relaxed text-foreground sm:text-xl">
            Your Spotify history, measured — then put to work. Aoide charts every
            play and measures each track's tempo, key, energy, danceability,
            loudness and brightness, so you can explore your listening and build
            playlists matched to any sound.
          </p>

          <ul className="mt-6 space-y-3 text-sm text-muted-foreground">
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>
                <strong className="text-foreground">Live history</strong> — every new play is
                captured and charted automatically.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>
                <strong className="text-foreground">Full backfill</strong> — import your official
                Spotify extended streaming history to see years of listening at once.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>
                <strong className="text-foreground">Genre & pattern insights</strong> — discover
                when you listen most, what genres dominate, and how your taste evolves.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>
                <strong className="text-foreground">Playlist builder</strong> — filter your library
                by tempo, key, energy and more, hand-pick and order the tracks, then push the
                finished playlist straight to Spotify.
              </span>
            </li>
          </ul>

          <div className="mt-8 rounded-xl border border-border bg-card p-5">
            <h2 className="font-display text-base font-semibold">Connect with your own Spotify app</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Spotify only lets a single app track 25 people, so everyone here uses their own
              free developer app. It takes about two minutes, once.
            </p>

            <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                  1
                </span>
                <span>
                  Open the{" "}
                  <a
                    className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
                    href="https://developer.spotify.com/dashboard/create"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Spotify developer dashboard
                    <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  and create an app (any name, tick the Web API box).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                  2
                </span>
                <span className="min-w-0">
                  Add this exact Redirect URI in the app's settings:
                  <span className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs text-foreground">
                      {typeof window === "undefined" ? "/auth" : `${window.location.origin}/auth`}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void navigator.clipboard.writeText(`${window.location.origin}/auth`);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      }}
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy"}
                    </Button>
                  </span>
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                  3
                </span>
                <span>
                  In the app's <strong className="text-foreground">User Management</strong> tab, add
                  your own Spotify name and email so it can read your history.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                  4
                </span>
                <span>Copy the app's Client ID and paste it below.</span>
              </li>
            </ol>

            <div className="mt-5 space-y-3">
              <Input
                value={clientId}
                onChange={(event) => {
                  setClientId(event.target.value);
                  if (problem) setProblem(null);
                }}
                placeholder="Spotify Client ID"
                autoComplete="off"
                spellCheck={false}
                aria-label="Spotify Client ID"
                className="font-mono text-sm"
              />
              {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
              <Button
                className="w-full"
                onClick={() => void signIn()}
                disabled={busy || finishing}
              >
                {busy || finishing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Continue with your Spotify
              </Button>
              <p className="text-xs text-muted-foreground">
                Your data stays private to your account and updates in the background.
              </p>
            </div>
          </div>

        </div>

        {/* Right: preview dashboard */}
        <div className="space-y-4">
          <figure className="overflow-hidden rounded-xl border border-border bg-card">
            <img
              src={playlistBuilderImg}
              alt="Aoide playlist builder matching library tracks by tempo, key, energy and danceability"
              className="w-full"
              loading="lazy"
            />
            <figcaption className="px-4 py-3 text-xs text-muted-foreground">
              The playlist builder in action — filter your measured library, pick tracks, and
              order them before creating the playlist in Spotify.
            </figcaption>
          </figure>

          <PreviewStats />

          <div className="grid gap-4 sm:grid-cols-2">
            <PreviewPanel
              title="Listening timeline"
              description="Plays per day, week, or month across any range"
              className="sm:col-span-2"
            >
              <PreviewTimeline />
            </PreviewPanel>

            <PreviewPanel title="Top genres" description="Weighted by play count">
              <PreviewGenres />
            </PreviewPanel>

            <PreviewPanel title="Listening clock" description="Plays by hour of day">
              <PreviewClock />
            </PreviewPanel>

            <PreviewPanel
              title="Weekly heatmap"
              description="Day × hour patterns across your history"
              className="sm:col-span-2"
            >
              <PreviewHeatmap />
            </PreviewPanel>
          </div>
        </div>
      </div>
    </main>
  );
}

