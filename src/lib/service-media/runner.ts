import { rehostAssetUrlsStrict } from "@/lib/object-storage";
import {
  refundServiceMediaJobIfNeeded,
  startServiceMediaRefundReconciler,
} from "@/lib/service-media/billing";
import { executeServiceMediaOperation } from "@/lib/service-media/operations";
import {
  claimServiceMediaJob,
  failStaleRunningServiceMediaJobs,
  markServiceMediaJobFailed,
  markServiceMediaJobSucceeded,
  recordServiceMediaLedger,
  type ServiceMediaJob,
} from "@/lib/service-media/store";
import type { ServiceMediaResult } from "@/lib/service-media/contracts";

type ProviderFailure = "PROVIDER_NOT_CONFIGURED" | "PROVIDER_RATE_LIMITED" | "PROVIDER_REQUEST_FAILED";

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

export interface ServiceMediaRunnerDependencies {
  claimJob(id: string): Promise<ServiceMediaJob | null>;
  executeOperation(job: ServiceMediaJob): Promise<ServiceMediaResult>;
  rehostOutputs(assetId: string, urls: string[]): Promise<{ urls: string[] }>;
  markSucceeded(id: string, result: ServiceMediaResult): Promise<ServiceMediaJob | null>;
  markFailed(
    id: string,
    code: ProviderFailure,
    message: string,
  ): Promise<ServiceMediaJob | null>;
  refund(id: string): Promise<void>;
}

export function createServiceMediaRunner(dependencies: ServiceMediaRunnerDependencies) {
  async function run(jobId: string): Promise<void> {
    const job = await dependencies.claimJob(jobId);
    if (!job || job.state !== "running") return;

    try {
      const result = await dependencies.executeOperation(job);
      const hosted = await dependencies.rehostOutputs(job.id, result.outputUrls);
      const finalJob = await dependencies.markSucceeded(job.id, {
        ...result,
        outputUrls: hosted.urls,
      });
      if (finalJob && ["failed", "cancelled"].includes(finalJob.state)) {
        await dependencies.refund(job.id);
      }
    } catch (error) {
      const failure = publicProviderFailure(error);
      const finalJob = await dependencies.markFailed(job.id, failure.code, failure.message);
      if (finalJob && ["failed", "cancelled"].includes(finalJob.state)) {
        await dependencies.refund(job.id);
      }
    }
  }

  return { run };
}

const serviceMediaRunner = createServiceMediaRunner({
  claimJob: claimServiceMediaJob,
  executeOperation: executeServiceMediaOperation,
  rehostOutputs: rehostAssetUrlsStrict,
  markSucceeded: markServiceMediaJobSucceeded,
  markFailed: markServiceMediaJobFailed,
  refund: refundServiceMediaJobIfNeeded,
});

/** Runs one queued job. All provider details remain inside the server process. */
export const runServiceMediaJob = serviceMediaRunner.run;

export interface ServiceMediaRecoveryDependencies {
  failStaleJobs(): Promise<string[]>;
  refund(id: string): Promise<void>;
}

export function createServiceMediaRecovery(dependencies: ServiceMediaRecoveryDependencies) {
  async function reconcile(): Promise<void> {
    const failedIds = await dependencies.failStaleJobs();
    for (const id of failedIds) {
      await dependencies.refund(id);
    }
  }

  return { reconcile };
}

function runningStaleSeconds(): number {
  const configured = Number(process.env.SERVICE_MEDIA_RUNNING_STALE_SECONDS ?? "1800");
  return Number.isFinite(configured) ? Math.max(60, Math.trunc(configured)) : 1_800;
}

const serviceMediaRecovery = createServiceMediaRecovery({
  failStaleJobs: () => failStaleRunningServiceMediaJobs(runningStaleSeconds()),
  refund: refundServiceMediaJobIfNeeded,
});

export const reconcileStaleServiceMediaJobs = serviceMediaRecovery.reconcile;

type RecoveryGlobal = typeof globalThis & {
  __aivoServiceMediaRecoveryReconciler?: ReturnType<typeof setInterval>;
};

export function startServiceMediaRecoveryReconciler(): void {
  const shared = globalThis as RecoveryGlobal;
  if (shared.__aivoServiceMediaRecoveryReconciler) return;

  const run = () => {
    void reconcileStaleServiceMediaJobs().catch((error) => {
      console.error("[service-media] stale task reconciliation failed", error);
    });
  };
  const initial = setTimeout(run, 0);
  initial.unref?.();
  const interval = setInterval(run, 60_000);
  interval.unref?.();
  shared.__aivoServiceMediaRecoveryReconciler = interval;
}

startServiceMediaRefundReconciler();
startServiceMediaRecoveryReconciler();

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
