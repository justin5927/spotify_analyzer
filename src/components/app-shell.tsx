import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, Disc3, ListMusic, LogOut, MessageSquarePlus, Radio, Settings2, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const NAV = [
  { to: "/", label: "Overview", icon: Activity },
  { to: "/library", label: "Library", icon: Disc3 },
  { to: "/patterns", label: "Patterns", icon: Radio },
  { to: "/explore", label: "Explore", icon: Sparkles },
  { to: "/playlists", label: "Playlists", icon: ListMusic },
  { to: "/data", label: "Data", icon: Settings2 },
  { to: "/feedback", label: "Feedback", icon: MessageSquarePlus },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      const meta = data.user?.user_metadata as { display_name?: string } | undefined;
      setName(meta?.display_name ?? null);
    });
  }, []);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Activity className="h-4.5 w-4.5 text-primary-foreground" strokeWidth={2.5} />
            </span>
            <span className="font-display text-[15px] font-bold tracking-tight">
              Sound<span className="text-muted-foreground">Metrics</span>
            </span>
          </Link>

          <nav className="scrollbar-slim -mx-1 flex flex-1 items-center gap-1 overflow-x-auto px-1">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground data-[status=active]:bg-elevated data-[status=active]:text-foreground"
                activeOptions={{ exact: item.to === "/" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {name && (
              <span className="hidden text-sm text-muted-foreground sm:inline">{name}</span>
            )}
            <Button size="sm" variant="ghost" onClick={() => void signOut()} title="Sign out">
              <LogOut className="h-4 w-4" />
              <span className="sr-only">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6">{children}</main>

      <footer className="border-t border-border/70 py-8 text-center text-xs text-muted-foreground">
        Listening data from Spotify · catalog and genres from Apple Music
      </footer>
    </div>
  );
}
