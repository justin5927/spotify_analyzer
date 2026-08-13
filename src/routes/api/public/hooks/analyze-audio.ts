import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest, jsonResponse } from "@/lib/cron-auth";

export const Route = createFileRoute("/api/public/hooks/analyze-audio")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = authorizeCronRequest(request);
        if (denied) return denied;

        const { runAudioAnalysisBatch } = await import("@/lib/pipeline.server");
        const result = await runAudioAnalysisBatch();
        return jsonResponse(result);
      },
    },
  },
});
