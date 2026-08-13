import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Issues a short-lived signed upload URL so large export files go straight to storage. */
export const createImportUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ filename: z.string().min(1).max(300) }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const safeName = data.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const path = `${context.userId}/${crypto.randomUUID()}-${safeName}`;

    const { data: signed, error } = await supabaseAdmin.storage
      .from("spotify-imports")
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error(error?.message ?? "Could not prepare upload");

    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

/** Queues an uploaded file for background parsing. */
export const registerImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({ filename: z.string().min(1).max(300), path: z.string().min(1).max(400) }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only the owner's own upload slot may be registered.
    if (!data.path.startsWith(`${context.userId}/`)) throw new Error("Invalid upload path");

    const { data: job, error } = await supabaseAdmin
      .from("import_jobs")
      .insert({
        user_id: context.userId,
        filename: data.filename,
        storage_path: data.path,
        status: "queued",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: job.id };
  });

export const listImportJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("import_jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);
    return data ?? [];
  });

export const deleteImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("import_jobs")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    return { ok: true };
  });

/** Manual "run now" triggers so the user never has to wait for the next cron tick. */
export const runPipelineStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ step: z.enum(["poll", "import", "enrich", "audio"]) }))
  .handler(async ({ data, context }) => {
    const pipeline = await import("@/lib/pipeline.server");
    if (data.step === "poll") return { result: await pipeline.pollRecentlyPlayed(context.userId) };
    if (data.step === "import") return { result: await pipeline.processImportBatch() };
    if (data.step === "audio") return { result: await pipeline.runAudioAnalysisBatch() };
    return { result: await pipeline.runEnrichmentBatch() };
  });
