// Development-only task state for local video clipping when the optional local
// Postgres process is not running. Production always persists clip jobs in DB.

export interface LocalClipRuntimeJob {
  jobId: string;
  context: string;
  createdAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __engintelLocalClipRuntimeJobs: Map<string, LocalClipRuntimeJob> | undefined;
}

const runtimeJobs = globalThis.__engintelLocalClipRuntimeJobs ??= new Map<string, LocalClipRuntimeJob>();

export function isLocalClipRuntimeFallbackEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

export function registerLocalClipRuntimeJob(job: LocalClipRuntimeJob): void {
  runtimeJobs.set(job.jobId, job);
  const cleanupTimer = setTimeout(() => runtimeJobs.delete(job.jobId), 30 * 60_000);
  cleanupTimer.unref?.();
}

export function getLocalClipRuntimeJob(jobId: string): LocalClipRuntimeJob | null {
  return runtimeJobs.get(jobId) || null;
}
