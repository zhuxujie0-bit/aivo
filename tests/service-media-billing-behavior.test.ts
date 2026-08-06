import assert from "node:assert/strict";
import test from "node:test";
import { InsufficientCreditsError } from "../src/lib/credits";
import {
  createServiceMediaBilling,
  type ServiceMediaBillingDependencies,
} from "../src/lib/service-media/billing";
import type {
  RefundableServiceMediaJob,
  ServiceMediaJob,
} from "../src/lib/service-media/store";

function job(overrides: Partial<ServiceMediaJob> = {}): ServiceMediaJob {
  return {
    id: "smj_0123456789abcdef0123456789abcdef",
    serviceAccountId: "account:client-1",
    apiClientId: "00000000-0000-4000-8000-000000000001",
    workspaceId: "aivoya",
    operation: "cutout",
    state: "queued",
    request: {
      operation: "cutout",
      request: {
        inputUrls: ["https://assets.example.com/input.png"],
        aspectRatio: "1:1",
        options: {},
      },
    },
    result: null,
    errorCode: null,
    errorMessage: null,
    creditUserId: "00000000-0000-4000-8000-000000000002",
    creditAmount: 5,
    creditRef: null,
    creditSource: null,
    creditOrganizationId: null,
    creditState: "unbilled",
    createdAt: "2026-08-06T00:00:00.000Z",
    updatedAt: "2026-08-06T00:00:00.000Z",
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

function mutex() {
  let tail = Promise.resolve();
  return async <T>(action: () => Promise<T>): Promise<T> => {
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await action();
    } finally {
      release();
    }
  };
}

function harness(options: {
  initial?: ServiceMediaJob;
  balance?: number;
  chargeReturnsInsufficientAfterLedger?: boolean;
  refundMode?: "success" | "fail-once" | "credit-then-crash";
} = {}) {
  let current = options.initial ?? job();
  let balance = options.balance ?? 5;
  const chargeLedger = new Map<string, number>();
  const refundLedger = new Map<string, number>();
  const settlementLock = mutex();
  let deleted = false;
  let refundAttempts = 0;
  const observed = {
    chargeReasons: [] as string[],
    chargeRefs: [] as string[],
    refundReasons: [] as string[],
    refundRefs: [] as string[],
  };

  const dependencies: ServiceMediaBillingDependencies = {
    withSettlementLock: async (_id, action) => settlementLock(action),
    getJob: async () => (deleted ? null : { ...current }),
    getEffectiveBalance: async () => ({
      source: "personal",
      organizationId: null,
      balance,
    }),
    prepareCharge: async (_id, charge) => {
      if (deleted) return null;
      if (current.creditState === "charged") return { ...current };
      current = {
        ...current,
        creditUserId: charge.userId,
        creditAmount: charge.amount,
        creditRef: charge.ref,
        creditSource: charge.source,
        creditOrganizationId: charge.organizationId,
        creditState: "pending",
      };
      return { ...current };
    },
    chargeCredits: async (_userId, amount, reason, ref) => {
      observed.chargeReasons.push(reason);
      observed.chargeRefs.push(ref);
      const existing = chargeLedger.get(ref);
      if (existing !== undefined) return existing;

      // Reproduces the old ledger race: two callers can both miss the ref
      // before one debit commits. The production coordinator must serialize
      // them at the media-job boundary.
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (chargeLedger.has(ref)) return chargeLedger.get(ref)!;
      if (balance < amount) throw new InsufficientCreditsError(balance, amount);
      balance -= amount;
      chargeLedger.set(ref, balance);
      if (options.chargeReturnsInsufficientAfterLedger) {
        throw new InsufficientCreditsError(balance, amount);
      }
      return balance;
    },
    confirmOrDeletePendingCharge: async () => {
      if (current.creditRef && chargeLedger.has(current.creditRef)) {
        current = { ...current, creditState: "charged" };
        return { ...current };
      }
      deleted = true;
      return null;
    },
    markCharged: async () => {
      if (deleted) return null;
      current = { ...current, creditState: "charged" };
      return { ...current };
    },
    claimRefund: async () => {
      if (deleted || !["failed", "cancelled"].includes(current.state)) return null;
      if (!["charged", "refunding"].includes(current.creditState)) return null;
      current = { ...current, creditState: "refunding" };
      return { ...current } as RefundableServiceMediaJob;
    },
    refundCredits: async (_userId, amount, reason, refundRef) => {
      refundAttempts += 1;
      observed.refundReasons.push(reason);
      observed.refundRefs.push(refundRef);
      const existing = refundLedger.get(refundRef);
      if (existing !== undefined) return existing;
      if (options.refundMode === "fail-once" && refundAttempts === 1) return null;
      balance += amount;
      refundLedger.set(refundRef, balance);
      if (options.refundMode === "credit-then-crash" && refundAttempts === 1) return null;
      return balance;
    },
    markRefunded: async () => {
      current = { ...current, creditState: "refunded" };
    },
  };

  return {
    billing: createServiceMediaBilling(dependencies),
    current: () => (deleted ? null : { ...current }),
    balance: () => balance,
    chargeCount: () => chargeLedger.size,
    refundCount: () => refundLedger.size,
    observed,
  };
}

test("concurrent idempotent charges preserve one charged job and debit exactly once", async () => {
  const subject = harness({ balance: 5 });
  const initial = subject.current()!;

  const [first, replay] = await Promise.all([
    subject.billing.charge(initial),
    subject.billing.charge(initial),
  ]);

  assert.equal(first.creditState, "charged");
  assert.equal(replay.creditState, "charged");
  assert.equal(subject.current()?.creditState, "charged");
  assert.equal(subject.balance(), 0);
  assert.equal(subject.chargeCount(), 1);
  assert.ok(subject.observed.chargeReasons.length >= 1);
  assert.ok(subject.observed.chargeReasons.every((reason) => reason === "service-media"));
  assert.ok(subject.observed.chargeReasons.every((reason) => reason.length <= 30));
  assert.ok(subject.observed.chargeRefs.every((ref) => ref.length > 30));
});

test("insufficient cleanup retains and confirms a job when its debit ref exists", async () => {
  const subject = harness({
    balance: 5,
    chargeReturnsInsufficientAfterLedger: true,
  });

  const charged = await subject.billing.charge(subject.current()!);

  assert.equal(charged.creditState, "charged");
  assert.equal(subject.current()?.creditState, "charged");
  assert.equal(subject.balance(), 0);
  assert.equal(subject.chargeCount(), 1);
});

test("ledger reasons remain short while charge and refund refs remain deterministic", async () => {
  const subject = harness({
    initial: job({ state: "cancelled", creditState: "charged", creditRef: "service-media:smj_0123456789abcdef0123456789abcdef:charge", creditSource: "personal" }),
    balance: 0,
  });

  await subject.billing.refund(subject.current()!.id);

  assert.deepEqual(subject.observed.refundReasons, ["refund:service-media"]);
  assert.ok(subject.observed.refundReasons[0]!.length <= 30);
  assert.equal(
    subject.observed.refundRefs[0],
    "service-media:smj_0123456789abcdef0123456789abcdef:refund",
  );
  assert.ok(subject.observed.refundRefs[0]!.length > 30);
});

test("a transient refund failure remains refunding and succeeds on the next reconciliation", async () => {
  const subject = harness({
    initial: job({ state: "failed", creditState: "charged", creditRef: "service-media:smj_0123456789abcdef0123456789abcdef:charge", creditSource: "personal" }),
    balance: 0,
    refundMode: "fail-once",
  });

  await subject.billing.refund(subject.current()!.id);
  assert.equal(subject.current()?.creditState, "refunding");
  assert.equal(subject.balance(), 0);

  await subject.billing.refund(subject.current()!.id);
  assert.equal(subject.current()?.creditState, "refunded");
  assert.equal(subject.balance(), 5);
  assert.equal(subject.refundCount(), 1);
});

test("a crash after refund ledger success is recovered without a second credit", async () => {
  const subject = harness({
    initial: job({ state: "cancelled", creditState: "charged", creditRef: "service-media:smj_0123456789abcdef0123456789abcdef:charge", creditSource: "personal" }),
    balance: 0,
    refundMode: "credit-then-crash",
  });

  await subject.billing.refund(subject.current()!.id);
  assert.equal(subject.current()?.creditState, "refunding");
  assert.equal(subject.balance(), 5);

  await subject.billing.refund(subject.current()!.id);
  assert.equal(subject.current()?.creditState, "refunded");
  assert.equal(subject.balance(), 5);
  assert.equal(subject.refundCount(), 1);
});
