import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

function toDataModule(source, key) {
  return `data:text/javascript;base64,${Buffer.from(source).toString("base64")}#${key}`;
}

async function loadObjectStorageModule() {
  const source = await readFile(new URL("../src/lib/object-storage.ts", import.meta.url), "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: "src/lib/object-storage.ts",
  });
  const s3ClientStub = toDataModule(`
    export class S3Client {
      constructor(config) {
        globalThis.__objectStorageS3Configs.push(config);
        this.config = config;
      }
    }
  `, `s3-client-${Date.now()}-${Math.random()}`);
  const uploadStub = toDataModule(`
    export class Upload {
      constructor(args) {
        this.args = args;
        globalThis.__objectStorageUploadCalls.push(args);
      }
      async done() {
        const body = this.args.params.Body;
        if (body && typeof body[Symbol.asyncIterator] === "function") {
          for await (const _chunk of body) {}
        }
      }
    }
  `, `s3-upload-${Date.now()}-${Math.random()}`);
  const outputText = transpiled.outputText
    .replaceAll('"@aws-sdk/client-s3"', JSON.stringify(s3ClientStub))
    .replaceAll("'@aws-sdk/client-s3'", JSON.stringify(s3ClientStub))
    .replaceAll('"@aws-sdk/lib-storage"', JSON.stringify(uploadStub))
    .replaceAll("'@aws-sdk/lib-storage'", JSON.stringify(uploadStub));

  return import(toDataModule(outputText, `object-storage-${Date.now()}-${Math.random()}`));
}

async function loadMediaProxyModule() {
  const source = await readFile(new URL("../src/lib/media-proxy.ts", import.meta.url), "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: "src/lib/media-proxy.ts",
  });
  const sealStub = toDataModule(`
    export function seal() { return "sealed-token"; }
    export function open() { return null; }
    export function isSealConfigured() { return true; }
  `, `seal-${Date.now()}-${Math.random()}`);
  const outputText = transpiled.outputText
    .replaceAll('"@/lib/seal"', JSON.stringify(sealStub))
    .replaceAll("'@/lib/seal'", JSON.stringify(sealStub));
  return import(toDataModule(outputText, `media-proxy-${Date.now()}-${Math.random()}`));
}

async function loadUrlAllowlistModule() {
  const source = await readFile(new URL("../src/lib/url-allowlist.ts", import.meta.url), "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: "src/lib/url-allowlist.ts",
  });
  return import(toDataModule(transpiled.outputText, `url-allowlist-${Date.now()}-${Math.random()}`));
}

const ENV_KEYS = [
  "OBJECT_STORAGE_ENABLED",
  "OBJECT_STORAGE_ENDPOINT",
  "OBJECT_STORAGE_REGION",
  "OBJECT_STORAGE_ACCESS_KEY",
  "OBJECT_STORAGE_SECRET_KEY",
  "OBJECT_STORAGE_BUCKET",
  "OBJECT_STORAGE_PUBLIC_BASE_URL",
  "OBJECT_STORAGE_FORCE_PATH_STYLE",
  "OBJECT_STORAGE_ACL",
  "ALIYUN_OSS_ACCESS_KEY_ID",
  "ALIYUN_OSS_ACCESS_KEY_SECRET",
  "ALIYUN_OSS_BUCKET",
  "ALIYUN_OSS_REGION",
  "ALIYUN_OSS_ENDPOINT",
  "ALIYUN_OSS_PUBLIC_BASE_URL",
];

function withCleanStorageEnv() {
  const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  return () => {
    for (const key of ENV_KEYS) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("Aliyun OSS env aliases rehost generated videos to the bucket domain", async () => {
  const restoreEnv = withCleanStorageEnv();
  const originalFetch = globalThis.fetch;
  globalThis.__objectStorageS3Configs = [];
  globalThis.__objectStorageUploadCalls = [];
  try {
    process.env.ALIYUN_OSS_BUCKET = "engintel-assets";
    process.env.ALIYUN_OSS_REGION = "oss-cn-beijing";
    process.env.ALIYUN_OSS_ACCESS_KEY_ID = "test-access-key";
    process.env.ALIYUN_OSS_ACCESS_KEY_SECRET = "test-secret";

    globalThis.fetch = async (url) => {
      assert.equal(String(url), "https://files.heygen.ai/result.mp4");
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        headers: { "content-type": "video/mp4" },
      });
    };

    const { rehostAssetUrls } = await loadObjectStorageModule();
    const result = await rehostAssetUrls("asset-123", ["https://files.heygen.ai/result.mp4"]);

    assert.deepEqual(result, {
      urls: ["https://engintel-assets.oss-cn-beijing.aliyuncs.com/generated/asset-123/0.mp4"],
      thumbnailUrl: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/generated/asset-123/0.mp4",
    });
    assert.equal(globalThis.__objectStorageUploadCalls.length, 1);
    assert.equal(globalThis.__objectStorageUploadCalls[0].params.Bucket, "engintel-assets");
    assert.equal(globalThis.__objectStorageUploadCalls[0].params.Key, "generated/asset-123/0.mp4");
    assert.equal(globalThis.__objectStorageUploadCalls[0].params.ContentType, "video/mp4");
    assert.equal(globalThis.__objectStorageS3Configs[0].endpoint, "https://oss-cn-beijing.aliyuncs.com");
    assert.equal(globalThis.__objectStorageS3Configs[0].region, "oss-cn-beijing");
    assert.equal(globalThis.__objectStorageS3Configs[0].forcePathStyle, false);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__objectStorageS3Configs;
    delete globalThis.__objectStorageUploadCalls;
    restoreEnv();
  }
});

test("Aliyun OSS bucket URLs are served directly instead of proxied back through the app", async () => {
  const restoreEnv = withCleanStorageEnv();
  try {
    process.env.ALIYUN_OSS_BUCKET = "engintel-assets";
    process.env.ALIYUN_OSS_REGION = "oss-cn-beijing";
    const url = "https://engintel-assets.oss-cn-beijing.aliyuncs.com/generated/asset-123/0.mp4";

    const { proxify } = await loadMediaProxyModule();
    const { isAllowedConfiguredMediaUrl } = await loadUrlAllowlistModule();

    assert.equal(proxify(url), url);
    assert.equal(isAllowedConfiguredMediaUrl(url), true);
    assert.equal(isAllowedConfiguredMediaUrl("https://other-bucket.oss-cn-beijing.aliyuncs.com/generated/asset-123/0.mp4"), false);
  } finally {
    restoreEnv();
  }
});

test("production deploy threads Aliyun OSS secrets into the runtime env file", async () => {
  const workflow = await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  const deploy = await readFile(new URL("../scripts/deploy.sh", import.meta.url), "utf8");

  assert.match(workflow, /ALIYUN_OSS_BUCKET:\s*\$\{\{\s*secrets\.ALIYUN_OSS_BUCKET\s*\}\}/);
  assert.match(workflow, /ALIYUN_OSS_REGION:\s*\$\{\{\s*secrets\.ALIYUN_OSS_REGION\s*\}\}/);
  assert.match(workflow, /ALIYUN_OSS_ACCESS_KEY_ID:\s*\$\{\{\s*secrets\.ALIYUN_OSS_ACCESS_KEY_ID\s*\}\}/);
  assert.match(workflow, /ALIYUN_OSS_ACCESS_KEY_SECRET:\s*\$\{\{\s*secrets\.ALIYUN_OSS_ACCESS_KEY_SECRET\s*\}\}/);
  assert.match(workflow, /printf -v remote_cmd[\s\S]*ALIYUN_OSS_ACCESS_KEY_SECRET=%q/);
  assert.match(deploy, /configure_public_oss_output_storage/);
  assert.match(deploy, /ALIYUN_OSS_PUBLIC_BASE_URL/);
  assert.doesNotMatch(deploy, /echo .*ALIYUN_OSS_ACCESS_KEY_SECRET/);
});
