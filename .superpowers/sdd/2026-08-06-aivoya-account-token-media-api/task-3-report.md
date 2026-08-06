# Task 3 Report

## Status

Implemented Task 3 in the isolated worktree on branch `codex/aivoya-swagger-dev-provision`.

## Changes

- Added [`src/lib/service-media/billing.ts`](/private/tmp/aivo-aivoya-swagger-dev/src/lib/service-media/billing.ts) with:
  - `chargeServiceMediaJob(job)` that derives cost with `serviceMediaOperationCost(job.operation)`.
  - Effective-balance selection via `getEffectiveCreditBalance(job.creditUserId)`.
  - Deterministic charge refs: `service-media:${job.id}:charge`.
  - `unbilled -> pending -> charged` persistence using store helpers.
  - Retry-safe pending debit behavior that reuses the persisted source, organization id, and charge ref.
  - Insufficient-credit cleanup that deletes the unscheduled pending job and idempotency record, then throws `PublicApiError("AIVO_INSUFFICIENT_CREDITS", 402, ...)`.
  - `refundServiceMediaJobIfNeeded(jobId)` that resumes `refunding`, reuses `service-media:${job.id}:refund`, calls `refundCreditsToSource(userId, amount, reason, refundRef, chargeRef, source, organizationId)`, and marks successful refunds as `refunded`.

- Updated [`src/lib/service-media/store.ts`](/private/tmp/aivo-aivoya-swagger-dev/src/lib/service-media/store.ts):
  - Added `pending` to `ServiceMediaCreditState`.
  - Added `prepareServiceMediaJobCharge`.
  - Changed `markServiceMediaJobCharged` to confirm only persisted pending charges.
  - Added `deletePendingServiceMediaJob` to remove both the queued pending job and its idempotency record.
  - Preserved the existing `claimServiceMediaJobRefund` / `markServiceMediaJobRefunded` refunding flow for stuck-refund recovery.

- Updated [`src/lib/service-media/runner.ts`](/private/tmp/aivo-aivoya-swagger-dev/src/lib/service-media/runner.ts):
  - Requests refunds for terminal `failed` jobs.
  - Requests refunds when a success write discovers the job was already `cancelled`.
  - Keeps the existing stable provider error mapping and still avoids exposing provider details.

- Updated [`sql/0033_service_media_account_billing.sql`](/private/tmp/aivo-aivoya-swagger-dev/sql/0033_service_media_account_billing.sql):
  - Added `pending` to the `credit_state` check constraint in the not-yet-deployed migration.

- Updated focused tests:
  - [`tests/service-media-account-billing.test.mjs`](/private/tmp/aivo-aivoya-swagger-dev/tests/service-media-account-billing.test.mjs)
  - [`tests/service-media-persistence.test.mjs`](/private/tmp/aivo-aivoya-swagger-dev/tests/service-media-persistence.test.mjs)

## TDD Evidence

1. Wrote failing test expectations for:
   - `pending` state support in store + migration.
   - New billing module requirements.
   - Runner refund hook.
2. Ran:

```bash
node --test tests/service-media-account-billing.test.mjs tests/service-media-persistence.test.mjs
```

Observed expected failures:
- missing `src/lib/service-media/billing.ts`
- missing `prepareServiceMediaJobCharge`
- migration still restricted `credit_state` to `unbilled|charged|refunding|refunded`

3. Implemented the minimal production changes above.
4. Re-ran the same focused tests and got 6/6 passing.

## Verification

Commands run after implementation:

```bash
node --test tests/service-media-account-billing.test.mjs tests/service-media-persistence.test.mjs
npx tsc --noEmit --pretty false
git diff --check
```

Results:
- Focused tests: pass
- TypeScript compile: pass
- Patch hygiene: pass

## Self-Review

- Confirmed the credit state machine is now `unbilled -> pending -> charged -> refunding -> refunded`.
- Confirmed insufficient-credit cleanup only deletes queued pending jobs, which preserves retry-after-top-up semantics without deleting started or terminal work.
- Confirmed refund retries leave the job in `refunding` when the exact-source refund helper returns `null`, allowing later recovery to reuse `service-media:${job.id}:refund`.
- Confirmed provider-facing runner error messages remain the existing stable public messages.

## Remaining Concern

- `chargeServiceMediaJob` is implemented but not yet wired into the create-route scheduling path in this task, because Task 3 scope did not permit route-file changes. The expected caller-facing `AIVO_INSUFFICIENT_CREDITS` behavior at request time should be completed when Task 4 updates the v1 media routes.

## Fix round 1

### Root cause

`claimServiceMediaJob` only gated on `state === "queued"`, so account-billed jobs with a non-null `creditUserId` could still transition `queued -> running` while `creditState` was `unbilled` or `pending`. That allowed a race where a runner could start provider work before debit confirmation. The SQL `UPDATE` also lacked the same billing predicate, so the transition rule was not enforced at the persistence boundary.

### Changes

- Updated [`src/lib/service-media/store.ts`](/private/tmp/aivo-aivoya-swagger-dev/src/lib/service-media/store.ts):
  - `claimServiceMediaJob` now returns the queued row unchanged when `creditUserId` is present and `creditState !== "charged"`.
  - The `UPDATE ... SET state = 'running'` predicate now requires `state = 'queued' AND (credit_user_id IS NULL OR credit_state = 'charged')`.
  - Legacy jobs with `credit_user_id IS NULL` keep the previous runnable behavior.

- Updated [`tests/service-media-account-billing.test.mjs`](/private/tmp/aivo-aivoya-swagger-dev/tests/service-media-account-billing.test.mjs):
  - Added a focused regression check proving account-billed jobs require `charged` before the runner claim can advance them.
  - Added a companion assertion proving the SQL predicate still allows legacy jobs with no credit owner.
  - Tests remain source-only and do not trigger provider or paid-credit activity.

### Results

Commands run for this fix round:

```bash
node --test tests/service-media-account-billing.test.mjs tests/service-media-persistence.test.mjs
npx tsc --noEmit --pretty false
git diff --check
```

Results:
- Focused tests: pass (7/7)
- TypeScript compile: pass
- Patch hygiene: pass
