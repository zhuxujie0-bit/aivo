// Next.js instrumentation — register() runs ONCE on server boot. We use it to
// start a background "capture sweeper" that guarantees the core invariant of the
// generation-persist fix:
//
//   Once a video job is submitted to fal / Ark, its result WILL be captured and
//   persisted to the user's assets — even if the client never returns to poll.
//
// Image generation is synchronous (persisted inline in /api/generate-stream), so
// the sweeper only handles the async video jobs (generate-ark / generate-veo3),
// whose results are otherwise captured by the client polling /api/video-status.
// When the user leaves mid-generation, the client stops polling; this sweeper
// finds those abandoned `pending` rows and captures them server-side.

const SWEEP_INTERVAL_MS = 45_000;
const STALE_AFTER_SECS = 20;
const BATCH = 25;

let started = false;
const IGNORABLE_ABORT =
  /ECONNRESET|aborted|socket hang up|AbortError|network error/i;

export async function registerNodeInstrumentation(): Promise<void> {
  if (started) return;
  const { ensureSingleDeviceSessionSchema } = await import("@/lib/session-schema");
  await ensureSingleDeviceSessionSchema();
  const { ensureGeneratedAssetsSchema } = await import("@/lib/generated-assets-schema");
  await ensureGeneratedAssetsSchema();
  const { ensureEnterpriseSchema } = await import("@/lib/enterprise-schema");
  await ensureEnterpriseSchema();
  const { ensurePublicMediaSchema } = await import(
    "@/lib/public-api/schema"
  );
  await ensurePublicMediaSchema();
  const { ensureClipLargeUploadSchema } = await import(
    "@/lib/clip-large-upload-schema"
  );
  await ensureClipLargeUploadSchema();
  const { startClipLargeWorker } = await import("@/lib/clip-large-worker");
  startClipLargeWorker();
  started = true;

  process.on("unhandledRejection", (reason) => {
    const msg = reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
    if (IGNORABLE_ABORT.test(msg)) {
      console.warn("[unhandledRejection:ignored-abort]", msg);
      return;
    }
    console.error("[unhandledRejection]", msg);
  });
  process.on("uncaughtException", (err) => {
    const msg = err instanceof Error ? (err.stack ?? err.message) : String(err);
    if (IGNORABLE_ABORT.test(msg)) {
      console.warn("[uncaughtException:ignored-abort]", msg);
      return;
    }
    console.error("[uncaughtException]", msg);
  });

  const {
    findPending,
    reconcilePendingSpokespersonAssets,
  } = await import("@/lib/generated-assets");
  const { captureVideoAsset } = await import("@/lib/generation-capture");
  const { sweepPublicMediaJobs } = await import(
    "@/lib/public-api/media-job-service"
  );

  let running = false;

  async function sweep(): Promise<void> {
    if (running) return;
    running = true;
    try {
      const publicJobs = await sweepPublicMediaJobs();
      if (publicJobs > 0) {
        console.log(`[sweeper] refreshed ${publicJobs} public media job(s)`);
      }
      const rebound = await reconcilePendingSpokespersonAssets();
      if (rebound > 0) {
        console.log(`[sweeper] repaired ${rebound} spokesperson video asset bind(s)`);
      }
      const pending = await findPending("video", STALE_AFTER_SECS, BATCH);
      if (pending.length === 0) return;
      console.log(`[sweeper] capturing ${pending.length} pending video job(s)`);
      for (const asset of pending) {
        try {
          const outcome = await captureVideoAsset(asset);
          if (outcome.status !== "IN_PROGRESS") {
            console.log(
              `[sweeper] ${asset.request_id?.slice(0, 12)} → ${outcome.status}`,
            );
          }
        } catch (err) {
          console.error("[sweeper] capture error:", String(err));
        }
      }
    } catch (err) {
      console.error("[sweeper] pass failed:", String(err));
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => {
    void sweep();
  }, SWEEP_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();

  void sweep();

  console.log(`[sweeper] started — every ${SWEEP_INTERVAL_MS / 1000}s`);
}
