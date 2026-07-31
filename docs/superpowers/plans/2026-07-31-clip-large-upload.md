# AI 视频剪辑 10GB 上传与直链导入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make only `/agent/clip` accept local video files or public direct-video URLs up to 10 GiB, resume interrupted local uploads, and process the resulting clip/remix jobs durably without sending source files to Fal or through the Next.js request body.

**Architecture:** The browser uploads 64 MiB multipart chunks directly to a dedicated private S3-compatible input bucket using short-lived server-issued presigned URLs. PostgreSQL persists resumable upload records and durable clip jobs; Next.js instrumentation runs a single-lease background worker that imports public URLs, downloads private input objects to the VPS work disk, runs the existing local FFmpeg/OpenAI clip pipeline, and writes output media to the existing public owned object store. `/api/clip-status` becomes a read-only progress endpoint for these new jobs, while legacy clip URL/Fal flows remain unchanged.

**Tech Stack:** Next.js App Router, TypeScript, PostgreSQL (`pg`), AWS SDK v3 S3 multipart/presigning, existing S3-compatible Contabo storage, Node streams, FFmpeg, existing local clip pack, IndexedDB, Node test runner, Playwright QA.

## Global Constraints

- Scope is limited to `AI 视频剪辑/混剪` at `/agent/clip`; do not change `/api/upload`, `src/lib/fal-media.ts`, digital humans, poster/image tools, or their upload limits.
- The maximum accepted input total per clip job is exactly `10 * 1024 * 1024 * 1024` bytes (`10 GiB`); for remix this is the sum of all selected source videos, not 10 GiB per item.
- Local uploads use 64 MiB S3 multipart parts, maximum three concurrent browser PUTs, three retries per part, and IndexedDB resume data keyed by `name:size:lastModified`.
- Large source files must never be posted to Next.js, buffered in `FormData`, or uploaded to Fal storage.
- Public URL imports accept only public HTTPS direct-video files, revalidate every redirect, follow at most three redirects, reject credentials/private or reserved IP destinations, and hard-stop streaming above 10 GiB.
- Source objects are stored in a dedicated private bucket configured with `CLIP_STORAGE_*`; generated clip outputs use the existing owned public object storage configured with `OBJECT_STORAGE_*`, never Fal.
- Only one large clip/import worker may actively process a job at a time; PostgreSQL leases prevent duplicate work across PM2/Next instances.
- The worker fails before FFmpeg begins unless the work disk has at least `CLIP_WORK_DIR_MIN_FREE_BYTES` free (default `30 GiB`).
- Failed jobs retain the last real progress value below 100. Only completed jobs report progress `100`.
- Incomplete upload sessions and imported source objects are cleaned after 24 hours. Do not delete completed generated asset outputs.
- Preserve existing `dev`/`main` deployment behavior. The worker starts from Node instrumentation, so no new long-lived command or GitHub deployment process is required.
- Every new database query is parameterized and every upload/job lookup is scoped to the authenticated user.

---

## File Structure

| Path | Responsibility |
| --- | --- |
| `supabase/migrations/0027_clip_large_uploads.sql` | Persistent upload session and durable clip-job tables, constraints, indexes, and lease fields. |
| `src/lib/clip-large-upload-contract.ts` | Shared constants, request/result types, byte/part validation, and source-count/total-size rules that are pure and unit-testable. |
| `src/lib/clip-large-upload-schema.ts` | Runtime idempotent schema check used during instrumentation boot for VPSes that have not yet applied the migration. |
| `src/lib/clip-large-upload-store.ts` | User-scoped PostgreSQL data access for upload sessions, import leases, clip jobs, job progress, and cleanup candidates. |
| `src/lib/clip-private-storage.ts` | Private S3 client, multipart lifecycle, presigned part URLs, owned-object download stream, and private-object deletion. |
| `src/lib/object-storage.ts` | Add a narrow streaming `uploadGeneratedClipFile()` helper for clip results to the existing public owned bucket. |
| `src/lib/remote-clip-import.ts` | DNS/IP-aware public URL validation, redirect revalidation, bounded streaming import to the private bucket. |
| `src/lib/clip-large-worker.ts` | Lease-based background runner for URL imports and local FFmpeg clip/remix jobs. |
| `src/instrumentation.node.ts` | Ensure the new schema and start one large-clip worker loop at Node server boot. |
| `src/app/api/clip/uploads/init/route.ts` | Create or resume a local multipart upload session. |
| `src/app/api/clip/uploads/part-url/route.ts` | Issue a short-lived signed URL for one allowed multipart part. |
| `src/app/api/clip/uploads/complete/route.ts` | Complete S3 multipart upload and verify size/content metadata. |
| `src/app/api/clip/uploads/abort/route.ts` | Abort a user-owned multipart upload and mark the session cancelled. |
| `src/app/api/clip/uploads/[id]/route.ts` | Return user-scoped source readiness/import/upload status to resume UI polling. |
| `src/app/api/clip/import-url/route.ts` | Queue one server-side public direct-video import without downloading it in the request handler. |
| `src/app/api/clip/route.ts` | Accept exclusive `clipUploadId`/`clipUploadIds` sources, create a durable large clip job, and retain every legacy source path unchanged. |
| `src/app/api/clip-status/route.ts` | Return durable large-job status without starting expensive work in a polling request; preserve legacy status handling. |
| `src/lib/local-clip-pack.ts` | Export result-duration normalization that accepts an injected output uploader, so large jobs never call Fal. |
| `src/app/agent/clip/page.tsx` | Replace clip-only use of `/api/upload` with resumable direct upload and background URL-import UX. |
| `src/lib/clip-large-upload-client.ts` | Browser-only IndexedDB persistence, multipart queue, retry/backoff, aggregate progress, cancel, and status polling. |
| `tests/clip-large-upload-contract.test.ts` | Executable unit tests for 10 GiB limits, part planning, aggregate remix limits, and terminal progress semantics. |
| `tests/clip-large-upload-regression.test.mjs` | Route/UI/static guardrails proving clip uses the large-upload flow and generic `/api/upload` remains unchanged. |
| `tests/clip-large-worker-regression.test.mjs` | Worker/instrumentation guardrails proving jobs are lease-backed and no poll request runs FFmpeg for the new path. |
| `docs/operations/clip-large-upload.md` | Storage CORS/private bucket, environment, disk, migration, cleanup, and release checklist. |
| `package.json`, `package-lock.json` | Add the runtime `@aws-sdk/s3-request-presigner` dependency and focused `test:clip-large` command. |

## Shared Interfaces

All later tasks use the following contracts; implement them exactly in `src/lib/clip-large-upload-contract.ts`.

```ts
export const CLIP_MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;
export const CLIP_MULTIPART_PART_BYTES = 64 * 1024 * 1024;
export const CLIP_MAX_SOURCES_PER_JOB = 10;
export const CLIP_MAX_CONCURRENT_PARTS = 3;

export type ClipUploadState =
  | "uploading"
  | "importing"
  | "ready"
  | "failed"
  | "cancelled"
  | "expired";

export type ClipJobState = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface ClipUploadRecord {
  id: string;
  userId: string;
  state: ClipUploadState;
  objectKey: string;
  multipartUploadId: string | null;
  originalName: string;
  contentType: string;
  expectedBytes: number;
  receivedBytes: number;
  fingerprint: string | null;
  sourceUrl: string | null;
  completedParts: Array<{ partNumber: number; etag: string }>;
  progress: number;
  phase: string;
  message: string;
  error: string | null;
}

export interface ClipLargeJobRecord {
  id: string;
  assetId: string;
  userId: string;
  state: ClipJobState;
  uploadIds: string[];
  mode: "single" | "multi";
  progress: number;
  phase: string;
  message: string;
  result: ClipResult[];
  error: string | null;
}

export function assertClipSourceSize(bytes: number): void;
export function assertClipSourceSet(sources: Array<{ id: string; bytes: number }>, mode: "single" | "multi"): void;
export function multipartPartCount(bytes: number): number;
export function maxPartNumber(bytes: number): number;
```

`ClipResult` remains the existing type exported from `src/lib/heygen.ts`; do not duplicate a client-only incompatible variant in server code.

### Task 1: Add Persistent Large-Upload Contract, Schema, and Private Multipart APIs

**Files:**
- Create: `supabase/migrations/0027_clip_large_uploads.sql`
- Create: `src/lib/clip-large-upload-contract.ts`
- Create: `src/lib/clip-large-upload-schema.ts`
- Create: `src/lib/clip-large-upload-store.ts`
- Create: `src/lib/clip-private-storage.ts`
- Create: `src/app/api/clip/uploads/init/route.ts`
- Create: `src/app/api/clip/uploads/part-url/route.ts`
- Create: `src/app/api/clip/uploads/complete/route.ts`
- Create: `src/app/api/clip/uploads/abort/route.ts`
- Create: `src/app/api/clip/uploads/[id]/route.ts`
- Modify: `package.json`
- Modify: `package-lock.json`
- Test: `tests/clip-large-upload-contract.test.ts`
- Test: `tests/clip-large-upload-regression.test.mjs`

**Consumes:** Existing `getPool()` from `src/lib/pg.ts`, `resolveActiveUserSession()`/`inactiveSessionResponse()` from `src/lib/user-session.ts`, `@aws-sdk/client-s3`, and the protected `/api/clip` prefix in `src/proxy.ts`.

**Produces:** A user-scoped private multipart upload API that accepts metadata only, returns short-lived presigned part PUT URLs, and yields a `ready` `ClipUploadRecord` after a `HeadObject` verification. It never calls `/api/upload`, `fal.storage`, or `req.formData()`.

- [ ] **Step 1: Write failing pure-contract tests**

Create `tests/clip-large-upload-contract.test.ts` with executable assertions for exactly 10 GiB acceptance, 10 GiB plus one byte rejection, 160 parts for 10 GiB with 64 MiB parts, an invalid part number rejection, and total-source enforcement for a remix:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  CLIP_MAX_UPLOAD_BYTES,
  CLIP_MULTIPART_PART_BYTES,
  assertClipSourceSet,
  assertClipSourceSize,
  multipartPartCount,
} from "@/lib/clip-large-upload-contract";

test("allows one 10 GiB clip source and plans 64 MiB parts", () => {
  assert.doesNotThrow(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES));
  assert.equal(multipartPartCount(CLIP_MAX_UPLOAD_BYTES), 160);
  assert.equal(CLIP_MULTIPART_PART_BYTES, 64 * 1024 * 1024);
});

test("rejects a source or remix aggregate above 10 GiB", () => {
  assert.throws(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES + 1), /10 GiB/);
  assert.throws(
    () => assertClipSourceSet([
      { id: "one", bytes: 6 * 1024 ** 3 },
      { id: "two", bytes: 5 * 1024 ** 3 },
    ], "multi"),
    /合计/,
  );
});
```

- [ ] **Step 2: Run the focused test and verify it fails before implementation**

Run: `node --import tsx --test tests/clip-large-upload-contract.test.ts`

Expected: FAIL because `@/lib/clip-large-upload-contract` does not exist.

- [ ] **Step 3: Create the migration and runtime schema guard**

Create two durable tables. `clip_uploads` tracks browser multipart and background URL imports. `clip_large_jobs` tracks work separately from `generated_assets`, so polling can never accidentally start an FFmpeg job. Include lease fields, timestamps, `CHECK` constraints, and indexes:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS clip_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('uploading','importing','ready','failed','cancelled','expired')),
  object_key TEXT NOT NULL UNIQUE,
  multipart_upload_id TEXT,
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  expected_bytes BIGINT NOT NULL CHECK (expected_bytes > 0 AND expected_bytes <= 10737418240),
  received_bytes BIGINT NOT NULL DEFAULT 0 CHECK (received_bytes >= 0),
  fingerprint TEXT,
  source_url TEXT,
  completed_parts JSONB NOT NULL DEFAULT '[]'::jsonb,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  phase TEXT NOT NULL DEFAULT 'uploading',
  message TEXT NOT NULL DEFAULT '',
  error TEXT,
  lease_id UUID,
  lease_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours'
);

CREATE INDEX IF NOT EXISTS idx_clip_uploads_user_state_updated
  ON clip_uploads (user_id, state, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_clip_uploads_lease
  ON clip_uploads (state, lease_expires_at, created_at);

CREATE TABLE IF NOT EXISTS clip_large_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES generated_assets(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','running','completed','failed','cancelled')),
  mode TEXT NOT NULL CHECK (mode IN ('single','multi')),
  upload_ids JSONB NOT NULL,
  requested_clip_count INTEGER NOT NULL CHECK (requested_clip_count BETWEEN 1 AND 10),
  duration_type TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL,
  title TEXT,
  prompt TEXT,
  captions BOOLEAN,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  phase TEXT NOT NULL DEFAULT 'queued',
  message TEXT NOT NULL DEFAULT '任务已提交，等待处理',
  result JSONB NOT NULL DEFAULT '[]'::jsonb,
  error TEXT,
  lease_id UUID,
  lease_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clip_large_jobs_user_updated
  ON clip_large_jobs (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_clip_large_jobs_worker
  ON clip_large_jobs (state, lease_expires_at, created_at);
```

Implement `ensureClipLargeUploadSchema()` with the same idempotent SQL and the retry/reset pattern already used by `ensureGeneratedAssetsSchema()`. It must return immediately when `DATABASE_URL` is absent.

- [ ] **Step 4: Implement pure contract and user-scoped PostgreSQL store**

Implement strict metadata validation in the contract module: only finite positive bytes, valid video MIME strings, no more than ten sources, exactly one source for `single`, at least two for `multi`, and a 10 GiB aggregate. In the store, expose only owner-scoped operations. The key query shapes must be parameterized and preserve idempotency:

```ts
export async function findResumableClipUpload(
  userId: string,
  fingerprint: string,
): Promise<ClipUploadRecord | null>;

export async function createClipUpload(input: {
  userId: string;
  originalName: string;
  contentType: string;
  expectedBytes: number;
  fingerprint?: string;
  objectKey: string;
  multipartUploadId?: string;
  sourceUrl?: string;
  state: "uploading" | "importing";
}): Promise<ClipUploadRecord>;

export async function getClipUploadForUser(id: string, userId: string): Promise<ClipUploadRecord | null>;
export async function completeClipUploadForUser(
  id: string,
  userId: string,
  receivedBytes: number,
  parts: Array<{ partNumber: number; etag: string }>,
): Promise<ClipUploadRecord | null>;
```

Use a transaction with `SELECT ... FOR UPDATE` for `findResumableClipUpload`/create so a double-click cannot create two active multipart sessions for the same fingerprint. Never log source URLs containing query strings or object-storage credentials.

- [ ] **Step 5: Implement private S3 multipart lifecycle and the five API routes**

Add `@aws-sdk/s3-request-presigner` to production dependencies. `clip-private-storage.ts` must require all `CLIP_STORAGE_*` values below and throw one neutral configuration error if any are missing:

```text
CLIP_STORAGE_ENABLED=true
CLIP_STORAGE_ENDPOINT=https://<private-s3-endpoint>
CLIP_STORAGE_REGION=us-east-1
CLIP_STORAGE_ACCESS_KEY=<server-only>
CLIP_STORAGE_SECRET_KEY=<server-only>
CLIP_STORAGE_BUCKET=<private-input-bucket>
CLIP_STORAGE_FORCE_PATH_STYLE=true
```

Implement these operations using AWS SDK commands, with server-generated keys only:

```ts
export async function createPrivateMultipartUpload(input: {
  objectKey: string;
  contentType: string;
  originalName: string;
}): Promise<{ multipartUploadId: string }>;

export async function createPrivateUploadPartUrl(input: {
  objectKey: string;
  multipartUploadId: string;
  partNumber: number;
}): Promise<{ url: string; expiresAt: string }>;

export async function completePrivateMultipartUpload(input: {
  objectKey: string;
  multipartUploadId: string;
  parts: Array<{ partNumber: number; etag: string }>;
}): Promise<{ bytes: number; contentType: string }>;
```

Generate keys as `clip-input/<userId>/<uploadId>/source.<safe-extension>`; sanitize the filename solely for the optional extension and never allow a client key or path component. Set presigned URL expiry to 15 minutes. In every route: resolve the active session before touching the store, return `401` via the existing helper if invalid, return `413` for byte/part-limit violations, `409` for invalid state transitions, and neutral `503` for missing database or storage configuration.

Route contracts:

```ts
// POST /api/clip/uploads/init
// body { fileName, size, contentType, fingerprint }
// response { upload, partSize: 67108864, maxBytes: 10737418240, resumed }

// POST /api/clip/uploads/part-url
// body { uploadId, partNumber }
// response { url, expiresAt }

// POST /api/clip/uploads/complete
// body { uploadId, parts: [{ partNumber, etag }] }
// response { upload: { id, state: "ready", expectedBytes, receivedBytes } }

// POST /api/clip/uploads/abort
// body { uploadId }
// response { upload: { id, state: "cancelled" } }

// GET /api/clip/uploads/:id
// response { upload: { id, state, progress, phase, message, error, expectedBytes, receivedBytes } }
```

Complete must call `HeadObject` after S3 multipart completion and reject/abort when the actual byte count differs from `expectedBytes` or the final content type is not `video/*`. Do not make any change to `src/app/api/upload/route.ts`, `src/lib/fal-media.ts`, or `next.config.ts`.

- [ ] **Step 6: Add regression guards for scope and run Task 1 tests**

Create `tests/clip-large-upload-regression.test.mjs` with these assertions:

```js
assert.match(await read("src/app/api/clip/uploads/init/route.ts"), /resolveActiveUserSession/);
assert.match(await read("src/lib/clip-private-storage.ts"), /CreateMultipartUploadCommand/);
assert.match(await read("src/lib/clip-private-storage.ts"), /getSignedUrl/);
assert.doesNotMatch(await read("src/app/api/clip/uploads/init/route.ts"), /formData\(/);
assert.doesNotMatch(await read("src/app/api/clip/uploads/init/route.ts"), /fal\.storage/);
assert.match(await read("src/app/api/upload/route.ts"), /MAX_UPLOAD_TOTAL_BYTES = 200 \* 1024 \* 1024/);
assert.match(await read("src/lib/fal-media.ts"), /MAX_VIDEO_BYTES = 100 \* 1024 \* 1024/);
```

Run:

```bash
node --import tsx --test tests/clip-large-upload-contract.test.ts
node --test tests/clip-large-upload-regression.test.mjs
npx tsc --noEmit
```

Expected: all new tests pass and type checking has no new error attributable to the task.

- [ ] **Step 7: Commit Task 1**

```bash
git add package.json package-lock.json supabase/migrations/0027_clip_large_uploads.sql \
  src/lib/clip-large-upload-contract.ts src/lib/clip-large-upload-schema.ts \
  src/lib/clip-large-upload-store.ts src/lib/clip-private-storage.ts \
  src/app/api/clip/uploads tests/clip-large-upload-contract.test.ts \
  tests/clip-large-upload-regression.test.mjs
git commit -m "feat(clip): add resumable private multipart uploads"
```

### Task 2: Add Safe Public URL Import and Durable Job Queue

**Files:**
- Create: `src/lib/remote-clip-import.ts`
- Create: `src/lib/clip-large-worker.ts`
- Modify: `src/lib/clip-large-upload-store.ts`
- Modify: `src/lib/clip-private-storage.ts`
- Modify: `src/lib/object-storage.ts`
- Modify: `src/instrumentation.node.ts`
- Create: `src/app/api/clip/import-url/route.ts`
- Create: `tests/clip-large-worker-regression.test.mjs`
- Test: `tests/clip-large-upload-contract.test.ts`
- Test: `tests/clip-large-worker-regression.test.mjs`

**Consumes:** Task 1 storage/session records, existing `Upload` from `@aws-sdk/lib-storage`, `getPool()`, and the existing instrumentation boot lifecycle.

**Produces:** Background-only direct-link imports and a one-at-a-time, durable worker lease loop. No request handler streams a remote video or runs FFmpeg.

- [ ] **Step 1: Write failing URL-import and worker guard tests**

Add tests that first fail because the modules/routes do not exist and then protect the intended boundary:

```js
const importRoute = await read("src/app/api/clip/import-url/route.ts");
const worker = await read("src/lib/clip-large-worker.ts");
const instrumentation = await read("src/instrumentation.node.ts");

assert.match(importRoute, /queuePublicClipImport/);
assert.doesNotMatch(importRoute, /await fetch\(/);
assert.match(worker, /dns\.promises\.lookup/);
assert.match(worker, /CLIP_LARGE_JOB_CONCURRENCY/);
assert.match(worker, /claimNextClipLargeJob/);
assert.match(instrumentation, /startClipLargeWorker/);
```

- [ ] **Step 2: Run the worker regression test and verify it fails**

Run: `node --test tests/clip-large-worker-regression.test.mjs`

Expected: FAIL because the URL importer and worker do not exist.

- [ ] **Step 3: Implement DNS-aware remote direct-video validation and stream-to-private-store import**

`remote-clip-import.ts` must validate each redirect target before fetching it. Resolve every A/AAAA answer with `node:dns/promises`, reject loopback, RFC1918, carrier-grade NAT, link-local, multicast, unspecified, IPv6 loopback/link-local/unique-local, and any hostname that resolves only to blocked addresses. Reject URL credentials and all non-HTTPS protocols.

Use `redirect: "manual"`, repeat URL + DNS validation on each of at most three redirects, and only accept final `200` with `content-type` beginning `video/`. Prefer a `HEAD` request for `content-length`; if it is absent or unsupported, stream with a byte counter that destroys the stream and marks the import failed as soon as received bytes exceed `CLIP_MAX_UPLOAD_BYTES`.

Expose this server-only operation:

```ts
export async function importPublicClipVideo(input: {
  sourceUrl: string;
  upload: ClipUploadRecord;
  onProgress: (event: { progress: number; phase: string; message: string; receivedBytes: number }) => Promise<void>;
}): Promise<{ bytes: number; contentType: string }>;
```

It must stream the response body into the private bucket with `Upload` and multipart enabled, must never call `response.arrayBuffer()`, and must remove a partially written object if import fails.

- [ ] **Step 4: Implement durable store leases and worker scheduling**

Extend the store with atomic lease methods. Each must use a transaction and `FOR UPDATE SKIP LOCKED`; a lease can be stolen only after `lease_expires_at < now()`.

```ts
export async function claimNextClipImport(workerId: string, leaseMs: number): Promise<ClipUploadRecord | null>;
export async function claimNextClipLargeJob(workerId: string, leaseMs: number): Promise<ClipLargeJobRecord | null>;
export async function updateClipImportProgress(
  uploadId: string, workerId: string, patch: { progress: number; phase: string; message: string; receivedBytes?: number },
): Promise<void>;
export async function markClipImportReady(uploadId: string, workerId: string, actualBytes: number, contentType: string): Promise<void>;
export async function markClipImportFailed(uploadId: string, workerId: string, error: string): Promise<void>;
export async function createClipLargeJob(input: Omit<ClipLargeJobRecord, "id" | "state" | "progress" | "phase" | "message" | "result" | "error">): Promise<ClipLargeJobRecord>;
export async function getClipLargeJobForUser(id: string, userId: string): Promise<ClipLargeJobRecord | null>;
```

Add `startClipLargeWorker()` in `clip-large-worker.ts`. It must be no-op unless `CLIP_LARGE_UPLOAD_ENABLED=true`, `DATABASE_URL`, private clip storage, and public owned storage are configured. It runs immediately and every 15 seconds, uses one in-process mutex, has default concurrency `1`, and logs only opaque IDs/state. Call it from `registerNodeInstrumentation()` after schema initialization:

```ts
const { ensureClipLargeUploadSchema } = await import("@/lib/clip-large-upload-schema");
await ensureClipLargeUploadSchema();
const { startClipLargeWorker } = await import("@/lib/clip-large-worker");
startClipLargeWorker();
```

- [ ] **Step 5: Add public URL queue route and public owned-output helper**

`POST /api/clip/import-url` accepts only `{ url }`, checks the active user and coarse HTTPS syntax, creates a `clip_uploads` record in `importing`, and returns immediately:

```json
{
  "upload": {
    "id": "uuid",
    "state": "importing",
    "progress": 0,
    "phase": "queued",
    "message": "视频链接已提交，正在后台导入"
  }
}
```

Do not fetch the URL in this route. The worker performs the strict validation and import. Extend `object-storage.ts` with a streaming `uploadGeneratedClipFile(assetId, localPath, mime, suffix)` function that writes a deterministic `generated/<assetId>/clip/<suffix>` public object and returns the owned public URL. It may reuse the existing public object-storage config but must throw if that output storage is not configured; it must not fall back to `uploadFileToFal`.

- [ ] **Step 6: Run Task 2 tests and inspect worker boundary**

Run:

```bash
node --test tests/clip-large-upload-regression.test.mjs tests/clip-large-worker-regression.test.mjs
node --import tsx --test tests/clip-large-upload-contract.test.ts
npx tsc --noEmit
```

Expected: all pass. Confirm manually that `/api/clip/import-url` performs no remote `fetch`, while `remote-clip-import.ts` does bounded streaming and redirect revalidation.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/lib/remote-clip-import.ts src/lib/clip-large-worker.ts \
  src/lib/clip-large-upload-store.ts src/lib/clip-private-storage.ts \
  src/lib/object-storage.ts src/instrumentation.node.ts \
  src/app/api/clip/import-url tests/clip-large-worker-regression.test.mjs
git commit -m "feat(clip): queue direct video imports in durable worker"
```

### Task 3: Process Private Sources Through the Existing Clip Pipeline

**Files:**
- Modify: `src/lib/clip-large-worker.ts`
- Modify: `src/lib/clip-private-storage.ts`
- Modify: `src/lib/local-clip-pack.ts`
- Modify: `src/lib/clip-large-upload-store.ts`
- Modify: `src/app/api/clip/route.ts`
- Modify: `src/app/api/clip-status/route.ts`
- Modify: `tests/clip-regression.test.mjs`
- Modify: `tests/clip-status-background-regression.test.mjs`
- Test: `tests/clip-large-upload-contract.test.ts`
- Test: `tests/clip-large-worker-regression.test.mjs`

**Consumes:** Task 1 ready private uploads and Task 2 durable worker/owned output uploader.

**Produces:** Large source uploads create queue-backed local highlight/remix jobs. The worker materializes private objects to the VPS work directory, invokes the existing local FFmpeg/OpenAI pipeline with `localSourcePath`/`localSourcePaths`, stores output only in owned public object storage, and exposes true persisted progress through `/api/clip-status`.

- [ ] **Step 1: Write failing integration-contract tests for durable job behavior**

Add assertions to existing regression tests for the new branch without weakening old branches:

```js
assert.match(clipRoute, /clipUploadId/);
assert.match(clipRoute, /clipUploadIds/);
assert.match(clipRoute, /createClipLargeJob/);
assert.match(statusRoute, /getClipLargeJobForUser/);
assert.match(statusRoute, /progress: Math\.min\(99, job\.progress\)/);
assert.doesNotMatch(statusRoute, /progress:\s*100,[\s\S]{0,180}phase:\s*"failed"/);
assert.match(worker, /localSourcePath/);
assert.match(worker, /localSourcePaths/);
assert.match(worker, /uploadGeneratedClipFile/);
assert.doesNotMatch(worker, /uploadFileToFal/);
```

- [ ] **Step 2: Run the regression tests and verify the new assertions fail**

Run:

```bash
node --test tests/clip-regression.test.mjs tests/clip-status-background-regression.test.mjs tests/clip-large-worker-regression.test.mjs
```

Expected: FAIL because the request/worker branches have not been implemented.

- [ ] **Step 3: Add private-object materialization and public result upload injection**

Implement `downloadPrivateClipObjectToTemp(upload, onProgress)` in `clip-private-storage.ts` using `GetObjectCommand`, `Readable` stream piping, a unique `tempPath()` destination, and an exact received-byte check. Never generate a public input URL.

Move the duration-normalization helper from `clip-status` into `local-clip-pack.ts` so it can take the same output uploader as render output:

```ts
export async function enforceTargetClipDurations(
  clips: ClipResult[],
  durationType: string | undefined,
  uploadFile: ClipOutputUploader = uploadFileToFal,
): Promise<{ clips: ClipResult[]; adjusted: boolean }>;
```

The legacy status route continues calling it without the third argument and therefore retains legacy behavior. The large worker passes `uploadGeneratedClipFile` so neither rendering nor short-clip padding calls Fal.

- [ ] **Step 4: Implement worker job execution with disk preflight and persisted true progress**

Before processing a queued job, load all owner-scoped uploads and require `state === "ready"`; calculate the aggregate source bytes again and call `assertClipSourceSet`. Check `fs.statfs(process.env.CLIP_WORK_DIR || os.tmpdir())`; fail with an actionable neutral message if available space is below `CLIP_WORK_DIR_MIN_FREE_BYTES` (default `30 * 1024 ** 3`).

For single jobs call:

```ts
await generateLocalClipPack({
  videoUrl: "private://clip-source",
  localSourcePath: sourcePaths[0],
  clipCount: job.requestedClipCount,
  durationType: job.durationType,
  aspectRatio: job.aspectRatio,
  title: job.title || "AI 视频剪辑",
  uploadFile: ownedOutputUploader,
  onProgress: persistProgress,
});
```

For remix jobs call `generateLocalRemixClipPack` with placeholder `videoUrls`, all `localSourcePaths`, and the same uploader. Persist monotonic stages `queued`, `downloading`, `analyzing`, `planning`, `rendering`, `validating`, `uploading`, `completed`; cap non-terminal updates at 99. On success, store complete `ClipResult[]` in `clip_large_jobs.result`, call `markDone()` for the generated asset using already-owned public URLs, then mark the durable job complete at 100. On failure, store the sanitized message, retain the last progress clamped to 99, call `markFailed()`/the existing refundable local generation path, release the lease, and clean every temporary source/render file in `finally`.

- [ ] **Step 5: Integrate the new source contract into `/api/clip` and `/api/clip-status` without changing legacy routes**

Extend `/api/clip` input with two mutually exclusive fields:

```ts
type LargeClipSourceBody = {
  clipUploadId?: string;
  clipUploadIds?: string[];
};
```

Reject any request combining one of these fields with `videoUrl`, `videoUrls`, or `assetId`. Resolve the user first, fetch each upload only through `getClipUploadForUser`, require all `ready`, enforce aggregate size and source count, charge exactly as today, create the existing `generated_assets` pending row, then call `createClipLargeJob` and return a job ID with a distinct `large-clip-` prefix. Do not register large jobs in `local-clip-runtime`; persistence is mandatory.

At the top of `/api/clip-status`, detect a large job ID, resolve the active user, retrieve the user-owned durable job, and return its persisted state. Convert `queued`/`running` to the current UI statuses; return stored clips at completion. Return `failed` with `progress: Math.min(99, job.progress)` and the stored message. Do not call FFmpeg, start a worker, or synthesize progress in this read path. Leave old `deferred-clip-*`, HeyGen compatibility, and source-url behavior in place.

- [ ] **Step 6: Run Task 3 tests and production build**

Run:

```bash
node --test tests/clip-regression.test.mjs tests/clip-status-background-regression.test.mjs tests/clip-large-upload-regression.test.mjs tests/clip-large-worker-regression.test.mjs
node --import tsx --test tests/clip-large-upload-contract.test.ts
npx tsc --noEmit
npm run build
```

Expected: all targeted tests and build pass. Any pre-existing unrelated type/test failure must be recorded with its file and message, not silently ignored.

- [ ] **Step 7: Commit Task 3**

```bash
git add src/lib/clip-large-worker.ts src/lib/clip-private-storage.ts \
  src/lib/local-clip-pack.ts src/lib/clip-large-upload-store.ts \
  src/app/api/clip/route.ts src/app/api/clip-status/route.ts \
  tests/clip-regression.test.mjs tests/clip-status-background-regression.test.mjs
git commit -m "feat(clip): process private 10gb sources in worker"
```

### Task 4: Replace Clip Page Source Intake With Resume, URL Import, and Truthful Progress

**Files:**
- Create: `src/lib/clip-large-upload-client.ts`
- Modify: `src/app/agent/clip/page.tsx`
- Modify: `tests/clip-ui-poll-regression.test.mjs`
- Modify: `tests/clip-large-upload-regression.test.mjs`
- Test: `tests/clip-large-upload-contract.test.ts`
- Test: `tests/clip-ui-poll-regression.test.mjs`

**Consumes:** Task 1 multipart endpoints, Task 2 URL import endpoint/status, Task 3 `clipUploadId(s)` submit contract and persisted status response.

**Produces:** `/agent/clip` supports a local file or direct public URL for both single and remix modes, routes all clip sources through private storage, shows meaningful upload/import/processing stages, and lets the user cancel or resume an interrupted local upload.

- [ ] **Step 1: Write failing UI regression assertions**

Extend `tests/clip-large-upload-regression.test.mjs` and `tests/clip-ui-poll-regression.test.mjs` with precise expectations:

```js
assert.match(page, /CLIP_MAX_UPLOAD_BYTES/);
assert.match(page, /uploadClipFileMultipart/);
assert.match(page, /queuePublicClipImport/);
assert.match(page, /clipUploadIds/);
assert.doesNotMatch(page, /xhr\.open\("POST", "\/api\/upload"\)/);
assert.doesNotMatch(page, /超过 100MB 上限/);
assert.match(page, /继续上传/);
assert.match(page, /取消上传/);
assert.match(page, /已上传 .*\/.* · .*MB\/s/);
```

- [ ] **Step 2: Run UI tests and verify they fail before the page changes**

Run:

```bash
node --test tests/clip-ui-poll-regression.test.mjs tests/clip-large-upload-regression.test.mjs
```

Expected: FAIL because the page still sends an XHR `FormData` request to `/api/upload` and contains the old 100MB message.

- [ ] **Step 3: Implement the browser multipart client with IndexedDB recovery**

Create a browser-only module with no server imports. Store per-file resume metadata in IndexedDB database `aivo-clip-uploads`, object store `uploads`, keyed by fingerprint `${file.name}:${file.size}:${file.lastModified}`. Persist `uploadId`, `partSize`, completed `{partNumber, etag}`, and the matching metadata after every successful part.

```ts
export async function uploadClipFileMultipart(input: {
  file: File;
  onProgress: (state: {
    completedBytes: number;
    totalBytes: number;
    percent: number;
    bytesPerSecond: number;
    completedParts: number;
    totalParts: number;
  }) => void;
  signal?: AbortSignal;
}): Promise<{ uploadId: string; name: string; size: number }>;

export async function abortClipFileMultipart(uploadId: string): Promise<void>;
export async function queuePublicClipImport(url: string): Promise<{ uploadId: string }>;
export async function waitForClipUploadReady(uploadId: string, signal?: AbortSignal): Promise<void>;
```

Fetch a signed URL only for a missing part. PUT the `Blob.slice()` directly with up to three concurrent workers. Retry a failed part three times with `500ms`, `1500ms`, and `3500ms` delays; after a terminal failure retain IndexedDB state and show “继续上传” rather than changing mode. Remove the IndexedDB record only after `/complete` returns `ready` or an explicit successful abort.

- [ ] **Step 4: Refactor only the clip source UI and submit payload**

Replace `sourceUrl`/`MultiSource.url` as the ready condition with source objects that own an `uploadId`, name, byte size, source method, and `ready|uploading|importing|failed` state. Keep source cards and mode selection visually consistent with the current page.

Use these exact user-facing rules:

```text
单视频：支持 MP4 / MOV / WebM，最大 10GB。
混剪：至少 2 个素材，本次素材合计最大 10GB。
本地文件：上传中显示“已上传 X / Y · Z MB/s · 第 N/M 分片”，刷新或断网后重新选择同一文件可继续。
链接：显示“后台导入中”，只接受公开、可直接访问的视频文件；社媒分享页和需登录链接会失败。
```

When submitting, send exactly one of:

```ts
{ clipUploadId: singleSource.uploadId }
{ clipUploadIds: multiSources.map((source) => source.uploadId) }
```

Never include the original public URL or private object key in `/api/clip`. Preserve current title, duration, captions, platform, and generated-assets persistence UI. On processing failure, show the API’s actual message and do not set the progress bar to 100.

- [ ] **Step 5: Run Task 4 tests, type check, and local browser smoke test**

Run:

```bash
node --test tests/clip-ui-poll-regression.test.mjs tests/clip-large-upload-regression.test.mjs tests/clip-large-worker-regression.test.mjs
node --import tsx --test tests/clip-large-upload-contract.test.ts
npx tsc --noEmit
npm run build
```

Then use Playwright with a small local MP4 and a mocked signed-part endpoint to verify: a normal clip page upload creates multiple/complete calls, a refresh preserves resumable state, an import URL remains in `importing` until status polling changes it, and an old `/api/upload` request is never issued from `/agent/clip`.

- [ ] **Step 6: Commit Task 4**

```bash
git add src/lib/clip-large-upload-client.ts src/app/agent/clip/page.tsx \
  tests/clip-ui-poll-regression.test.mjs tests/clip-large-upload-regression.test.mjs
git commit -m "feat(clip): add resumable 10gb source intake"
```

### Task 5: Operational Hardening, Review Gates, and QA Release Validation

**Files:**
- Create: `docs/operations/clip-large-upload.md`
- Modify: `package.json`
- Modify: `tests/clip-large-worker-regression.test.mjs`
- Test: `tests/clip-large-upload-contract.test.ts`
- Test: `tests/clip-large-upload-regression.test.mjs`
- Test: `tests/clip-large-worker-regression.test.mjs`
- Test: `tests/clip-regression.test.mjs`
- Test: `tests/clip-status-background-regression.test.mjs`
- Test: `tests/clip-ui-poll-regression.test.mjs`

**Consumes:** All prior tasks.

**Produces:** A deployable, explicitly configured feature with automated safeguards and a QA checklist that prevents enabling 10GB source processing before bucket CORS, private access, disk, and worker operation are verified.

- [ ] **Step 1: Add the focused test command and operational document**

Add this command without changing the existing broad `test` command:

```json
"test:clip-large": "node --import tsx --test tests/clip-large-upload-contract.test.ts && node --test tests/clip-large-upload-regression.test.mjs tests/clip-large-worker-regression.test.mjs tests/clip-ui-poll-regression.test.mjs"
```

Document the exact rollout order in `docs/operations/clip-large-upload.md`:

1. Create a dedicated **private** S3 bucket for `CLIP_STORAGE_BUCKET`; disallow anonymous `GetObject` and bucket listing.
2. Set the seven `CLIP_STORAGE_*` environment values plus `CLIP_LARGE_UPLOAD_ENABLED=true`, `CLIP_MAX_UPLOAD_BYTES=10737418240`, `CLIP_WORK_DIR_MIN_FREE_BYTES=32212254720`, and `CLIP_LARGE_JOB_CONCURRENCY=1` in the correct `/opt/engintel[-dev]/.env` file.
3. Add browser CORS to only `https://dev.szyqai.com`, `https://aivo.szyqai.com`, and approved localhost development origins, allowing `PUT`, `GET`, `HEAD`, exposing `ETag`, and allowing `Content-Type`/`x-amz-*` request headers.
4. Confirm the normal `OBJECT_STORAGE_*` public bucket remains available for results; never put the private input bucket in `OBJECT_STORAGE_PUBLIC_BASE_URL`.
5. Apply `supabase/migrations/0027_clip_large_uploads.sql` before enabling the flag, then restart PM2 and verify `clip-large-worker started` in logs.
6. Verify at least 30 GiB free on the worker disk and set a disk monitoring alert below that threshold.
7. Roll out to `dev`, execute QA, then merge/push to `main` only after all checks pass.

- [ ] **Step 2: Run automated QA suite**

Run:

```bash
npm run test:clip-large
node --test tests/clip-regression.test.mjs tests/clip-status-background-regression.test.mjs tests/clip-deploy-regression.test.mjs
npx tsc --noEmit
npm run build
```

Expected: all pass. If a pre-existing unrelated test fails, record the exact test name and failure in the final verification report; do not weaken it or hide it.

- [ ] **Step 3: Run browser QA against a configured local/test object store**

Use Playwright for the following acceptance script. Do not use Fal or real production source media.

1. Open `/agent/clip` as a test account and select a 150–300 MiB test MP4; verify browser network traffic uses `/api/clip/uploads/*` and direct S3 PUTs, never `/api/upload`.
2. Interrupt after at least two part uploads, reload, reselect the exact same file, and verify the first requested part number is missing rather than already completed.
3. Upload a file represented by 10 GiB metadata plus one byte in the mocked boundary test; verify the client/API rejects it before any signed URL call.
4. Queue a public direct MP4 test URL; verify `importing` appears immediately, worker status moves through `validating`/`downloading`, and the completed object is private.
5. Attempt `http://127.0.0.1/video.mp4`, `https://localhost/video.mp4`, a URL with embedded credentials, and a redirect to a private IP; verify each fails without a server-side download.
6. Start a single-source job and a two-source remix whose aggregate size is below 10 GiB; verify background progress advances through real stages, job polling does not run FFmpeg, results appear in `我的资产`, and no source/result URL points at Fal.
7. Force a worker error after rendering begins; verify the UI reports `failed` with its last actual progress below 100.

Save the Playwright command output/screenshot paths in the task log; do not claim a real 10 GiB network upload passed unless a configured test bucket completed it.

- [ ] **Step 4: Perform two-stage code review before release**

Ask a fresh reviewer to inspect every changed file against the Global Constraints, with special focus on SSRF/DNS rebinding, user ownership, S3 multipart completion, 10 GiB aggregate enforcement, worker leases, no-Fal source/output behavior, cleanup, and preservation of `/api/upload`. Apply any valid findings, rerun the affected test commands, then ask a second reviewer to inspect only the final diff for regressions or missing tests.

- [ ] **Step 5: Commit Task 5**

```bash
git add package.json docs/operations/clip-large-upload.md tests/clip-large-worker-regression.test.mjs
git commit -m "docs(clip): document large upload rollout and qa"
```

## Final Verification Checklist

- [ ] `git diff origin/dev...HEAD -- src/app/api/upload/route.ts src/lib/fal-media.ts next.config.ts` is empty.
- [ ] `npm run test:clip-large` passes.
- [ ] Existing clip regression, background status, deployment regression, TypeScript, and production build pass.
- [ ] Browser QA covers resume, local source, URL import, SSRF failures, actual job progress, and a failed-job progress below 100.
- [ ] Worker is confirmed running from `src/instrumentation.node.ts`, not from an API polling request.
- [ ] Release environment has private-bucket CORS, all `CLIP_STORAGE_*` values, a successful migration, and at least 30 GiB work disk before `CLIP_LARGE_UPLOAD_ENABLED=true` is enabled.
- [ ] Only after DEV QA passes may the user choose to push the branch to `dev` and then `main`.
