import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Activity, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { signInWithSpotify, startSpotifyAuth } from "@/lib/spotify-auth.functions";
import { codeChallengeFrom, PKCE_STATE_KEY, PKCE_VERIFIER_KEY, randomToken } from "@/lib/pkce";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in with Spotify — SoundMetrics" },
      {
        name: "description",
        content:
          "Sign in with your Spotify account to start tracking your listening history, backfill your export, and explore your own analytics.",
      },
      { property: "og:title", content: "Sign in with Spotify — SoundMetrics" },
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

  // Already signed in? Go straight to the dashboard.
  useEffect(() => {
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
      toast.error(`Spotify denied the sign-in: ${error}`);
      return;
    }

    const verifier = localStorage.getItem(PKCE_VERIFIER_KEY);
    const expectedState = localStorage.getItem(PKCE_STATE_KEY);
    localStorage.removeItem(PKCE_VERIFIER_KEY);
    localStorage.removeItem(PKCE_STATE_KEY);

    if (!verifier || !state || state !== expectedState) {
      toast.error("Sign-in state mismatch — please try again.");
      return;
    }

    setFinishing(true);
    void signInWithSpotify({
      data: { code: code!, codeVerifier: verifier, redirectUri: redirectUri() },
    })
      .then(async (result) => {
        if (!result.ok || !result.session) {
          toast.error(result.error ?? "Could not sign in with Spotify");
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
        void navigate({ to: "/", replace: true });
      })
      .catch(() => {
        toast.error("Could not complete the Spotify sign-in");
        setFinishing(false);
      });
  }, [navigate]);

  async function signIn() {
    setBusy(true);
    try {
      const verifier = randomToken(48);
      const state = randomToken(16);
      const challenge = await codeChallengeFrom(verifier);
      localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
      localStorage.setItem(PKCE_STATE_KEY, state);
      const result = await startSpotifyAuth({
        data: { redirectUri: redirectUri(), codeChallenge: challenge, state },
      });
      if (!result.url) throw new Error(result.error ?? "Spotify is not configured");

      // Spotify refuses to render inside an iframe (the Lovable preview), so
      // open the authorization page in a top-level context instead.
      if (window.self !== window.top) {
        const opened = window.open(result.url, "_blank", "noopener,noreferrer");
        if (!opened) throw new Error("Allow pop-ups for this preview, then try again.");
        toast.info("Finish signing in to Spotify in the new tab.");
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
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border border-border/70 bg-elevated/40 p-8 text-center">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-primary">
          <Activity className="h-6 w-6 text-primary-foreground" strokeWidth={2.5} />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight">
          Sound<span className="text-muted-foreground">Metrics</span>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in with Spotify. Your plays are polled automatically every few minutes and stay
          private to your account.
        </p>

        <Button className="mt-6 w-full" onClick={() => void signIn()} disabled={busy || finishing}>
          {busy || finishing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {finishing ? "Signing you in…" : "Continue with Spotify"}
        </Button>

        <p className="mt-6 text-xs text-muted-foreground">
          Add <code className="font-mono">{"{origin}"}/auth</code> as a redirect URI in your Spotify
          app settings.
        </p>
        <RedirectUriList />
      </div>
    </main>
  );
}

const PROJECT_ID = "bfc8631d-0190-4537-8bc6-afb57a298576";

function RedirectUriList() {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => setCurrent(`${window.location.origin}/auth`), []);

  const uris = [
    `https://${PROJECT_ID}.lovableproject.com/auth`,
    `https://id-preview--${PROJECT_ID}.lovable.app/auth`,
    `https://project--${PROJECT_ID}-dev.lovable.app/auth`,
  ];
  const all = current && !uris.includes(current) ? [current, ...uris] : uris;

  return (
    <ul className="mt-3 space-y-1 text-left">
      {all.map((uri) => (
        <li
          key={uri}
          className={`flex items-center gap-2 rounded border px-2 py-1 ${
            uri === current ? "border-primary/60 bg-elevated" : "border-border/60"
          }`}
        >
          <code className="flex-1 break-all font-mono text-[11px]">{uri}</code>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void navigator.clipboard.writeText(uri);
              toast.success("Copied");
            }}
          >
            Copy
          </Button>
        </li>
      ))}
    </ul>
  );
}
