import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Stores a feature idea or bug report from the signed-in user. */
export const submitFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      kind: z.enum(["feature", "bug"]),
      title: z.string().min(1).max(120),
      description: z.string().max(2000).nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.from("feedback_submissions").insert({
      user_id: context.userId,
      kind: data.kind,
      title: data.title,
      description: data.description ?? null,
    });
    if (error) throw new Error(error.message);

    return { ok: true };
  });
