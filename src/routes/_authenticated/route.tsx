import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { BackgroundWorker } from "@/components/background-worker";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: () => (
    <BackgroundWorker>
      <Outlet />
    </BackgroundWorker>
  ),
  // A protected fetch can still 401 if the session expires mid-session; send
  // the user back to sign-in instead of leaving a blank error screen.
  errorComponent: AuthErrorFallback,
});

function AuthErrorFallback({ error }: { error: Error }) {
  const router = useRouter();
  const unauthorized = /unauthorized/i.test(error.message);

  useEffect(() => {
    if (!unauthorized) return;
    void supabase.auth.signOut().finally(() => {
      void router.navigate({ to: "/auth", replace: true });
    });
  }, [unauthorized, router]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 text-center">
      <p className="text-sm text-muted-foreground">
        {unauthorized ? "Your session expired — returning to sign-in…" : error.message}
      </p>
    </main>
  );
}
