# AIVOYA Swagger and DEV Provisioning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a private, interactive OpenAPI/Swagger contract for AIVOYA and a safe, manual DEV provisioning workflow that configures the service token, migrates the service-media tables, and verifies service authentication without creating paid provider work.

**Architecture:** A pure OpenAPI document builder describes the already-implemented `/api/v1/media/jobs` service API. A server-rendered API documentation page loads a bundled Swagger UI client and is gated by `AIVO_OPENAPI_DOCS_ENABLED`. A separate manually dispatched GitHub Actions workflow transfers a short-lived protected environment file to the DEV ECS host, updates `/opt/engintel-dev/.env`, applies `0032_service_media_jobs.sql` through the existing `pg` dependency, reloads PM2, and performs an authenticated `JOB_NOT_FOUND` smoke test.

**Tech Stack:** Next.js 16 App Router, TypeScript, React 19, `swagger-ui-react`, GitHub Actions, SSH/SCP, Node `pg`, PostgreSQL, PM2.

## Global Constraints

- Never include `AIVO_INTERNAL_SERVICE_TOKEN` in source, documentation examples, browser code, logs, or process arguments.
- Swagger documentation must be disabled unless `AIVO_OPENAPI_DOCS_ENABLED=true`.
- Swagger can collect a token from the user in the browser but must not prefill, persist, or transmit it outside same-origin API calls.
- The provisioning workflow preserves `AIVO_SERVICE_ALLOWED_INPUT_HOSTS` unless an explicit clear action is requested; it must never allow all hosts.
- DEV host verification must use a pinned `ECS_KNOWN_HOSTS` secret rather than host-key discovery at runtime.
- The DEV-mutating workflow must only execute from `refs/heads/dev`.
- The smoke test must not submit a generation or invoke a paid media provider.
- Preserve the existing public media API behavior when `X-AIVO-Workspace` is absent.

---

### Task 1: Define and serve the OpenAPI contract

**Files:**
- Create: `src/lib/service-media/openapi.ts`
- Create: `src/app/api/v1/openapi.json/route.ts`
- Test: `tests/service-media-openapi.test.mjs`

**Interfaces:**
- Produces: `buildServiceMediaOpenApiDocument(origin: string): Record<string, unknown>`.
- Serves: `GET /api/v1/openapi.json` with the document when documentation is enabled.

- [x] **Step 1: Write failing tests**

Assert that the JSON route references all four service-job routes, all seven supported operations, `bearerAuth`, `workspaceHeader`, and `Idempotency-Key`, but does not contain provider key names.

- [x] **Step 2: Run the focused test and confirm failure**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: failure because the OpenAPI builder and route do not exist.

- [x] **Step 3: Implement the minimum document builder and JSON route**

Define OpenAPI 3.1 paths for create, status, cancel, and SSE events. Reuse the constants exported from `src/lib/service-media/contracts.ts`. Return `404` with `DOCS_DISABLED` unless `AIVO_OPENAPI_DOCS_ENABLED=true`.

- [x] **Step 4: Run the focused test and confirm success**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: pass.

### Task 2: Add same-origin Swagger UI

**Files:**
- Create: `src/app/api/v1/docs/page.tsx`
- Create: `src/app/api/v1/docs/swagger-client.tsx`
- Modify: `package.json`
- Modify: `package-lock.json`
- Test: `tests/service-media-openapi.test.mjs`

**Interfaces:**
- Consumes: `/api/v1/openapi.json`.
- Produces: `GET /api/v1/docs` documentation UI with an explicit authorization form.

- [x] **Step 1: Extend the failing test**

Assert that the page loads `swagger-ui-react`, points to the same-origin JSON route, and does not hardcode an `AIVO_INTERNAL_SERVICE_TOKEN` value.

- [x] **Step 2: Run the focused test and confirm failure**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: failure because the documentation page does not exist.

- [x] **Step 3: Install and configure the bundled Swagger UI**

Install `swagger-ui-react`, render it through a client component, disable authorization persistence, and use the JSON route as its sole specification source. Apply the same environment gate to the page.

- [x] **Step 4: Run the focused test and confirm success**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: pass.

### Task 3: Add a manual DEV provisioning workflow

**Files:**
- Create: `.github/workflows/provision-aivoya-service-dev.yml`
- Test: `tests/service-media-openapi.test.mjs`

**Interfaces:**
- Consumes: repository secrets `ECS_HOST`, `ECS_USER`, `ECS_SSH_KEY`, and `AIVO_INTERNAL_SERVICE_TOKEN`.
- Produces: updated `/opt/engintel-dev/.env`, migrated service-media schema, reloaded `engintel-dev`, and a non-billable authenticated smoke result.

- [x] **Step 1: Extend the failing test**

Assert that the workflow is manual-only, obtains its token only from `${{ secrets.AIVO_INTERNAL_SERVICE_TOKEN }}`, copies the migration, does not print the token, runs the migration using `pg`, reloads `engintel-dev`, and checks `JOB_NOT_FOUND` rather than creating a job.

- [x] **Step 2: Run the focused test and confirm failure**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: failure because the workflow does not exist.

- [x] **Step 3: Implement the minimal secure workflow**

Write the secret to a mode-600 temporary environment file, copy it to the DEV host using SSH, atomically upsert only the AIVOYA service variables in `/opt/engintel-dev/.env`, execute the SQL with the remote app's `pg` dependency, reload PM2, and delete temporary files with an `always()` cleanup step.

- [x] **Step 4: Run the focused test and confirm success**

Run: `node --test tests/service-media-openapi.test.mjs`

Expected: pass.

### Task 4: Verify and release to DEV

**Files:**
- Verify: `tests/*.test.mjs`
- Verify: application build and typecheck

- [x] **Step 1: Run all tests**

Run: `npm test`

Expected: zero failures.

- [x] **Step 2: Build and typecheck**

Run: `npm run build && npx tsc --noEmit`

Expected: both commands exit successfully.

- [ ] **Step 3: Commit, push, and create a DEV PR**

Commit the Swagger implementation and provisioning workflow on a `codex/` branch. Merge only after review.

- [ ] **Step 4: Set the repository secret and run the workflow after merge**

Use `gh secret set AIVO_INTERNAL_SERVICE_TOKEN`, dispatch `Provision AIVOYA Service DEV`, inspect the logs for the smoke assertion only, and verify that `https://dev.szyqai.com/api/v1/openapi.json` and `https://dev.szyqai.com/api/v1/docs` respond after deployment.
