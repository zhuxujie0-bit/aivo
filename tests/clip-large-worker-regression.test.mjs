import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("large clip worker consumes ready private uploads through the local pipeline", async () => {
  const worker = await read("src/lib/clip-large-worker.ts");

  assert.match(worker, /claimNextClipLargeJob/);
  assert.match(worker, /getClipUploadForUser/);
  assert.match(worker, /upload\.state !== "ready"/);
  assert.match(worker, /downloadPrivateClipObjectToTemp/);
  assert.match(worker, /generateLocalClipPack/);
  assert.match(worker, /generateLocalRemixClipPack/);
  assert.match(worker, /localSourcePath:/);
  assert.match(worker, /localSourcePaths:/);
  assert.match(worker, /uploadGeneratedClipFile/);
  assert.doesNotMatch(worker, /uploadFileToFal/);
  assert.doesNotMatch(worker, /\bfetch\(/);
  assert.doesNotMatch(worker, /HeyGen|HEYGEN/);
});

test("private clip input is streamed to a temp file without a public input URL", async () => {
  const storage = await read("src/lib/clip-private-storage.ts");
  const helper = storage.slice(storage.indexOf("export async function downloadPrivateClipObjectToTemp"));

  assert.match(helper, /GetObjectCommand/);
  assert.match(helper, /downloadPrivateClipObjectToTemp/);
  assert.match(helper, /pipeline\(/);
  assert.match(helper, /expectedBytes/);
  assert.doesNotMatch(helper, /getSignedUrl/);
});

test("large clip worker persists leases and starts only from instrumentation", async () => {
  const [worker, store, instrumentation] = await Promise.all([
    read("src/lib/clip-large-worker.ts"),
    read("src/lib/clip-large-upload-store.ts"),
    read("src/instrumentation.node.ts"),
  ]);

  assert.match(store, /FOR UPDATE SKIP LOCKED/);
  assert.match(store, /lease_expires_at/);
  assert.match(store, /claimNextClipLargeJob/);
  assert.match(store, /updateClipLargeJobProgress/);
  assert.match(store, /markClipLargeJobCompleted/);
  assert.match(store, /markClipLargeJobFailed/);
  assert.match(worker, /CLIP_LARGE_UPLOAD_ENABLED/);
  assert.match(worker, /isObjectStorageEnabled/);
  assert.match(instrumentation, /ensureClipLargeUploadSchema/);
  assert.match(instrumentation, /startClipLargeWorker/);
});

test("owned clip outputs stream directly into configured public object storage", async () => {
  const storage = await read("src/lib/object-storage.ts");
  const start = storage.indexOf("export async function uploadGeneratedClipFile");
  assert.ok(start >= 0, "owned output helper must exist");
  const helper = storage.slice(start, storage.indexOf("let _client", start));

  assert.match(helper, /createReadStream/);
  assert.match(helper, /new Upload/);
  assert.match(helper, /generated\/\$\{safeAssetId\}\/clip\//);
  assert.doesNotMatch(helper, /uploadFileToFal/);
  assert.doesNotMatch(helper, /\bfetch\(/);
});

test("public URL importer remains deferred", async () => {
  await assert.rejects(
    access(new URL("../src/app/api/clip/import-url/route.ts", import.meta.url)),
  );
  await assert.rejects(
    access(new URL("../src/lib/remote-clip-import.ts", import.meta.url)),
  );
});
