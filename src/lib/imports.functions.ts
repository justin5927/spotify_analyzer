import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Issues a short-lived signed upload URL so large export files go straight to storage. */
export const createImportUpload = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ filename: z.string().min(1).max(300) }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const safeName = data.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const path = `${crypto.randomUUID()}-${safeName}`;

    const { data: signed, error } = await supabaseAdmin.storage
      .from("spotify-imports")
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error(error?.message ?? "Could not prepare upload");

    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

/** Queues an uploaded file for background parsing. */
export const registerImportJob = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ filename: z.string().min(1).max(300), path: z.string().min(1).max(400) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: job, error } = await supabaseAdmin
      .from("import_jobs")
      .insert({ filename: data.filename, storage_path: data.path, status: "queued" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: job.id };
  });

export const listImportJobs = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("import_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);
  return data ?? [];
});

export const deleteImportJob = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("import_jobs").delete().eq("id", data.id);
    return { ok: true };
  });

/** Manual "run now" triggers so the user never has to wait for the next cron tick. */
export const runPipelineStep = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ step: z.enum(["poll", "import", "enrich"]) }).parse(data))
  .handler(async ({ data }) => {
    const pipeline = await import("@/lib/pipeline.server");
    if (data.step === "poll") return { result: await pipeline.pollRecentlyPlayed() };
    if (data.step === "import") return { result: await pipeline.processImportBatch() };
    return { result: await pipeline.runEnrichmentBatch() };
  });
