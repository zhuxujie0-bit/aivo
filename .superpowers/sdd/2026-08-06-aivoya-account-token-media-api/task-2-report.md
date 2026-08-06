# Task 2 Report

## Status

- Status: complete
- Date: 2026-08-06
- Branch: `codex/aivoya-swagger-dev-provision`
- Implementation commit: `0397a49`

## Changed Files

- `src/lib/service-media/costs.ts`
- `src/lib/service-media/store.ts`
- `sql/0033_service_media_account_billing.sql`
- `tests/service-media-persistence.test.mjs`
- `tests/service-media-account-billing.test.mjs`

## Red / Green

- RED command: `node --test tests/service-media-persistence.test.mjs tests/service-media-account-billing.test.mjs`
- RED result: failed as expected before implementation because `src/lib/service-media/costs.ts` and `sql/0033_service_media_account_billing.sql` were missing, and `markServiceMediaJobCharged` / refund settlement methods were absent from `src/lib/service-media/store.ts`.
- GREEN command: `node --test tests/service-media-persistence.test.mjs tests/service-media-account-billing.test.mjs`
- GREEN result: passed with `5` tests, `0` failures.

## Spec Verdict

- Verdict: pass
- Notes: Task 2 now derives all seven operation costs on the server, persists nullable UUID `api_client_id` ownership alongside legacy `service_account_id`, keeps new account-key lookups scoped by `api_client_id` plus workspace, and adds durable charge/refund metadata with row-locked settlement transitions.

## Quality Verdict

- Verdict: pass with known middle-state limits
- Notes: migration is idempotent for databases that already ran `0032`; account-key writes duplicate the client UUID into the legacy text owner column to preserve existing non-null and uniqueness behavior; no billing fields were added to route-facing job envelopes in this task.

## Risks

- `credit_state` includes a persisted `refunding` sentinel so refund claims can survive concurrent workers and crash retries; Task 3 should keep using that sentinel rather than assuming a three-state model.
- Legacy `ServiceMediaPrincipal` compatibility paths remain in `store.ts` until Task 4 migrates routes, so mixed old/new caller behavior is still present by design.
- This task only added source-level tests; Task 3 should add executable settlement-path coverage once billing calls are wired in.

## Review Fix Round 1

- Findings addressed:
  - account-key jobs now write `account:${clientId}` into legacy `service_account_id` instead of the bare client UUID.
  - refund claims now explicitly allow re-claim from persisted `refunding` state so crash recovery can resume the same refundable job.
- RED command: `node --test tests/service-media-persistence.test.mjs tests/service-media-account-billing.test.mjs`
- RED result: failed as expected after tightening tests, because the store still used bare `principal.clientId` in the legacy owner slot and `claimServiceMediaJobRefund` only matched `credit_state = 'charged'`.
- GREEN command: `node --test tests/service-media-persistence.test.mjs tests/service-media-account-billing.test.mjs`
- GREEN result: passed with `5` tests, `0` failures, after switching the legacy owner namespace to `account:${principal.clientId}` and making refund claim re-entrant from `charged` or `refunding`.
