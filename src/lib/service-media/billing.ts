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
  confirmOrDeletePendingServiceMediaJob,
  findServiceMediaJobForRunner,
  listServiceMediaJobsNeedingRefund,
  markServiceMediaJobCharged,
  markServiceMediaJobRefunded,
  prepareServiceMediaJobCharge,
  type ServiceMediaCreditSource,
  type ServiceMediaCharge,
  type ServiceMediaJob,
  type RefundableServiceMediaJob,
  withServiceMediaJobSettlementLock,
} from "@/lib/service-media/store";

const CHARGE_REASON = "service-media";
const REFUND_REASON = "refund:service-media";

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

export interface ServiceMediaBillingDependencies {
  withSettlementLock<T>(id: string, action: () => Promise<T>): Promise<T>;
  getJob(id: string): Promise<ServiceMediaJob | null>;
  getEffectiveBalance(userId: string): Promise<EffectiveCreditBalance>;
  prepareCharge(id: string, charge: ServiceMediaCharge): Promise<ServiceMediaJob | null>;
  chargeCredits: typeof chargeCreditsFromSource;
  confirmOrDeletePendingCharge(id: string): Promise<ServiceMediaJob | null>;
  markCharged(id: string): Promise<ServiceMediaJob | null>;
  claimRefund(id: string): Promise<RefundableServiceMediaJob | null>;
  refundCredits: typeof refundCreditsToSource;
  markRefunded(id: string): Promise<void>;
}

export function createServiceMediaBilling(dependencies: ServiceMediaBillingDependencies) {
  async function recoverChargeOrDelete(
    id: string,
    error: InsufficientCreditsError,
  ): Promise<ServiceMediaJob> {
    const recovered = await dependencies.confirmOrDeletePendingCharge(id);
    if (recovered?.creditState === "charged") return recovered;
    throw insufficientCredits(error);
  }

  async function charge(job: ServiceMediaJob): Promise<ServiceMediaJob> {
    return dependencies.withSettlementLock(job.id, async () => {
      const current = await dependencies.getJob(job.id);
      if (!current) throw new Error("Service media job charge target is missing");
      if (!current.creditUserId) return current;
      if (current.creditState === "charged") return current;
      if (current.creditState !== "unbilled" && current.creditState !== "pending") return current;

      const amount = serviceMediaOperationCost(current.operation);
      let source = restoredSource(current);
      let balance: number | null = null;
      if (!source) {
        const effective = await dependencies.getEffectiveBalance(current.creditUserId);
        source = {
          source: effective.source,
          organizationId: effective.organizationId,
        };
        balance = effective.balance;
      }
      const pending = await dependencies.prepareCharge(current.id, {
        userId: current.creditUserId,
        amount,
        ref: chargeRef(current),
        source: source.source,
        organizationId: source.organizationId,
      });
      if (!pending) {
        throw new Error("Service media job charge could not be prepared");
      }
      if (pending.creditState === "charged") return pending;

      if (balance !== null && balance < amount) {
        return recoverChargeOrDelete(
          current.id,
          new InsufficientCreditsError(Math.max(0, balance), amount),
        );
      }

      try {
        await dependencies.chargeCredits(
          pending.creditUserId!,
          amount,
          CHARGE_REASON,
          pending.creditRef!,
          pending.creditSource!,
          pending.creditOrganizationId,
        );
      } catch (error) {
        if (error instanceof InsufficientCreditsError) {
          return recoverChargeOrDelete(current.id, error);
        }
        throw error;
      }

      const charged = await dependencies.markCharged(current.id);
      if (!charged) {
        throw new Error("Service media job charge could not be confirmed");
      }
      return charged;
    });
  }

  async function refund(jobId: string): Promise<void> {
    await dependencies.withSettlementLock(jobId, async () => {
      const job = await dependencies.claimRefund(jobId);
      if (!job) return;

      const ref = refundRef(job);
      const refunded = await dependencies.refundCredits(
        job.creditUserId,
        job.creditAmount,
        REFUND_REASON,
        ref,
        job.creditRef,
        job.creditSource,
        job.creditOrganizationId,
      );
      if (refunded !== null) {
        await dependencies.markRefunded(job.id);
      }
    });
  }

  return { charge, refund };
}

const serviceMediaBilling = createServiceMediaBilling({
  withSettlementLock: withServiceMediaJobSettlementLock,
  getJob: findServiceMediaJobForRunner,
  getEffectiveBalance: getEffectiveCreditBalance,
  prepareCharge: prepareServiceMediaJobCharge,
  chargeCredits: chargeCreditsFromSource,
  confirmOrDeletePendingCharge: confirmOrDeletePendingServiceMediaJob,
  markCharged: markServiceMediaJobCharged,
  claimRefund: claimServiceMediaJobRefund,
  refundCredits: refundCreditsToSource,
  markRefunded: markServiceMediaJobRefunded,
});

export const chargeServiceMediaJob = serviceMediaBilling.charge;
export const refundServiceMediaJobIfNeeded = serviceMediaBilling.refund;

type RefundReconcilerGlobal = typeof globalThis & {
  __aivoServiceMediaRefundReconciler?: ReturnType<typeof setInterval>;
};

export async function reconcileServiceMediaJobRefunds(): Promise<void> {
  const jobIds = await listServiceMediaJobsNeedingRefund();
  for (const id of jobIds) {
    await refundServiceMediaJobIfNeeded(id);
  }
}

export function startServiceMediaRefundReconciler(): void {
  const shared = globalThis as RefundReconcilerGlobal;
  if (shared.__aivoServiceMediaRefundReconciler) return;

  const run = () => {
    void reconcileServiceMediaJobRefunds().catch((error) => {
      console.error("[service-media] refund reconciliation failed", error);
    });
  };
  const initial = setTimeout(run, 0);
  initial.unref?.();
  const interval = setInterval(run, 15_000);
  interval.unref?.();
  shared.__aivoServiceMediaRefundReconciler = interval;
}
