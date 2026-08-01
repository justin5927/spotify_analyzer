import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest, jsonResponse } from "@/lib/cron-auth";

export const Route = createFileRoute("/api/public/hooks/process-imports")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = authorizeCronRequest(request);
        if (denied) return denied;

        const { processImportBatch } = await import("@/lib/pipeline.server");
        const result = await processImportBatch();
        return jsonResponse(result);
      },
    },
  },
});
