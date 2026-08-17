import crypto from "node:crypto";
import { cancelFalQueueRequest, enqueueFalQueueRequest } from "@/lib/fal-queue";
import { selectVideoModel } from "@/lib/fal-media";
import { IMAGE_COST } from "@/lib/credit-costs";
import { InsufficientCreditsError } from "@/lib/credits";
import {
  chargeCreditsFromSource,
  getEffectiveCreditBalance,
  refundCreditsToSource,
  refundEffectiveCredits,
} from "@/lib/enterprise-credits";
import { resolveMediaProviderForUseCase } from "@/lib/media-provider-config";
import {
  PublicApiError,
  type CreatePosterJobCommand,
  type CreateVideoJobCommand,
  type PublicMediaJobView,
} from "@/lib/public-api/contracts";
import {
  claimPublicMediaJobSubmission,
  createOrGetPublicMediaJob,
  deleteUnbilledPublicMediaJob,
  findPendingPublicMediaJobs,
  findPublicMediaJob,
  setPublicMediaJobCancelled,
  setPublicMediaJobFailed,
  setPublicMediaJobProvider,
  setPublicMediaJobSubmitting,
  setPublicMediaJobBilling,
  setPublicMediaJobCharged,
  setPublicMediaJobRefunded,
  withLockedPublicMediaJob,
  type PublicMediaJobRecord,
} from "@/lib/public-api/media-job-store";
import { refreshPublicMediaJob } from "@/lib/public-api/media-job-runner";
import {
  buildPublicMediaProviderCallbackUrl,
} from "@/lib/public-api/provider-callback";
import type { PublicApiPrincipal } from "@/lib/public-api/service-auth";
import { open, seal } from "@/lib/seal";

function publicMediaChargeRef(jobId: string): string {
  const digest = crypto.createHash("sha256").update(jobId).digest("hex").slice(0, 40);
  return `pm:${digest}`;
}

type PublicVideoJobRecord = PublicMediaJobRecord & {
  operation: CreateVideoJobCommand["operation"];
  request: CreateVideoJobCommand;
};

type PublicPosterJobRecord = PublicMediaJobRecord & {
  operation: "poster";
  request: CreatePosterJobCommand;
};

function isVideoJob(job: PublicMediaJobRecord): job is PublicVideoJobRecord {
  return job.operation !== "poster";
}

function isPosterJob(job: PublicMediaJobRecord): job is PublicPosterJobRecord {
  return job.operation === "poster";
}

function videoSelection(job: PublicVideoJobRecord) {
  return selectVideoModel({
    prompt: job.request.request.prompt,
    images: job.request.request.imageUrls,
    model: job.request.request.model ?? "auto",
    ratio: job.request.request.aspectRatio,
    duration: job.request.request.duration,
  });
}

function publicMediaCost(job: PublicMediaJobRecord): number {
  return isVideoJob(job) ? videoSelection(job).cost : IMAGE_COST;
}

function publicMediaChargeReason(job: PublicMediaJobRecord): string {
  return `public-media:${job.operation}`;
}

async function refundTerminalPublicMediaJob(
  job: PublicMediaJobRecord,
): Promise<void> {
  if (
    job.creditState !== "charged" ||
    (
      job.state !== "failed"
      && !(job.state === "cancelled" && !job.providerRequestId)
    ) ||
    !job.creditUserId ||
    !job.creditRef ||
    job.creditAmount <= 0
  ) {
    return;
  }
  const refunded = job.creditSource
    ? await refundCreditsToSource(
        job.creditUserId,
        job.creditAmount,
        `refund:public-media:${job.operation}`,
        `refund:${job.creditRef}`,
        job.creditRef,
        job.creditSource,
        job.creditOrganizationId,
      )
    : await refundEffectiveCredits(
        job.creditUserId,
        job.creditAmount,
        `refund:public-media:${job.operation}`,
        `refund:${job.creditRef}`,
        job.creditRef,
      );
  if (refunded !== null) {
    await setPublicMediaJobRefunded(job.clientId, job.id);
  }
}

function publicView(job: PublicMediaJobRecord): PublicMediaJobView {
  return {
    id: job.id,
    operation: job.operation,
    state: job.state,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    statusUrl: `/api/v1/media/jobs/${job.id}`,
    ...(job.state === "succeeded" && job.result ? { result: job.result } : {}),
    ...(job.state === "failed" && job.errorCode
      ? {
          error: {
            code: job.errorCode,
            message: job.errorMessage ?? "Poster generation failed",
          },
        }
      : {}),
  };
}

function posterInput(command: CreatePosterJobCommand): Record<string, unknown> {
  const imageSize: Record<
    CreatePosterJobCommand["request"]["aspectRatio"],
    string | { width: number; height: number }
  > = {
    "1:1": "square_hd",
    "4:5": { width: 1024, height: 1280 },
    "16:9": "landscape_16_9",
    "9:16": "portrait_16_9",
  };
  return {
    prompt: command.request.prompt,
    image_size: imageSize[command.request.aspectRatio],
    ...(command.request.imageUrls.length
      ? { image_urls: command.request.imageUrls }
      : {}),
  };
}

async function submitRemotePoster(
  job: PublicPosterJobRecord,
  claimId: string,
): Promise<PublicMediaJobRecord> {
  if (job.providerRequestId || job.state !== "queued") return job;
  const provider = await resolveMediaProviderForUseCase(
    job.request.request.imageUrls.length
      ? "ai-tool-image-edit"
      : "media-poster",
  );
  if (!provider || provider.provider !== "fal") {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Poster provider is not configured",
    );
  }
  let providerCredentialToken: string;
  try {
    providerCredentialToken = seal(provider.apiKey);
  } catch {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Provider credential encryption is not configured",
    );
  }
  const callbackUrl = buildPublicMediaProviderCallbackUrl({
    clientId: job.clientId,
    jobId: job.id,
    claimId,
  });
  if (!callbackUrl) {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Public provider callback is not configured",
    );
  }
  const markedSubmitting = await withLockedPublicMediaJob(
    job.clientId,
    job.id,
    (db) =>
      setPublicMediaJobSubmitting(
        db,
        job.id,
        claimId,
        provider.provider,
        provider.id,
        provider.model,
        providerCredentialToken,
        true,
      ),
  );
  if (!markedSubmitting) {
    return (await findPublicMediaJob(job.clientId, job.id)) ?? job;
  }
  const submittingJob =
    (await findPublicMediaJob(job.clientId, job.id)) ?? job;

  let submittedRequestId: string | null = null;
  let providerCancellationConfirmed = false;
  try {
    const submitted = await enqueueFalQueueRequest(
      provider.model,
      posterInput(job.request),
      provider.apiKey,
      callbackUrl,
    );
    submittedRequestId = submitted.requestId;
    const saved = await withLockedPublicMediaJob(
      job.clientId,
      job.id,
      (db) =>
        setPublicMediaJobProvider(
          db,
          job.id,
          claimId,
          submitted.requestId,
        ),
    );
    if (!saved) {
      const current = await findPublicMediaJob(job.clientId, job.id);
      if (current?.providerRequestId === submitted.requestId) {
        return current;
      }
      try {
        await cancelFalQueueRequest(
          provider.model,
          submitted.requestId,
          provider.apiKey,
        );
      } catch (error) {
        // Fal accepted the request and the callback can still recover its id.
        // Keep the job running rather than refunding while provider work exists.
        console.error("[public-media-api] accepted submission awaiting callback", {
          id: job.id,
          requestId: submitted.requestId,
          error: error instanceof Error ? error.message : String(error),
        });
        return current ?? submittingJob;
      }
      providerCancellationConfirmed = true;
      throw new Error("Provider request was cancelled after losing its job claim");
    }
  } catch (error) {
    if (!submittedRequestId) {
      // queue.submit may lose its HTTP response after Fal has accepted the task.
      // The signed callback still carries this claim and can restore request_id.
      const current = await findPublicMediaJob(job.clientId, job.id).catch(
        () => null,
      );
      console.error("[public-media-api] submission outcome awaiting callback", {
        id: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return current ?? submittingJob;
    }
    if (!providerCancellationConfirmed) {
      const current = await findPublicMediaJob(job.clientId, job.id).catch(
        () => null,
      );
      if (current?.providerRequestId === submittedRequestId) {
        return current;
      }
      try {
        await cancelFalQueueRequest(
          provider.model,
          submittedRequestId,
          provider.apiKey,
        );
      } catch (cancelError) {
        console.error("[public-media-api] accepted submission awaiting callback", {
          id: job.id,
          requestId: submittedRequestId,
          error:
            cancelError instanceof Error
              ? cancelError.message
              : String(cancelError),
        });
        return current ?? submittingJob;
      }
    }
    await withLockedPublicMediaJob(job.clientId, job.id, async (db, locked) => {
      if (
        (locked.state === "queued" || locked.state === "running")
        && locked.submissionClaimId === claimId
        && !locked.providerRequestId
      ) {
        await setPublicMediaJobFailed(
          db,
          locked.id,
          "AIVO_PROVIDER_SUBMISSION_FAILED",
          "Poster provider submission failed",
        );
      }
    });
    console.error("[public-media-api] poster submission failed", {
      id: job.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return (await findPublicMediaJob(job.clientId, job.id))!;
}

async function submitRemoteVideo(
  job: PublicVideoJobRecord,
  claimId: string,
): Promise<PublicMediaJobRecord> {
  if (job.providerRequestId || job.state !== "queued") return job;
  const apiKey = process.env.FAL_KEY?.trim();
  if (!apiKey) {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Video provider is not configured",
    );
  }
  const selected = videoSelection(job);
  let providerCredentialToken: string;
  try {
    providerCredentialToken = seal(apiKey);
  } catch {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Provider credential encryption is not configured",
    );
  }
  const callbackUrl = buildPublicMediaProviderCallbackUrl({
    clientId: job.clientId,
    jobId: job.id,
    claimId,
  });
  if (!callbackUrl) {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "Public provider callback is not configured",
    );
  }
  const markedSubmitting = await withLockedPublicMediaJob(
    job.clientId,
    job.id,
    (db) =>
      setPublicMediaJobSubmitting(
        db,
        job.id,
        claimId,
        "fal",
        "fal-video-default",
        selected.model,
        providerCredentialToken,
        true,
      ),
  );
  if (!markedSubmitting) {
    return (await findPublicMediaJob(job.clientId, job.id)) ?? job;
  }
  const submittingJob =
    (await findPublicMediaJob(job.clientId, job.id)) ?? job;

  let submittedRequestId: string | null = null;
  let providerCancellationConfirmed = false;
  try {
    const submitted = await enqueueFalQueueRequest(
      selected.model,
      selected.buildInput(),
      apiKey,
      callbackUrl,
    );
    submittedRequestId = submitted.requestId;
    const saved = await withLockedPublicMediaJob(
      job.clientId,
      job.id,
      (db) =>
        setPublicMediaJobProvider(
          db,
          job.id,
          claimId,
          submitted.requestId,
        ),
    );
    if (!saved) {
      const current = await findPublicMediaJob(job.clientId, job.id);
      if (current?.providerRequestId === submitted.requestId) return current;
      try {
        await cancelFalQueueRequest(selected.model, submitted.requestId, apiKey);
      } catch (error) {
        console.error("[public-media-api] video submission awaiting callback", {
          id: job.id,
          requestId: submitted.requestId,
          error: error instanceof Error ? error.message : String(error),
        });
        return current ?? submittingJob;
      }
      providerCancellationConfirmed = true;
      throw new Error("Provider request was cancelled after losing its job claim");
    }
  } catch (error) {
    if (!submittedRequestId) {
      const current = await findPublicMediaJob(job.clientId, job.id).catch(
        () => null,
      );
      console.error("[public-media-api] video submission outcome awaiting callback", {
        id: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return current ?? submittingJob;
    }
    if (!providerCancellationConfirmed) {
      const current = await findPublicMediaJob(job.clientId, job.id).catch(
        () => null,
      );
      if (current?.providerRequestId === submittedRequestId) return current;
      try {
        await cancelFalQueueRequest(selected.model, submittedRequestId, apiKey);
      } catch (cancelError) {
        console.error("[public-media-api] video submission awaiting callback", {
          id: job.id,
          requestId: submittedRequestId,
          error:
            cancelError instanceof Error
              ? cancelError.message
              : String(cancelError),
        });
        return current ?? submittingJob;
      }
    }
    await withLockedPublicMediaJob(job.clientId, job.id, async (db, locked) => {
      if (
        (locked.state === "queued" || locked.state === "running") &&
        locked.submissionClaimId === claimId &&
        !locked.providerRequestId
      ) {
        await setPublicMediaJobFailed(
          db,
          locked.id,
          "AIVO_PROVIDER_SUBMISSION_FAILED",
          "Video provider submission failed",
        );
      }
    });
    console.error("[public-media-api] video submission failed", {
      id: job.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return (await findPublicMediaJob(job.clientId, job.id))!;
}

export async function submitPosterJob(
  principal: PublicApiPrincipal,
  command: CreatePosterJobCommand,
  idempotencyKey: string,
): Promise<{ job: PublicMediaJobView; replayed: boolean }> {
  if (principal.principalType !== "user" || !principal.principalId) {
    throw new PublicApiError(
      "AIVO_API_SCOPE_DENIED",
      403,
      "Paid media generation requires a user-owned AIVO API key",
    );
  }

  const { job, created } = await createOrGetPublicMediaJob(
    principal.clientId,
    command,
    idempotencyKey,
  );
  const settled = await resumeQueuedPublicMediaJob(principal, job);
  return { job: publicView(settled), replayed: !created };
}

export async function submitVideoJob(
  principal: PublicApiPrincipal,
  command: CreateVideoJobCommand,
  idempotencyKey: string,
): Promise<{ job: PublicMediaJobView; replayed: boolean }> {
  if (principal.principalType !== "user" || !principal.principalId) {
    throw new PublicApiError(
      "AIVO_API_SCOPE_DENIED",
      403,
      "Paid media generation requires a user-owned AIVO API key",
    );
  }

  const { job, created } = await createOrGetPublicMediaJob(
    principal.clientId,
    command,
    idempotencyKey,
  );
  const settled = await resumeQueuedPublicMediaJob(principal, job);
  return { job: publicView(settled), replayed: !created };
}

export async function resumeQueuedPublicMediaJob(
  principal: PublicApiPrincipal,
  job: PublicMediaJobRecord,
): Promise<PublicMediaJobRecord> {
  if (job.state !== "queued" || job.providerRequestId) return job;
  const userId =
    principal.principalType === "user" ? principal.principalId : null;
  if (!userId) {
    throw new PublicApiError(
      "AIVO_API_SCOPE_DENIED",
      403,
      "Paid media generation requires a user-owned AIVO API key",
    );
  }

  const claimId = crypto.randomUUID();
  const claimed = await claimPublicMediaJobSubmission(
    principal.clientId,
    job.id,
    claimId,
  );
  if (!claimed) {
    return (await findPublicMediaJob(principal.clientId, job.id)) ?? job;
  }

  const chargeRef = publicMediaChargeRef(job.id);
  const billingSource = job.creditSource
    ? {
        source: job.creditSource,
        organizationId: job.creditOrganizationId,
      }
    : await getEffectiveCreditBalance(userId);
  const cost = publicMediaCost(job);
  let billedJob = await setPublicMediaJobBilling(
    principal.clientId,
    job.id,
    {
      userId,
      amount: cost,
      ref: chargeRef,
      source: billingSource.source,
      organizationId: billingSource.organizationId,
    },
  );
  try {
    if (billedJob.creditState !== "charged") {
      await chargeCreditsFromSource(
        userId,
        cost,
        publicMediaChargeReason(job),
        chargeRef,
        billedJob.creditSource!,
        billedJob.creditOrganizationId,
      );
      billedJob = await setPublicMediaJobCharged(
        principal.clientId,
        job.id,
      );
    }
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      await deleteUnbilledPublicMediaJob(principal.clientId, job.id);
      throw new PublicApiError(
        "AIVO_INSUFFICIENT_CREDITS",
        402,
        `Insufficient AIVO credits: ${error.balance} available, ${error.needed} required`,
      );
    }
    throw error;
  }

  try {
    const settled = isVideoJob(billedJob)
      ? await submitRemoteVideo(billedJob, claimId)
      : isPosterJob(billedJob)
        ? await submitRemotePoster(billedJob, claimId)
        : billedJob;
    await refundTerminalPublicMediaJob(settled);
    return settled;
  } catch (error) {
    await withLockedPublicMediaJob(principal.clientId, job.id, async (db, locked) => {
      if (
        locked.state === "queued" &&
        !locked.providerRequestId
      ) {
        await setPublicMediaJobFailed(
          db,
          locked.id,
          "AIVO_PROVIDER_SUBMISSION_FAILED",
          "Poster provider submission failed",
        );
      }
    }).catch(() => undefined);
    const failed = await findPublicMediaJob(principal.clientId, job.id).catch(
      () => null,
    );
    if (failed?.state === "failed") {
      if (failed.creditState === "charged") {
        await refundTerminalPublicMediaJob(failed);
      }
    }
    throw error;
  }
}

export async function sweepPublicMediaJobs(): Promise<number> {
  const pending = await findPendingPublicMediaJobs();
  for (const job of pending) {
    try {
      let refreshed: PublicMediaJobRecord | null;
      if (
        (job.state === "failed" || job.state === "cancelled") &&
        job.creditState === "charged"
      ) {
        refreshed = job;
      } else if (job.providerRequestId) {
        refreshed = await refreshPublicMediaJob(job.clientId, job.id);
      } else if (job.state === "queued" && job.creditUserId) {
        refreshed = await resumeQueuedPublicMediaJob(
          {
            clientId: job.clientId,
            clientSlug: "background-recovery",
            principalType: "user",
            principalId: job.creditUserId,
            scopes: [],
          },
          job,
        );
      } else {
        await withLockedPublicMediaJob(job.clientId, job.id, async (db, locked) => {
          if (
            locked.state === "running" &&
            !locked.providerRequestId
          ) {
            await setPublicMediaJobFailed(
              db,
              locked.id,
              "AIVO_PROVIDER_SUBMISSION_UNKNOWN",
              "Provider submission could not be confirmed",
            );
          }
        });
        refreshed = await findPublicMediaJob(job.clientId, job.id);
      }
      if (refreshed) await refundTerminalPublicMediaJob(refreshed);
    } catch (error) {
      console.error("[public-media-api] background refresh failed", {
        id: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return pending.length;
}

export async function getPublicMediaJob(
  principal: PublicApiPrincipal,
  id: string,
): Promise<PublicMediaJobView> {
  const job = await refreshPublicMediaJob(principal.clientId, id);
  if (!job) {
    throw new PublicApiError(
      "AIVO_JOB_NOT_FOUND",
      404,
      "Media job was not found",
    );
  }
  await refundTerminalPublicMediaJob(job);
  return publicView(job);
}

export async function cancelPublicMediaJob(
  principal: PublicApiPrincipal,
  id: string,
): Promise<PublicMediaJobView> {
  let current = await findPublicMediaJob(principal.clientId, id);
  if (!current) {
    throw new PublicApiError(
      "AIVO_JOB_NOT_FOUND",
      404,
      "Media job was not found",
    );
  }
  if (current.state === "succeeded" || current.state === "failed") {
    throw new PublicApiError(
      "AIVO_JOB_NOT_CANCELLABLE",
      409,
      "Terminal media job cannot be cancelled",
    );
  }
  if (current.state === "cancelled") return publicView(current);

  if (!current.providerRequestId) {
    const disposition = await withLockedPublicMediaJob<
      "cancelled" | "provider" | "busy" | "terminal"
    >(
      principal.clientId,
      id,
      async (db, locked) => {
        if (
          locked.state === "succeeded"
          || locked.state === "failed"
          || locked.state === "cancelled"
        ) {
          return "terminal";
        }
        if (locked.providerRequestId) return "provider";
        if (locked.state === "queued" && !locked.submissionClaimId) {
          await setPublicMediaJobCancelled(db, locked.id);
          return "cancelled";
        }
        return "busy";
      },
    );
    current = await findPublicMediaJob(principal.clientId, id);
    if (!current) {
      throw new PublicApiError(
        "AIVO_JOB_NOT_FOUND",
        404,
        "Media job was not found",
      );
    }
    if (disposition === "cancelled") {
      await refundTerminalPublicMediaJob(current);
      return publicView(current);
    }
    if (disposition === "terminal") {
      if (current.state === "cancelled") return publicView(current);
      throw new PublicApiError(
        "AIVO_JOB_NOT_CANCELLABLE",
        409,
        "Terminal media job cannot be cancelled",
      );
    }
    if (disposition === "busy") {
      throw new PublicApiError(
        "AIVO_JOB_NOT_CANCELLABLE",
        409,
        "Provider submission is still being confirmed; retry cancellation shortly",
      );
    }
  }

  if (current.providerRequestId && current.providerModel) {
    const providerRequestId = current.providerRequestId;
    const providerCredential = current.providerCredentialToken
      ? open(current.providerCredentialToken)
      : null;
    try {
      await cancelFalQueueRequest(
        current.providerModel,
        providerRequestId,
        providerCredential ?? undefined,
      );
    } catch (error) {
      console.warn("[public-media-api] provider cancellation failed", {
        id,
        error: error instanceof Error ? error.message : String(error),
      });
      throw new PublicApiError(
        "AIVO_PROVIDER_CANCEL_FAILED",
        502,
        "Provider did not confirm cancellation; the job remains active",
      );
    }
    await withLockedPublicMediaJob(principal.clientId, id, async (db, locked) => {
      if (
        (locked.state === "queued" || locked.state === "running")
        && locked.providerRequestId === providerRequestId
      ) {
        await setPublicMediaJobCancelled(db, locked.id);
      }
    });
  } else {
    throw new PublicApiError(
      "AIVO_JOB_NOT_CANCELLABLE",
      409,
      "Provider submission is still being confirmed; retry cancellation shortly",
    );
  }
  const cancelled = await findPublicMediaJob(principal.clientId, id);
  if (!cancelled) {
    throw new PublicApiError(
      "AIVO_JOB_NOT_FOUND",
      404,
      "Media job was not found",
    );
  }
  await refundTerminalPublicMediaJob(cancelled);
  return publicView(cancelled);
}
