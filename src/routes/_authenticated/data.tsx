import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, CloudUpload, Loader2, RefreshCw, Unplug, Zap } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import {
  completeSpotifyAuth,
  disconnectSpotify,
  getSpotifyConnection,
  startSpotifyAuth,
} from "@/lib/spotify-auth.functions";
import {
  createImportUpload,
  deleteImportJob,
  listImportJobs,
  registerImportJob,
  runPipelineStep,
} from "@/lib/imports.functions";
import { getCoverage, getPipelineStatus } from "@/lib/stats.functions";
import { codeChallengeFrom, PKCE_STATE_KEY, PKCE_VERIFIER_KEY, randomToken } from "@/lib/pkce";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/data")({
  head: () => ({
    meta: [
      { title: "Data & Pipeline — SoundMetrics" },
      {
        name: "description",
        content:
          "Connect Spotify, upload your extended streaming history export, and watch the enrichment pipeline resolve catalog genres.",
      },
      { property: "og:title", content: "Data & Pipeline — SoundMetrics" },
      {
        property: "og:description",
        content: "Connect Spotify, import your export, and monitor enrichment progress.",
      },
    ],
  }),
  component: DataPage,
});

const STATUS_TONE: Record<string, string> = {
  queued: "text-muted-foreground",
  processing: "text-warning",
  completed: "text-success",
  failed: "text-destructive",
};

function DataPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const exchanged = useRef(false);

  const connection = useQuery({ queryKey: ["connection"], queryFn: () => getSpotifyConnection() });
  const jobs = useQuery({
    queryKey: ["import-jobs"],
    queryFn: () => listImportJobs(),
    refetchInterval: 6000,
  });
  const pipeline = useQuery({
    queryKey: ["pipeline"],
    queryFn: () => getPipelineStatus(),
    refetchInterval: 15000,
  });
  const coverage = useQuery({ queryKey: ["coverage"], queryFn: () => getCoverage() });

  // Handle the Spotify redirect back to this page.
  useEffect(() => {
    if (typeof window === "undefined" || exchanged.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const error = params.get("error");
    if (!code && !error) return;
    exchanged.current = true;
    window.history.replaceState({}, "", window.location.pathname);

    if (error) {
      toast.error(`Spotify denied the connection: ${error}`);
      return;
    }

    const verifier = localStorage.getItem(PKCE_VERIFIER_KEY);
    const expectedState = localStorage.getItem(PKCE_STATE_KEY);
    localStorage.removeItem(PKCE_VERIFIER_KEY);
    localStorage.removeItem(PKCE_STATE_KEY);

    if (!verifier || !state || state !== expectedState) {
      toast.error("Connection state mismatch — please try connecting again.");
      return;
    }

    completeSpotifyAuth({
      data: { code: code!, codeVerifier: verifier, redirectUri: redirectUri() },
    })
      .then((result) => {
        if (!result.ok) {
          toast.error(result.error ?? "Could not connect to Spotify");
          return;
        }
        toast.success(`Connected as ${result.displayName ?? "your Spotify account"}`);
        void queryClient.invalidateQueries();
      })
      .catch(() => toast.error("Could not complete the Spotify connection"));
  }, [queryClient]);

  const connect = useMutation({
    mutationFn: async () => {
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
      const inIframe = window.self !== window.top;
      if (inIframe) {
        const opened = window.open(result.url, "_blank", "noopener,noreferrer");
        if (!opened) {
          throw new Error("Allow pop-ups for this preview, then try connecting again.");
        }
        toast.info("Finish signing in to Spotify in the new tab.");
      } else {
        window.location.href = result.url;
      }
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const disconnect = useMutation({
    mutationFn: () => disconnectSpotify(),
    onSuccess: () => {
      toast.success("Spotify disconnected");
      void queryClient.invalidateQueries();
    },
  });

  const runStep = useMutation({
    mutationFn: (step: "poll" | "import" | "enrich") => runPipelineStep({ data: { step } }),
    onSuccess: () => {
      toast.success("Pipeline run finished");
      void queryClient.invalidateQueries();
      void router.invalidate();
    },
    onError: () => toast.error("That pipeline run failed — check the status panel."),
  });

  const removeJob = useMutation({
    mutationFn: (id: string) => deleteImportJob({ data: { id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["import-jobs"] }),
  });

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const slot = await createImportUpload({ data: { filename: file.name } });
        const { error } = await supabase.storage
          .from("spotify-imports")
          .uploadToSignedUrl(slot.path, slot.token, file);
        if (error) throw new Error(error.message);
        await registerImportJob({ data: { filename: file.name, path: slot.path } });
      }
      toast.success(`Queued ${files.length} file${files.length > 1 ? "s" : ""} for import`);
      void queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const status = connection.data;
  const stats = pipeline.data;
  const enrichPct =
    stats && stats.enrichmentTotal > 0
      ? Math.round((stats.enrichmentResolved / stats.enrichmentTotal) * 100)
      : 0;

  return (
    <AppShell>
      <h1 className="text-2xl font-bold sm:text-3xl">Data & pipeline</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Connect your account, backfill history from your Spotify export, and track enrichment.
      </p>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Panel
          title="Spotify connection"
          description="Live polling picks up your last 50 plays every few minutes."
        >
          {connection.isPending ? (
            <p className="text-sm text-muted-foreground">Checking…</p>
          ) : status?.connected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-success" />
                <div>
                  <p className="text-sm font-medium">{status.displayName ?? "Connected"}</p>
                  <p className="text-xs text-muted-foreground">
                    Last poll {formatRelative(status.poll.lastSuccessAt)} · added{" "}
                    {formatNumber(status.poll.lastAdded)} plays
                  </p>
                </div>
              </div>
              {status.poll.error && (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {status.poll.error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => runStep.mutate("poll")}
                  disabled={runStep.isPending}
                >
                  {runStep.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Poll now
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => disconnect.mutate()}
                  disabled={disconnect.isPending}
                >
                  <Unplug className="h-4 w-4" /> Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Authorise SoundMetrics to read your recently played tracks. Every URI below must be
                registered in your Spotify app (Dashboard → your app → Settings → Redirect URIs →
                Save) — exactly, with no trailing slash. The highlighted one is what this tab sends.
              </p>
              <RedirectUriList />


              <Button onClick={() => connect.mutate()} disabled={connect.isPending}>
                {connect.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
                Connect Spotify
              </Button>
              {status && !status.configured && (
                <p className="text-xs text-destructive">
                  SPOTIFY_CLIENT_ID is not configured on the server yet.
                </p>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title="Enrichment pipeline"
          description="Apple Music supplies catalog genres by ISRC."
        >
          {stats ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-muted-foreground">Catalog enrichment</span>
                  <span className="numeral">{enrichPct}%</span>
                </div>
                <Progress value={enrichPct} className="mt-1.5 h-1.5" />
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <Metric label="Tracks" value={formatNumber(stats.totalTracks)} />
                <Metric label="With ISRC" value={formatNumber(stats.tracksWithIsrc)} />
                <Metric label="Metadata queue" value={formatNumber(stats.metadataPending)} />
                <Metric label="Genres resolved" value={formatNumber(stats.enrichmentResolved)} />
                <Metric label="Genre queue" value={formatNumber(stats.enrichmentPending)} />
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runStep.mutate("enrich")}
                  disabled={runStep.isPending}
                >
                  <Zap className="h-4 w-4" /> Run enrichment batch
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runStep.mutate("import")}
                  disabled={runStep.isPending}
                >
                  <RefreshCw className="h-4 w-4" /> Process import chunk
                </Button>
              </div>
              {status && !status.appleConfigured && (
                <p className="text-xs text-muted-foreground">Apple Music credentials missing.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
        </Panel>
      </div>

      <Panel
        className="mt-4"
        title="Extended streaming history import"
        description="Drop in the Streaming_History_Audio_*.json files from your Spotify data export."
      >
        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void handleFiles(event.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center transition-colors hover:border-primary/60 hover:bg-elevated/50"
        >
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            multiple
            className="hidden"
            onChange={(event) => void handleFiles(event.target.files)}
          />
          {uploading ? (
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          ) : (
            <CloudUpload className="h-6 w-6 text-muted-foreground" />
          )}
          <span className="text-sm font-medium">
            {uploading ? "Uploading…" : "Drop JSON files here or click to browse"}
          </span>
          <span className="text-xs text-muted-foreground">
            Files are parsed in the background and de-duplicated against live plays.
          </span>
        </label>

        <div className="mt-5">
          {jobs.data?.length ? (
            <ul className="divide-y divide-border">
              {jobs.data.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{job.filename}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(job.created_at)} ·{" "}
                      {formatNumber(job.inserted_rows ?? 0)} inserted /{" "}
                      {formatNumber(job.processed_rows ?? 0)} read of{" "}
                      {formatNumber(job.total_rows ?? 0)} rows
                    </span>
                    {job.error && (
                      <span className="mt-1 block text-xs text-destructive">{job.error}</span>
                    )}
                  </span>
                  <Badge variant="outline" className={STATUS_TONE[job.status] ?? ""}>
                    {job.status}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeJob.mutate(job.id)}
                    disabled={removeJob.isPending}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No imports yet"
              hint="Request your extended streaming history from Spotify privacy settings — it arrives as a set of JSON files."
            />
          )}
        </div>

        {coverage.data && coverage.data.totalPlays > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">
            History spans {formatDateTime(coverage.data.earliest)} →{" "}
            {formatDateTime(coverage.data.latest)} ·{" "}
            {formatNumber(coverage.data.importPlays)} imported and{" "}
            {formatNumber(coverage.data.livePlays)} live-polled plays.
          </p>
        )}
      </Panel>
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="numeral text-lg font-semibold">{value}</dd>
    </div>
  );
}

function redirectUri(): string {
  return `${window.location.origin}/data`;
}

const PROJECT_ID = "bfc8631d-0190-4537-8bc6-afb57a298576";

function RedirectUriList() {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => setCurrent(redirectUri()), []);

  const uris = [
    `https://${PROJECT_ID}.lovableproject.com/data`,
    `https://id-preview--${PROJECT_ID}.lovable.app/data`,
    `https://project--${PROJECT_ID}-dev.lovable.app/data`,
  ];
  const all = current && !uris.includes(current) ? [current, ...uris] : uris;

  return (
    <ul className="space-y-1">
      {all.map((uri) => {
        const active = uri === current;
        return (
          <li
            key={uri}
            className={`flex items-center gap-2 rounded border px-2 py-1 ${
              active ? "border-primary/60 bg-elevated" : "border-border/60"
            }`}
          >
            <code className="flex-1 break-all font-mono text-[11px]">{uri}</code>
            {active && <span className="text-[10px] uppercase text-primary">this tab</span>}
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
        );
      })}
    </ul>
  );
}

