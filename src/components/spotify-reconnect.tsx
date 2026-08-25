import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getSpotifyConnection, startSpotifyAuth } from "@/lib/spotify-auth.functions";
import { codeChallengeFrom, PKCE_STATE_KEY, PKCE_VERIFIER_KEY, randomToken } from "@/lib/pkce";
import { CLIENT_ID_KEY, friendlySpotifyError, isValidClientId } from "@/lib/spotify-errors";

/**
 * Re-runs the Spotify authorization so the stored token picks up scopes that
 * were added after the account was first connected (e.g. playlist writes).
 */
export function SpotifyReconnectPanel() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const connection = useQuery({
    queryKey: ["spotify-connection"],
    queryFn: () => getSpotifyConnection(),
  });

  const missing = connection.data?.missingScopes ?? [];
  const needsReconnect = Boolean(connection.data?.connected) && missing.length > 0;

  async function reconnect() {
    setBusy(true);
    try {
      // Reconnect through the same developer app the person originally used.
      const ownClientId =
        connection.data?.clientId?.trim() || localStorage.getItem(CLIENT_ID_KEY)?.trim() || "";
      const verifier = randomToken(48);
      const state = randomToken(16);
      const challenge = await codeChallengeFrom(verifier);
      localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
      localStorage.setItem(PKCE_STATE_KEY, state);
      if (ownClientId) localStorage.setItem(CLIENT_ID_KEY, ownClientId);
      const redirectUri = `${window.location.origin}/auth`;
      const result = await startSpotifyAuth({
        data: {
          redirectUri,
          codeChallenge: challenge,
          state,
          ...(isValidClientId(ownClientId) ? { clientId: ownClientId } : {}),
        },
      });
      if (!result.url) throw new Error(friendlySpotifyError(result.error, redirectUri));

      if (window.self !== window.top) {
        const handoff = `${window.location.origin}/auth#pkce=${encodeURIComponent(
          `${verifier}|${state}|${ownClientId}|${encodeURIComponent(result.url)}`,
        )}`;

        const popup = window.open(handoff, "spotify-auth", "width=520,height=720");
        if (!popup) throw new Error("Allow pop-ups for this preview, then try again.");
        toast.info("Approve the playlist permissions in the new window.");

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          const payload = event.data as
            | { type?: string; session?: { access_token: string; refresh_token: string } }
            | null;
          if (!payload || payload.type !== "soundmetrics:signed-in") return;
          window.removeEventListener("message", onMessage);
          const done = () => {
            setBusy(false);
            toast.success("Spotify permissions updated");
            void queryClient.invalidateQueries({ queryKey: ["spotify-connection"] });
            void queryClient.invalidateQueries({ queryKey: ["spotify-playlists"] });
          };
          if (payload.session) {
            void supabase.auth
              .setSession({
                access_token: payload.session.access_token,
                refresh_token: payload.session.refresh_token,
              })
              .then(done);
          } else {
            done();
          }
        };
        window.addEventListener("message", onMessage);
      } else {
        window.location.href = result.url;
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start the reconnect");
      setBusy(false);
    }
  }

  return (
    <Panel
      className="mt-6"
      title="Spotify permissions"
      description="Playlist creation needs the playlist-modify permissions on your Spotify connection."
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 text-sm">
          {needsReconnect ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          ) : (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          )}
          <div>
            <p className="font-medium text-foreground">
              {connection.isLoading
                ? "Checking your Spotify connection…"
                : needsReconnect
                  ? "Missing permissions — reconnect to enable playlist creation"
                  : "All required Spotify permissions granted"}
            </p>
            {needsReconnect ? (
              <p className="mt-1 font-mono text-xs text-muted-foreground">{missing.join(", ")}</p>
            ) : null}
          </div>
        </div>
        <Button
          variant={needsReconnect ? "default" : "outline"}
          onClick={() => void reconnect()}
          disabled={busy || connection.isLoading}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Reconnect Spotify
        </Button>
      </div>
    </Panel>
  );
}
