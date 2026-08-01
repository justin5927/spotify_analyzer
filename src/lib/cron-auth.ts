/** Shared guard + response helper for cron-invoked public hook routes. */

export function authorizeCronRequest(request: Request): Response | null {
  const provided = request.headers.get("apikey") ?? request.headers.get("x-api-key");
  const expected = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!expected || provided !== expected) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  return null;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
