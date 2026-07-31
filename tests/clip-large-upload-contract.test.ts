import assert from "node:assert/strict";
import test from "node:test";
import {
  CLIP_MAX_UPLOAD_BYTES,
  CLIP_MULTIPART_PART_BYTES,
  assertClipMultipartLayout,
  assertClipPartNumber,
  assertClipSourceSet,
  assertClipSourceSize,
  clipUploadLifecycleAction,
  decideClipUploadLifecycle,
  multipartPartCount,
} from "@/lib/clip-large-upload-contract";
import { privateClipStorageClientCacheIdentity } from "@/lib/clip-private-storage";
import type {
  ClipUploadPart,
  ClipUploadRecord,
} from "@/lib/clip-large-upload-contract";

test("allows one 10 GiB clip source and plans 64 MiB parts", () => {
  assert.doesNotThrow(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES));
  assert.equal(multipartPartCount(CLIP_MAX_UPLOAD_BYTES), 160);
  assert.equal(CLIP_MULTIPART_PART_BYTES, 64 * 1024 * 1024);
});

test("rejects a source or remix aggregate above 10 GiB", () => {
  assert.throws(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES + 1), /10 GiB/);
  assert.throws(
    () =>
      assertClipSourceSet(
        [
          { id: "one", bytes: 6 * 1024 ** 3 },
          { id: "two", bytes: 5 * 1024 ** 3 },
        ],
        "multi",
      ),
    /合计/,
  );
});

test("rejects multipart part numbers outside the planned upload", () => {
  const fiveParts = 5 * CLIP_MULTIPART_PART_BYTES;
  assert.doesNotThrow(() => assertClipPartNumber(5, fiveParts));
  assert.throws(() => assertClipPartNumber(0, fiveParts), /分片编号/);
  assert.throws(() => assertClipPartNumber(6, fiveParts), /分片编号/);
});

test("requires one source for single mode and two to ten for multi mode", () => {
  assert.throws(
    () => assertClipSourceSet([{ id: "one", bytes: 1024 }], "multi"),
    /至少 2 个/,
  );
  assert.throws(
    () =>
      assertClipSourceSet(
        [
          { id: "one", bytes: 1024 },
          { id: "two", bytes: 1024 },
        ],
        "single",
      ),
    /只能包含 1 个/,
  );
});

test("requires exact 64 MiB remote parts and matching submitted ETags", () => {
  const expectedBytes = CLIP_MULTIPART_PART_BYTES + 1024;
  const submitted = [
    { partNumber: 1, etag: '"etag-one"' },
    { partNumber: 2, etag: '"etag-two"' },
  ];
  const remote = [
    { partNumber: 1, etag: "etag-one", size: CLIP_MULTIPART_PART_BYTES },
    { partNumber: 2, etag: "etag-two", size: 1024 },
  ];

  assert.doesNotThrow(() =>
    assertClipMultipartLayout(expectedBytes, submitted, remote),
  );
  assert.throws(
    () =>
      assertClipMultipartLayout(expectedBytes, submitted, [
        { ...remote[0], size: CLIP_MULTIPART_PART_BYTES - 1 },
        { ...remote[1], size: 1025 },
      ]),
    /64 MiB|大小/,
  );
  assert.throws(
    () =>
      assertClipMultipartLayout(expectedBytes, submitted, [
        remote[0],
        { ...remote[1], etag: "different" },
      ]),
    /ETag/,
  );
});

test("lifecycle decisions enforce expiry and protect claimed completion", () => {
  const now = Date.parse("2026-07-31T06:00:00.000Z");
  const future = "2026-07-31T07:00:00.000Z";
  const past = "2026-07-31T05:00:00.000Z";

  assert.equal(
    clipUploadLifecycleAction(
      { state: "uploading", expiresAt: future },
      "complete",
      now,
    ),
    "claim",
  );
  assert.equal(
    clipUploadLifecycleAction(
      { state: "completing", expiresAt: past },
      "complete",
      now,
    ),
    "expired",
  );
  assert.equal(
    clipUploadLifecycleAction(
      { state: "completing", expiresAt: future },
      "abort",
      now,
    ),
    "reject",
  );
  assert.equal(
    clipUploadLifecycleAction(
      { state: "uploading", expiresAt: past },
      "part-url",
      now,
    ),
    "expired",
  );
});

test("owner-scoped lifecycle hides foreign uploads and makes completion idempotent", () => {
  const now = Date.parse("2026-07-31T06:00:00.000Z");
  const upload = {
    userId: "owner-a",
    state: "uploading" as const,
    expiresAt: "2026-07-31T07:00:00.000Z",
  };

  assert.equal(
    decideClipUploadLifecycle(upload, "owner-b", "complete", now),
    "missing",
  );
  assert.equal(
    decideClipUploadLifecycle(upload, "owner-a", "complete", now),
    "claim",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...upload, state: "completing" },
      "owner-a",
      "complete",
      now,
    ),
    "reconcile",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...upload, state: "completing" },
      "owner-a",
      "abort",
      now,
    ),
    "reject",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...upload, state: "ready" },
      "owner-a",
      "complete",
      now,
    ),
    "already-ready",
  );
});

test("expired lifecycle blocks new part URLs and allows cleanup-only abort", () => {
  const now = Date.parse("2026-07-31T06:00:00.000Z");
  const expired = {
    userId: "owner-a",
    state: "uploading" as const,
    expiresAt: "2026-07-31T05:00:00.000Z",
  };

  assert.equal(
    decideClipUploadLifecycle(expired, "owner-a", "part-url", now),
    "expired",
  );
  assert.equal(
    decideClipUploadLifecycle(expired, "owner-a", "complete", now),
    "expired",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...expired, state: "expired" },
      "owner-a",
      "part-url",
      now,
    ),
    "expired",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...expired, state: "expired" },
      "owner-a",
      "complete",
      now,
    ),
    "expired",
  );
  assert.equal(
    decideClipUploadLifecycle(
      { ...expired, state: "expired" },
      "owner-a",
      "abort",
      now,
    ),
    "cleanup",
  );
});

test("private storage cache identity changes on secret rotation without exposing secrets", () => {
  const base = {
    endpoint: "https://objects.example.test",
    region: "test-1",
    accessKey: "access",
    bucket: "private-clips",
    forcePathStyle: true,
  };
  const first = privateClipStorageClientCacheIdentity({
    ...base,
    secretKey: "secret-one",
  });
  const second = privateClipStorageClientCacheIdentity({
    ...base,
    secretKey: "secret-two",
  });

  assert.notEqual(first, second);
  assert.equal(first.includes("secret-one"), false);
  assert.equal(second.includes("secret-two"), false);
});

test("completion retry reconciles a finished object after a database failure", async () => {
  const { completeClaimedClipUpload } = await import(
    "@/app/api/clip/uploads/complete/route"
  );
  const expectedBytes = CLIP_MULTIPART_PART_BYTES + 1024;
  const parts = [
    { partNumber: 1, etag: '"etag-one"' },
    { partNumber: 2, etag: '"etag-two"' },
  ];
  const upload = {
    id: "upload-one",
    userId: "owner-a",
    objectKey: "clip-input/owner-a/upload-one/source.mp4",
    multipartUploadId: "multipart-one",
    expectedBytes,
    completedParts: parts,
  };
  let storedObject: { bytes: number; contentType: string } | null = null;
  let completeCalls = 0;
  let markReadyCalls = 0;
  const dependencies = {
    headObject: async () => storedObject,
    listParts: async () => [
      {
        partNumber: 1,
        etag: '"etag-one"',
        size: CLIP_MULTIPART_PART_BYTES,
      },
      { partNumber: 2, etag: '"etag-two"', size: 1024 },
    ],
    completeMultipart: async () => {
      completeCalls += 1;
      storedObject = { bytes: expectedBytes, contentType: "video/mp4" };
      return storedObject;
    },
    markReady: async () => {
      markReadyCalls += 1;
      if (markReadyCalls === 1) throw new Error("database_temporarily_unavailable");
      return {
        id: upload.id,
        state: "ready" as const,
        expectedBytes,
        receivedBytes: expectedBytes,
      };
    },
    getUpload: async () => null,
    releaseClaim: async () => null,
    deleteObject: async () => undefined,
    failUpload: async () => null,
  };

  await assert.rejects(
    () =>
      completeClaimedClipUpload({
        upload,
        userId: "owner-a",
        claimId: "claim-one",
        claimStatus: "claimed",
        submittedParts: parts,
        dependencies,
      }),
    /database_temporarily_unavailable/,
  );
  const retried = await completeClaimedClipUpload({
    upload,
    userId: "owner-a",
    claimId: "claim-two",
    claimStatus: "reconcile",
    submittedParts: parts,
    dependencies,
  });

  assert.equal(retried.kind, "ready");
  assert.equal(completeCalls, 1);
  assert.equal(markReadyCalls, 2);
});

function uploadRecord(
  overrides: Partial<ClipUploadRecord> = {},
): ClipUploadRecord {
  return {
    id: "upload-one",
    userId: "owner-a",
    state: "uploading",
    objectKey: "clip-input/owner-a/upload-one/source.mp4",
    multipartUploadId: "multipart-one",
    originalName: "source.mp4",
    contentType: "video/mp4",
    expectedBytes: 1024,
    receivedBytes: 0,
    fingerprint: "source.mp4:1024:1",
    sourceUrl: null,
    completedParts: [{ partNumber: 1, etag: '"etag-one"' }],
    progress: 0,
    phase: "uploading",
    message: "",
    error: null,
    createdAt: "2026-07-30T00:00:00.000Z",
    updatedAt: "2026-07-30T00:00:00.000Z",
    expiresAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

test("store expires a stale completing takeover before a new completion claim", async () => {
  const { claimClipUploadCompletionInTransaction } = await import(
    "@/lib/clip-large-upload-store"
  );
  const parts: ClipUploadPart[] = [{ partNumber: 1, etag: '"etag-one"' }];
  let row: Record<string, unknown> = {
    id: "upload-one",
    user_id: "owner-a",
    state: "completing",
    object_key: "clip-input/owner-a/upload-one/source.mp4",
    multipart_upload_id: "multipart-one",
    original_name: "source.mp4",
    content_type: "video/mp4",
    expected_bytes: 1024,
    received_bytes: 0,
    fingerprint: "source.mp4:1024:1",
    source_url: null,
    completed_parts: parts,
    progress: 0,
    phase: "completing",
    message: "",
    error: null,
    created_at: new Date("2026-07-30T00:00:00.000Z"),
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
    expires_at: new Date("2026-07-30T01:00:00.000Z"),
  };

  const client = {
    async query(sql: string) {
      if (sql.includes("SET state = 'expired'")) {
        if (sql.includes("'completing'")) {
          row = {
            ...row,
            state: "expired",
            phase: "expired",
            message: "上传会话已过期",
            error: "upload_session_expired",
          };
        }
        return { rows: [] };
      }
      if (sql.includes("SET state = 'completing'")) {
        const staleTakeoverAllowsExpired =
          row.state === "completing" &&
          !sql.match(/state = 'completing'[\s\S]*expires_at > now\(\)/);
        return { rows: staleTakeoverAllowsExpired ? [row] : [] };
      }
      if (sql.includes("FROM clip_uploads")) return { rows: [row] };
      return { rows: [] };
    },
  };

  const result = await claimClipUploadCompletionInTransaction(
    client,
    "upload-one",
    "owner-a",
    "claim-two",
    parts,
  );

  assert.equal(result.status, "expired");
  assert.equal(result.upload?.state, "expired");
});

test("complete route hides foreign uploads and returns neutral service errors", async () => {
  const {
    ClipPrivateStorageConfigurationError,
  } = await import("@/lib/clip-private-storage");
  const { createCompleteClipUploadHandler } = await import(
    "@/app/api/clip/uploads/complete/route"
  );
  const request = () =>
    new Request("http://localhost/api/clip/uploads/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        uploadId: "upload-one",
        parts: [{ partNumber: 1, etag: '"etag-one"' }],
      }),
    });
  const base = {
    resolveUser: async () => ({ userId: "owner-b" }),
    hasDatabase: () => true,
    assertStorage: () => undefined,
    ensureSchema: async () => undefined,
    getUpload: async () => null,
    claimCompletion: async () => ({ status: "missing" as const, upload: null }),
    createClaimId: () => "claim-one",
    completionDependencies: {
      headObject: async () => null,
      listParts: async () => [],
      completeMultipart: async () => ({
        bytes: 1024,
        contentType: "video/mp4",
      }),
      markReady: async () => null,
      getUpload: async () => null,
      releaseClaim: async () => null,
      deleteObject: async () => undefined,
      failUpload: async () => null,
    },
  };

  const foreign = await createCompleteClipUploadHandler(base)(request());
  assert.equal(foreign.status, 404);

  const noDatabase = await createCompleteClipUploadHandler({
    ...base,
    hasDatabase: () => false,
  })(request());
  assert.equal(noDatabase.status, 503);

  const noStorage = await createCompleteClipUploadHandler({
    ...base,
    assertStorage: () => {
      throw new ClipPrivateStorageConfigurationError();
    },
  })(request());
  assert.equal(noStorage.status, 503);
});

test("duplicate completion is idempotent and never completes multipart twice", async () => {
  const { createCompleteClipUploadHandler } = await import(
    "@/app/api/clip/uploads/complete/route"
  );
  let completeCalls = 0;
  const ready = uploadRecord({
    state: "ready",
    multipartUploadId: null,
    receivedBytes: 1024,
    progress: 100,
  });
  const handler = createCompleteClipUploadHandler({
    resolveUser: async () => ({ userId: "owner-a" }),
    hasDatabase: () => true,
    assertStorage: () => undefined,
    ensureSchema: async () => undefined,
    getUpload: async () => ready,
    claimCompletion: async () => ({ status: "ready" as const, upload: ready }),
    createClaimId: () => "claim-one",
    completionDependencies: {
      headObject: async () => null,
      listParts: async () => [],
      completeMultipart: async () => {
        completeCalls += 1;
        return { bytes: 1024, contentType: "video/mp4" };
      },
      markReady: async () => ready,
      getUpload: async () => ready,
      releaseClaim: async () => null,
      deleteObject: async () => undefined,
      failUpload: async () => null,
    },
  });
  const makeRequest = () =>
    new Request("http://localhost/api/clip/uploads/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        uploadId: "upload-one",
        parts: [{ partNumber: 1, etag: '"etag-one"' }],
      }),
    });

  assert.equal((await handler(makeRequest())).status, 200);
  assert.equal((await handler(makeRequest())).status, 200);
  assert.equal(completeCalls, 0);
});

test("expired completing route reconciles a final object but never completes a missing one", async () => {
  const { createCompleteClipUploadHandler } = await import(
    "@/app/api/clip/uploads/complete/route"
  );
  const expired = uploadRecord({
    state: "expired",
    expiresAt: "2026-07-30T00:00:00.000Z",
  });
  const makeRequest = () =>
    new Request("http://localhost/api/clip/uploads/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        uploadId: "upload-one",
        parts: [{ partNumber: 1, etag: '"etag-one"' }],
      }),
    });
  let finalObject: { bytes: number; contentType: string } | null = null;
  let completeCalls = 0;
  let ready = false;
  const handler = createCompleteClipUploadHandler({
    resolveUser: async () => ({ userId: "owner-a" }),
    hasDatabase: () => true,
    assertStorage: () => undefined,
    ensureSchema: async () => undefined,
    getUpload: async () => expired,
    claimCompletion: async () => ({ status: "expired" as const, upload: expired }),
    createClaimId: () => "claim-two",
    completionDependencies: {
      headObject: async () => finalObject,
      listParts: async () => [],
      completeMultipart: async () => {
        completeCalls += 1;
        return { bytes: 1024, contentType: "video/mp4" };
      },
      markReady: async () => {
        ready = true;
        return uploadRecord({
          state: "ready",
          multipartUploadId: null,
          receivedBytes: 1024,
          progress: 100,
        });
      },
      getUpload: async () => null,
      releaseClaim: async () => null,
      deleteObject: async () => undefined,
      failUpload: async () => null,
    },
  });

  const missing = await handler(makeRequest());
  assert.equal(missing.status, 409);
  assert.equal(completeCalls, 0);
  assert.equal(ready, false);

  finalObject = { bytes: 1024, contentType: "video/mp4" };
  const reconciled = await handler(makeRequest());
  assert.equal(reconciled.status, 200);
  assert.equal(completeCalls, 0);
  assert.equal(ready, true);
});

test("abort route cannot cancel a completion claim and remains owner scoped", async () => {
  const { createAbortClipUploadHandler } = await import(
    "@/app/api/clip/uploads/abort/route"
  );
  let abortCalls = 0;
  const completing = uploadRecord({ state: "completing" });
  const makeRequest = () =>
    new Request("http://localhost/api/clip/uploads/abort", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uploadId: "upload-one" }),
    });
  const base = {
    resolveUser: async () => ({ userId: "owner-a" }),
    hasDatabase: () => true,
    assertStorage: () => undefined,
    ensureSchema: async () => undefined,
    claimCancellation: async () => ({
      status: "conflict" as const,
      upload: completing,
    }),
    abortMultipart: async () => {
      abortCalls += 1;
    },
    clearMultipart: async () => null,
    isMultipartMissing: () => false,
  };

  assert.equal(
    (await createAbortClipUploadHandler(base)(makeRequest())).status,
    409,
  );
  assert.equal(abortCalls, 0);

  const foreign = await createAbortClipUploadHandler({
    ...base,
    resolveUser: async () => ({ userId: "owner-b" }),
    claimCancellation: async () => ({
      status: "missing" as const,
      upload: null,
    }),
  })(makeRequest());
  assert.equal(foreign.status, 404);
  assert.equal(abortCalls, 0);
});
