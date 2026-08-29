import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Bug, Lightbulb, Loader2, Map, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/feedback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Feedback & Roadmap — SoundMetrics" },
      {
        name: "description",
        content:
          "See what's coming next to SoundMetrics, suggest new features, and report bugs.",
      },
      { property: "og:title", content: "Feedback & Roadmap — SoundMetrics" },
      {
        property: "og:description",
        content:
          "See what's coming next to SoundMetrics, suggest new features, and report bugs.",
      },
    ],
  }),
  component: FeedbackPage,
});

const UPCOMING: { title: string; detail: string; tag: string }[] = [
  {
    title: "Listening streaks & milestones",
    detail: "Track consecutive-day listening streaks and celebrate lifetime milestones.",
    tag: "Planned",
  },
  {
    title: "Wrapped-style yearly recap",
    detail: "An end-of-year summary with your top tracks, artists, and listening patterns.",
    tag: "Planned",
  },
  {
    title: "Mood-based playlist presets",
    detail: "One-tap playlist builder presets like Focus, Workout, and Wind Down.",
    tag: "Exploring",
  },
  {
    title: "Friend listening comparisons",
    detail: "Compare taste overlap with friends who also use SoundMetrics.",
    tag: "Exploring",
  },
  {
    title: "Export charts as images",
    detail: "Download any chart as a shareable image.",
    tag: "Exploring",
  },
];

type RequestRow = {
  id: string;
  kind: "feature" | "bug";
  title: string;
  description: string | null;
  status: string;
  created_at: string;
};

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  planned: "Planned",
  in_progress: "In progress",
  done: "Done",
  closed: "Closed",
};

function FeedbackPage() {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<"feature" | "bug">("feature");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const requestsQuery = useQuery({
    queryKey: ["feature-requests"],
    queryFn: async (): Promise<RequestRow[]> => {
      const { data, error } = await supabase
        .from("feature_requests")
        .select("id, kind, title, description, status, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as RequestRow[];
    },
  });

  const submit = useMutation({
    mutationFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      const { error } = await supabase.from("feature_requests").insert({
        user_id: user.id,
        kind,
        title: title.trim(),
        description: description.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle("");
      setDescription("");
      toast.success(kind === "bug" ? "Bug reported — thanks!" : "Suggestion submitted — thanks!");
      void queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
    },
    onError: (err) => toast.error(err.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("feature_requests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["feature-requests"] }),
    onError: (err) => toast.error(err.message),
  });

  const rows = requestsQuery.data ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Feedback & Roadmap</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            See what's coming, suggest features, and report bugs.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Upcoming features"
            description="What we're planning to build next."
          >
            <ul className="space-y-3">
              {UPCOMING.map((item) => (
                <li
                  key={item.title}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-elevated/40 p-3"
                >
                  <div className="flex items-start gap-3">
                    <Map className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                    {item.tag}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="Suggest a feature or report a bug"
            description="Your ideas shape the roadmap."
          >
            <div className="space-y-3">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={kind === "feature" ? "default" : "outline"}
                  onClick={() => setKind("feature")}
                >
                  <Lightbulb className="mr-1.5 h-3.5 w-3.5" /> Feature idea
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={kind === "bug" ? "default" : "outline"}
                  onClick={() => setKind("bug")}
                >
                  <Bug className="mr-1.5 h-3.5 w-3.5" /> Bug report
                </Button>
              </div>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === "bug" ? "What went wrong?" : "What would you like to see?"}
                maxLength={120}
              />
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  kind === "bug"
                    ? "Steps to reproduce, what you expected, and what actually happened…"
                    : "Tell us more about your idea…"
                }
                rows={4}
                maxLength={2000}
              />
              <Button
                onClick={() => submit.mutate()}
                disabled={!title.trim() || submit.isPending}
                className="w-full sm:w-auto"
              >
                {submit.isPending ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-1.5 h-4 w-4" />
                )}
                Submit
              </Button>
            </div>
          </Panel>
        </div>

        <Panel title="Your submissions" description="Track the status of things you've sent in.">
          {requestsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="Nothing yet"
              hint="Suggest a feature or report a bug above and it will show up here."
            />
          ) : (
            <ul className="divide-y divide-border/60">
              {rows.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex items-start gap-3">
                    {row.kind === "bug" ? (
                      <Bug className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    ) : (
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    )}
                    <div>
                      <p className="text-sm font-medium">{row.title}</p>
                      {row.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{row.description}</p>
                      )}
                      <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {new Date(row.created_at).toLocaleDateString()} ·{" "}
                        {row.kind === "bug" ? "Bug" : "Feature"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-elevated px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {STATUS_LABEL[row.status] ?? row.status}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Delete"
                      onClick={() => remove.mutate(row.id)}
                      disabled={remove.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="sr-only">Delete</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
