import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest, jsonResponse } from "@/lib/cron-auth";

export const Route = createFileRoute("/api/public/hooks/enrich-tracks")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = authorizeCronRequest(request);
        if (denied) return denied;

        const { runEnrichmentBatch } = await import("@/lib/pipeline.server");
        const result = await runEnrichmentBatch();
        return jsonResponse(result);
      },
    },
  },
});
