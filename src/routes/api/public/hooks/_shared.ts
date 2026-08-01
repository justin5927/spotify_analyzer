import { createFileRoute } from "@tanstack/react-router";

/** Shared guard for cron-invoked hooks: requires the project apikey header. */
export function authorizeCronRequest(request: Request): Response | null {
  const provided = request.headers.get("apikey") ?? request.headers.get("x-api-key");
  const expected = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!expected || provided !== expected) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return null;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// This module is a helper for sibling hook routes; the route itself is unused.
export const Route = createFileRoute("/api/public/hooks/_shared")({
  server: {
    handlers: {
      GET: async () => jsonResponse({ ok: true }),
    },
  },
});
