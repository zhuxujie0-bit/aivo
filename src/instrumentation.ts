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
//
// Runtime: the app runs as a long-lived Node process under pm2 on the ECS, so a
// setInterval here lives for the life of the server. (On Vercel serverless this
// would not persist — but production is the ECS Node process; documented in the
// contract.) Guarded so HMR / a double register() can't start two intervals.
//
// register() must stay dynamic-import only for node-runtime modules (pg) so the
// edge runtime build doesn't try to bundle them.

const SWEEP_INTERVAL_MS = 45_000; // every 45s — between the client's 5s poll and the job's minutes-long runtime
const STALE_AFTER_SECS = 20; // only sweep jobs at least this old (give the client poll first crack)
const BATCH = 25; // cap rows captured per pass

// Module-level guard: survive a double register()/HMR so we never run two timers.
let started = false;

export async function register(): Promise<void> {
  // Only the Node.js server runtime has pg + fetch-to-provider; skip on edge.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (started) return;
  started = true;

  // ── 全局兜底:任何逃逸的拒绝/异常都不许杀进程(否则 pm2 重启 → 全部活跃连接掉线 →
  // 浏览器 "TypeError: network error")。典型来源:SSE 客户端中途断开 → ReadableStream 被
  // cancel → finally 里的 controller.close() 在已关闭的流上抛 TypeError。这层把"进程退出"
  // 变成"记一条日志、继续服务"。`started` 守卫保证 HMR/双 register 不会重复挂监听。
  process.on("unhandledRejection", (reason) => {
    console.error("[unhandledRejection]", reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
  });
  process.on("uncaughtException", (err) => {
    console.error("[uncaughtException]", err instanceof Error ? (err.stack ?? err.message) : String(err));
  });

  // Defer the heavy imports (pg, fal client) to runtime so they never land in an
  // edge bundle. Resolved once; the closures below reuse them.
  const { findPending } = await import("@/lib/generated-assets");
  const { captureVideoAsset } = await import("@/lib/generation-capture");

  let running = false; // re-entrancy guard: skip a tick if the previous pass is still going

  async function sweep(): Promise<void> {
    if (running) return;
    running = true;
    try {
      const pending = await findPending("video", STALE_AFTER_SECS, BATCH);
      if (pending.length === 0) return;
      console.log(`[sweeper] capturing ${pending.length} pending video job(s)`);
      // Sequential — keeps provider-poll concurrency low and avoids hammering
      // Ark/fal; the batch is small and runs every 45s.
      for (const asset of pending) {
        try {
          const outcome = await captureVideoAsset(asset);
          if (outcome.status !== "IN_PROGRESS") {
            console.log(
              `[sweeper] ${asset.request_id?.slice(0, 12)} → ${outcome.status}`,
            );
          }
        } catch (err) {
          // captureVideoAsset already swallows, but belt-and-suspenders so one
          // bad row never aborts the rest of the batch.
          console.error("[sweeper] capture error:", String(err));
        }
      }
    } catch (err) {
      console.error("[sweeper] pass failed:", String(err));
    } finally {
      running = false;
    }
  }

  // Kick one pass shortly after boot, then on the interval. unref() so the timer
  // never keeps the process alive on its own (matters for graceful shutdown).
  const timer = setInterval(() => {
    void sweep();
  }, SWEEP_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();

  console.log(`[sweeper] started — every ${SWEEP_INTERVAL_MS / 1000}s`);
}
