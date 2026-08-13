import { createFileRoute } from "@tanstack/react-router";

// Apple's preview CDN does not send CORS headers, so the browser lane streams
// clips through here. Locked to Apple hosts so this can't be used as an open proxy.
const ALLOWED_HOSTS = [/\.mzstatic\.com$/, /\.apple\.com$/];

export const Route = createFileRoute("/api/public/preview-audio")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const target = new URL(request.url).searchParams.get("url");
        if (!target) return new Response("Missing url", { status: 400 });

        let parsed: URL;
        try {
          parsed = new URL(target);
        } catch {
          return new Response("Invalid url", { status: 400 });
        }

        if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.some((rx) => rx.test(parsed.hostname))) {
          return new Response("Host not allowed", { status: 403 });
        }

        const upstream = await fetch(parsed.toString());
        if (!upstream.ok || !upstream.body) {
          return new Response(`Preview fetch failed (${upstream.status})`, { status: 502 });
        }

        return new Response(upstream.body, {
          headers: {
            "Content-Type": upstream.headers.get("content-type") ?? "audio/mp4",
            "Cache-Control": "public, max-age=86400",
            "Access-Control-Allow-Origin": "*",
          },
        });
      },
    },
  },
});
