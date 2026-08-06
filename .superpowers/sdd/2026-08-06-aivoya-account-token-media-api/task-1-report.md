Status: complete
Commit hash: `f0732b1`
Changed files:
- `src/lib/public-api/service-auth.ts`
- `src/lib/public-api/account-keys.ts`
- `src/lib/service-media/auth.ts`
- `tests/service-media-routes.test.mjs`
- `tests/public-api-key-integration.test.mjs`

Red command/result:
- Command: `node --test tests/service-media-routes.test.mjs tests/public-api-key-integration.test.mjs`
- Result: FAIL as expected before production changes. The new assertions failed because `PUBLIC_MEDIA_JOBS_WRITE_SCOPE` did not exist yet and `src/lib/service-media/auth.ts` still used the legacy internal-token implementation.

Green command/result:
- Command: `node --test tests/service-media-routes.test.mjs tests/public-api-key-integration.test.mjs`
- Result: PASS. `# pass 7`, `# fail 0`.

Spec compliance verdict:
- Pass within the Task 1 file boundary. Added `media.jobs.write`, rotated account keys now include it, and `src/lib/service-media/auth.ts` now derives an account media principal from `requirePublicApiPrincipal` with poster-only legacy scope compatibility.

Quality verdict:
- Focused TDD cycle completed and the required focused tests are green.

Risks:
- `src/lib/service-media/auth.ts` keeps a compatibility `requireServiceAuth` export that delegates to the new account principal so the untouched route files do not immediately lose their import target. Those route call sites still use the legacy function name and will need follow-up if the broader codebase is later migrated to await the new async boundary explicitly.
