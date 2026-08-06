import { rehostAssetUrls } from "@/lib/object-storage";
import {
  refundServiceMediaJobIfNeeded,
  startServiceMediaRefundReconciler,
} from "@/lib/service-media/billing";
import { executeServiceMediaOperation } from "@/lib/service-media/operations";
import {
  claimServiceMediaJob,
  markServiceMediaJobFailed,
  markServiceMediaJobSucceeded,
  recordServiceMediaLedger,
} from "@/lib/service-media/store";

type ProviderFailure = "PROVIDER_NOT_CONFIGURED" | "PROVIDER_RATE_LIMITED" | "PROVIDER_REQUEST_FAILED";

startServiceMediaRefundReconciler();

function publicProviderFailure(error: unknown): { code: ProviderFailure; message: string } {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/not configured|missing (?:api )?key|configuration/i.test(message)) {
    return { code: "PROVIDER_NOT_CONFIGURED", message: "A media provider is not configured" };
  }
  if (/\b429\b|rate.?limit|too many requests/i.test(message)) {
    return { code: "PROVIDER_RATE_LIMITED", message: "The media provider is temporarily rate limited" };
  }
  return { code: "PROVIDER_REQUEST_FAILED", message: "The media provider could not complete this request" };
}

/** Runs one queued job. All provider details remain inside the server process. */
export async function runServiceMediaJob(jobId: string): Promise<void> {
  const job = await claimServiceMediaJob(jobId);
  if (!job || job.state !== "running") return;

  try {
    const result = await executeServiceMediaOperation(job);
    const hosted = await rehostAssetUrls(job.id, result.outputUrls);
    const finalJob = await markServiceMediaJobSucceeded(job.id, { ...result, outputUrls: hosted.urls });
    if (finalJob?.state === "cancelled") await refundServiceMediaJobIfNeeded(job.id);
  } catch (error) {
    const failure = publicProviderFailure(error);
    await markServiceMediaJobFailed(job.id, failure.code, failure.message);
    await refundServiceMediaJobIfNeeded(job.id);
  }
}

/**
 * Queue after the HTTP response path has persisted the job. The durable state
 * permits a process-level worker/reconciler to safely pick it up again later.
 */
export function scheduleServiceMediaJob(jobId: string): void {
  setTimeout(() => {
    void runServiceMediaJob(jobId).catch((error) => {
      // State transitions persist audit entries via recordServiceMediaLedger in
      // the store. If that persistence path itself is unavailable there is no
      // safe browser-user fallback or provider retry to perform here.
      void recordServiceMediaLedger;
      console.error("[service-media] background task runner stopped", error);
    });
  }, 0);
}
