# Task 5 Report: Account-Key Swagger and DEV Provisioning

## Summary

Updated the v1 service-media OpenAPI and DEV provisioning workflow to match the account API Key billing model from Task 4. The workflow no longer reads, writes, validates, or smokes with internal service credentials.

## Changes

- `src/lib/service-media/openapi.ts`
  - Renamed the documented auth model from private service authorization to AIVO account API Key authorization.
  - Documents `Authorization: Bearer aivo_live_...`, required `X-AIVO-Workspace`, and required `Idempotency-Key`.
  - Adds explicit `401 AIVO_API_KEY_INVALID`, `403 AIVO_API_SCOPE_DENIED`, and `402 AIVO_INSUFFICIENT_CREDITS` response examples using the real `{ code, error }` error schema.
  - Keeps operation schemas provider-neutral and does not expose provider names or provider job IDs.

- `.github/workflows/provision-aivoya-service-dev.yml`
  - Removed all `AIVO_INTERNAL_SERVICE_TOKEN` and `AIVO_INTERNAL_SERVICE_ACCOUNT_ID` reads, validation, writes, and smoke usage.
  - Preserved the pinned `ECS_KNOWN_HOSTS` SSH handling and `StrictHostKeyChecking=yes`.
  - Preserved host allowlist validation, docs enablement, and preserve/clear behavior.
  - Transfers and applies both `sql/0032_service_media_jobs.sql` and `sql/0033_service_media_account_billing.sql` on DEV in order.
  - Replaced the authenticated smoke call with an unauthenticated `GET /api/v1/media/jobs/smj_aivoya_service_smoke` that requires HTTP 401 and `AIVO_API_KEY_INVALID`.
  - Does not submit a job and does not trigger paid media creation.

- `tests/service-media-openapi.test.mjs` and `tests/service-media-contract.test.mjs`
  - Refreshed focused contract assertions for account-Key auth, owner-credit billing, token-free DEV provisioning, ordered migrations, and unauthenticated smoke behavior.

## TDD

- RED: `node --test tests/service-media-openapi.test.mjs tests/service-media-contract.test.mjs` failed after test updates because OpenAPI still documented `Service API key` and DEV provisioning still used `AIVO_INTERNAL_SERVICE_TOKEN`.
- GREEN: Implemented the OpenAPI and workflow changes, then the focused tests passed.

## Verification

- `node --test tests/service-media-openapi.test.mjs tests/service-media-contract.test.mjs` passed with 9/9 tests.
- `npx tsc --noEmit --pretty false` exited 0.
- `git diff --check` exited 0.

## Notes and Concerns

- The requested brief file `.superpowers/sdd/2026-08-06-aivoya-account-token-media-api/task-5-brief.md` was not present in this worktree. I used the explicit user requirements, the Task 5 section in `docs/superpowers/plans/2026-08-06-aivoya-account-token-media-api.md`, and the Task 4 report instead.
- No production deployment was created.
- No real provider calls or paid media job creation were performed.

## Fix Round 1

- Review finding addressed: generated OpenAPI operations now document required API Key scopes.
- `POST /api/v1/media/jobs` documents `media.jobs.write`, notes legacy `media.poster.write supports poster only`, and says older keys may require rotation.
- Workspace `GET /api/v1/media/jobs/{id}` and `GET /api/v1/media/jobs/{id}/events` document `media.jobs.read`.
- `POST /api/v1/media/jobs/{id}/cancel` documents the operation-specific write scope, `media.jobs.write`, legacy poster compatibility, and possible older-key rotation.
- Strengthened `tests/service-media-openapi.test.mjs` to build the generated OpenAPI document from the actual TypeScript builder and assert route operation descriptions, not only source text.
- Verification: `node --test tests/service-media-openapi.test.mjs tests/service-media-contract.test.mjs` passed with 10/10 tests.
- Verification: `npx tsc --noEmit --pretty false` exited 0.
- Verification: `git diff --check` exited 0.
- No workflow changes were made in this fix round, and no provider calls were made.
