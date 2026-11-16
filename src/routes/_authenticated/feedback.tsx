import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bug, Lightbulb, Loader2, Mail, Map, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { submitFeedback } from "@/lib/feedback.functions";

export const Route = createFileRoute("/_authenticated/feedback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Feedback & Roadmap — Aoide" },
      {
        name: "description",
        content:
          "See what's coming next to Aoide, suggest new features, report bugs, and join the update list.",
      },
      { property: "og:title", content: "Feedback & Roadmap — Aoide" },
      {
        property: "og:description",
        content:
          "See what's coming next to Aoide, suggest new features, report bugs, and join the update list.",
      },
    ],
  }),
  component: FeedbackPage,
});

type RoadmapItem = {
  id: string;
  title: string;
  detail: string | null;
  tag: string;
};

function FeedbackPage() {
  const [kind, setKind] = useState<"feature" | "bug">("feature");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState("");

  const roadmapQuery = useQuery({
    queryKey: ["roadmap-items"],
    queryFn: async (): Promise<RoadmapItem[]> => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, title, detail, tag")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as RoadmapItem[];
    },
  });

  const submitServerFn = useServerFn(submitFeedback);

  const submit = useMutation({
    mutationFn: async () => {
      const trimmedTitle = title.trim();
      const trimmedDescription = description.trim();

      if (!trimmedTitle) {
        throw new Error("Please add a title before submitting.");
      }

      await submitServerFn({
        data: {
          kind,
          title: trimmedTitle,
          description: trimmedDescription || null,
        },
      });
    },
    onSuccess: () => {
      setTitle("");
      setDescription("");
      toast.success(kind === "bug" ? "Bug reported — thanks!" : "Suggestion submitted — thanks!");
    },
    onError: (err) => toast.error(err.message),
  });

  const subscribe = useMutation({
    mutationFn: async () => {
      const value = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("Enter a valid email address");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in to subscribe");
      const { error } = await supabase
        .from("email_subscribers")
        .insert({ email: value, user_id: user.id, source: "feedback_page" });
      if (error && error.code !== "23505") throw error;
    },
    onSuccess: () => {
      setEmail("");
      toast.success("You're on the list — we'll keep you posted.");
    },
    onError: (err) => toast.error(err.message),
  });

  const roadmap = roadmapQuery.data ?? [];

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
          <Panel title="Upcoming features" description="What we're planning to build next.">
            {roadmapQuery.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : roadmap.length === 0 ? (
              <EmptyState title="Nothing on the roadmap yet" hint="Check back soon." />
            ) : (
              <ul className="space-y-3">
                {roadmap.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-elevated/40 p-3"
                  >
                    <div className="flex items-start gap-3">
                      <Map className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div>
                        <p className="text-sm font-medium">{item.title}</p>
                        {item.detail && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {item.tag}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <div className="space-y-6">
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

            <Panel
              title="Get update emails"
              description="Occasional notes when new features ship."
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  maxLength={200}
                />
                <Button
                  onClick={() => subscribe.mutate()}
                  disabled={!email.trim() || subscribe.isPending}
                  className="shrink-0"
                >
                  {subscribe.isPending ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="mr-1.5 h-4 w-4" />
                  )}
                  Join list
                </Button>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
