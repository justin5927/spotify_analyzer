import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest, jsonResponse } from "@/lib/cron-auth";

export const Route = createFileRoute("/api/public/hooks/poll-spotify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = authorizeCronRequest(request);
        if (denied) return denied;

        const { pollRecentlyPlayed } = await import("@/lib/pipeline.server");
        const result = await pollRecentlyPlayed();
        return jsonResponse(result);
      },
    },
  },
});
