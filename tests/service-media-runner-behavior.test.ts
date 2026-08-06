import assert from "node:assert/strict";
import test from "node:test";
import { rehostAssetUrlsStrict } from "../src/lib/object-storage";
import {
  createServiceMediaRecovery,
  createServiceMediaRunner,
  type ServiceMediaRunnerDependencies,
} from "../src/lib/service-media/runner";
import type { ServiceMediaJob } from "../src/lib/service-media/store";

const providerUrl = "https://provider-cdn.example/private-output.png";

function runningJob(overrides: Partial<ServiceMediaJob> = {}): ServiceMediaJob {
  return {
    id: "smj_0123456789abcdef0123456789abcdef",
    serviceAccountId: "account:client-1",
    apiClientId: "00000000-0000-4000-8000-000000000001",
    workspaceId: "aivoya",
    operation: "poster",
    state: "running",
    request: {
      operation: "poster",
      request: {
        prompt: "A product poster",
        inputUrls: [],
        aspectRatio: "1:1",
        options: {},
      },
    },
    result: null,
    errorCode: null,
    errorMessage: null,
    creditUserId: "00000000-0000-4000-8000-000000000002",
    creditAmount: 20,
    creditRef: "service-media:smj_0123456789abcdef0123456789abcdef:charge",
    creditSource: "personal",
    creditOrganizationId: null,
    creditState: "charged",
    createdAt: "2026-08-06T00:00:00.000Z",
    updatedAt: "2026-08-06T00:00:00.000Z",
    startedAt: "2026-08-06T00:00:00.000Z",
    completedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

test("strict output hosting rejects provider URLs when object storage is disabled", async () => {
  const previous = process.env.OBJECT_STORAGE_ENABLED;
  delete process.env.OBJECT_STORAGE_ENABLED;
  try {
    await assert.rejects(
      rehostAssetUrlsStrict("asset-1", [providerUrl]),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.doesNotMatch(error.message, /provider-cdn/);
        return true;
      },
    );
  } finally {
    if (previous === undefined) delete process.env.OBJECT_STORAGE_ENABLED;
    else process.env.OBJECT_STORAGE_ENABLED = previous;
  }
});

test("strict output hosting hides provider URLs when downloading the result fails", async () => {
  const keys = [
    "OBJECT_STORAGE_ENABLED",
    "OBJECT_STORAGE_ENDPOINT",
    "OBJECT_STORAGE_ACCESS_KEY",
    "OBJECT_STORAGE_SECRET_KEY",
    "OBJECT_STORAGE_BUCKET",
    "OBJECT_STORAGE_PUBLIC_BASE_URL",
  ] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, {
    OBJECT_STORAGE_ENABLED: "true",
    OBJECT_STORAGE_ENDPOINT: "https://storage.example.com",
    OBJECT_STORAGE_ACCESS_KEY: "test-access",
    OBJECT_STORAGE_SECRET_KEY: "test-secret",
    OBJECT_STORAGE_BUCKET: "aivo-test",
    OBJECT_STORAGE_PUBLIC_BASE_URL: "https://assets.aivo.example",
  });
  globalThis.fetch = async () => new Response(null, { status: 503 });

  try {
    await assert.rejects(
      rehostAssetUrlsStrict("asset-2", [providerUrl]),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, "service_media_output_storage_failed");
        assert.doesNotMatch(error.message, /provider-cdn/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("rehost failure never persists provider URLs and refunds the charged job", async () => {
  const current = runningJob();
  const succeededResults: string[][] = [];
  const failures: Array<{ code: string; message: string }> = [];
  const refunds: string[] = [];
  const dependencies: ServiceMediaRunnerDependencies = {
    claimJob: async () => current,
    executeOperation: async () => ({
      outputUrls: [providerUrl],
      mimeType: "image/png",
      generationParameters: { operation: "poster" },
    }),
    rehostOutputs: async () => {
      throw new Error("service_media_output_storage_failed");
    },
    markSucceeded: async (_id, result) => {
      succeededResults.push(result.outputUrls);
      return runningJob({ state: "succeeded", result });
    },
    markFailed: async (_id, code, message) => {
      failures.push({ code, message });
      return runningJob({ state: "failed", errorCode: code, errorMessage: message });
    },
    refund: async (id) => {
      refunds.push(id);
    },
  };

  await createServiceMediaRunner(dependencies).run(current.id);

  assert.deepEqual(succeededResults, []);
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.code, "PROVIDER_REQUEST_FAILED");
  assert.doesNotMatch(JSON.stringify(failures), /provider-cdn/);
  assert.deepEqual(refunds, [current.id]);
});

test("stale running recovery fails and refunds without invoking a provider", async () => {
  const current = runningJob();
  let state: ServiceMediaJob = current;
  const refunds: string[] = [];

  const recovery = createServiceMediaRecovery({
    failStaleJobs: async () => {
      state = runningJob({
        state: "failed",
        errorCode: "PROVIDER_REQUEST_FAILED",
        errorMessage: "Media task execution was interrupted",
        completedAt: "2026-08-06T01:00:00.000Z",
      });
      return [state.id];
    },
    refund: async (id) => {
      refunds.push(id);
      state = { ...state, creditState: "refunded" };
    },
  });

  await recovery.reconcile();

  assert.equal(state.state, "failed");
  assert.equal(state.creditState, "refunded");
  assert.deepEqual(refunds, [current.id]);
});

test("a duplicate schedule without a fresh execution claim never calls the provider again", async () => {
  const current = runningJob();
  let claims = 0;
  let providerCalls = 0;
  const runner = createServiceMediaRunner({
    claimJob: async () => (claims++ === 0 ? current : null),
    executeOperation: async () => {
      providerCalls += 1;
      return {
        outputUrls: [providerUrl],
        mimeType: "image/png",
        generationParameters: {},
      };
    },
    rehostOutputs: async () => ({ urls: ["https://assets.aivo.example/output.png"] }),
    markSucceeded: async (_id, result) => runningJob({ state: "succeeded", result }),
    markFailed: async () => runningJob({ state: "failed" }),
    refund: async () => undefined,
  });

  await runner.run(current.id);
  await runner.run(current.id);

  assert.equal(providerCalls, 1);
});

test("a persisted success is not refunded when its acknowledgement throws", async () => {
  const current = runningJob();
  let refunds = 0;
  const runner = createServiceMediaRunner({
    claimJob: async () => current,
    executeOperation: async () => ({
      outputUrls: [providerUrl],
      mimeType: "image/png",
      generationParameters: {},
    }),
    rehostOutputs: async () => ({ urls: ["https://assets.aivo.example/output.png"] }),
    markSucceeded: async () => {
      throw new Error("database acknowledgement lost after commit");
    },
    markFailed: async () => runningJob({ state: "succeeded" }),
    refund: async () => {
      refunds += 1;
    },
  });

  await runner.run(current.id);

  assert.equal(refunds, 0);
});
