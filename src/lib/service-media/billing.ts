import { InsufficientCreditsError } from "@/lib/credits";
import {
  type EffectiveCreditBalance,
  chargeCreditsFromSource,
  getEffectiveCreditBalance,
  refundCreditsToSource,
} from "@/lib/enterprise-credits";
import { PublicApiError } from "@/lib/public-api/contracts";
import { serviceMediaOperationCost } from "@/lib/service-media/costs";
import {
  claimServiceMediaJobRefund,
  deletePendingServiceMediaJob,
  markServiceMediaJobCharged,
  markServiceMediaJobRefunded,
  prepareServiceMediaJobCharge,
  type ServiceMediaCreditSource,
  type ServiceMediaJob,
} from "@/lib/service-media/store";

function chargeRef(job: Pick<ServiceMediaJob, "id">): string {
  return `service-media:${job.id}:charge`;
}

function refundRef(job: Pick<ServiceMediaJob, "id">): string {
  return `service-media:${job.id}:refund`;
}

function insufficientCredits(error: InsufficientCreditsError): PublicApiError {
  return new PublicApiError(
    "AIVO_INSUFFICIENT_CREDITS",
    402,
    `Insufficient AIVO credits: ${error.balance} available, ${error.needed} required`,
  );
}

function restoredSource(
  job: ServiceMediaJob,
): { source: ServiceMediaCreditSource; organizationId: string | null } | null {
  if (!job.creditSource) return null;
  return {
    source: job.creditSource,
    organizationId: job.creditOrganizationId,
  };
}

export async function chargeServiceMediaJob(job: ServiceMediaJob): Promise<ServiceMediaJob> {
  if (!job.creditUserId) return job;
  if (job.creditState === "charged") return job;
  if (job.creditState !== "unbilled" && job.creditState !== "pending") return job;

  const amount = serviceMediaOperationCost(job.operation);
  let source = restoredSource(job);
  let balance: number | null = null;
  if (!source) {
    const effective = await getEffectiveCreditBalance(job.creditUserId);
    source = {
      source: effective.source,
      organizationId: effective.organizationId,
    };
    balance = effective.balance;
  }
  const pending = await prepareServiceMediaJobCharge(job.id, {
    userId: job.creditUserId,
    amount,
    ref: chargeRef(job),
    source: source.source,
    organizationId: source.organizationId,
  });
  if (!pending) {
    throw new Error("Service media job charge could not be prepared");
  }

  if (balance !== null && balance < amount) {
    await deletePendingServiceMediaJob(job.id);
    throw insufficientCredits(new InsufficientCreditsError(Math.max(0, balance), amount));
  }

  try {
    await chargeCreditsFromSource(
      pending.creditUserId!,
      amount,
      chargeRef(job),
      pending.creditRef!,
      pending.creditSource!,
      pending.creditOrganizationId,
    );
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      await deletePendingServiceMediaJob(job.id);
      throw insufficientCredits(error);
    }
    throw error;
  }

  const charged = await markServiceMediaJobCharged(job.id);
  if (!charged) {
    throw new Error("Service media job charge could not be confirmed");
  }
  return charged;
}

export async function refundServiceMediaJobIfNeeded(jobId: string): Promise<void> {
  const job = await claimServiceMediaJobRefund(jobId);
  if (!job) return;

  const ref = refundRef(job);
  const refunded = await refundCreditsToSource(
    job.creditUserId,
    job.creditAmount,
    ref,
    ref,
    job.creditRef,
    job.creditSource,
    job.creditOrganizationId,
  );
  if (refunded !== null) {
    await markServiceMediaJobRefunded(job.id);
  }
}
