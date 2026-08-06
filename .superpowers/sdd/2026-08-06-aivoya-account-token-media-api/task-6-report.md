# Task 6 Report: AIVOYA Docs And No-Provider Verification

## Summary

- Added a contract assertion that `docs/aivoya-api-catalog.md` documents billing from the Key owner's AIVO effective credit balance and does not instruct AIVOYA to configure `AIVO_INTERNAL_SERVICE_TOKEN`.
- Updated AIVOYA-facing docs to describe account-created or rotated `aivo_live_...` Keys, `Authorization: Bearer`, `X-AIVO-Workspace: aivoya`, unique create idempotency keys, media scope rotation requirements, status/SSE read scope, workspace audit/idempotency namespace behavior, Key-owner billing, pre-scheduling charges, refunds to the original source, and no vendor ID/key/raw-error exposure.
- Updated deployment notes to say this task is not deployed, DEV provisioning only needs the existing ECS SSH secrets including pinned `ECS_KNOWN_HOSTS`, and migrations run in order: `0032` then `0033`.

## TDD Evidence

- RED: `node --test tests/service-media-contract.test.mjs` failed on the new catalog assertion because the catalog still documented the old internal service token and did not include `Key 所属 AIVO 账号的有效算力余额`.
- GREEN: After docs updates, `node --test tests/service-media-contract.test.mjs` passed 5/5.

## Verification

- `npm test`: passed 262/262.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed.
- `git diff --check`: passed.

All verification was static/build/test only and did not submit provider generation work.

## Notes And Concerns

- Did not deploy and did not push, per controller instruction.
- Existing Node warnings appeared during verification: `[UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental`; `npm test` also emitted existing module-type warnings for a couple of ES-module parsed files. No command failed because of these warnings.
- Pre-existing untracked file left untouched and unstaged: `docs/superpowers/plans/2026-08-06-aivoya-account-token-media-api.md`.

## Fix Round 1

- Addressed P2 review feedback by expanding `tests/service-media-contract.test.mjs` with targeted positive and negative contract assertions across all three AIVOYA-facing docs: the catalog, API route table, and design spec.
- The new assertions cover Key creation/rotation, `Authorization: Bearer aivo_live_...`, `X-AIVO-Workspace: aivoya`, unique `Idempotency-Key`, `media.jobs.write` / `media.jobs.read`, legacy `media.poster.write` poster-only compatibility, Key-owner effective credits, pre-schedule charging, fail/cancel refund to original source, audit-only workspace behavior, provider isolation, and ECS SSH-only DEV prerequisites including `ECS_KNOWN_HOSTS`.
- Focused test RED exposed two documentation gaps: the API route table did not mention the ECS SSH prerequisites, and the design spec did not explicitly spell out account-holder Key rotation, `aivoya` workspace value, unique idempotency, original-source refund, and raw provider error isolation. Patched those docs.
- Verification after the fix: `node --test tests/service-media-contract.test.mjs` passed 9/9; `npm test` passed 266/266; `npx tsc --noEmit` passed; `npm run build` passed; `git diff --check` passed.
- No provider calls were made.
