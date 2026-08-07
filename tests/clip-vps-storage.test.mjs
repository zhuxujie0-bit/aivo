import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("VPS clip storage uses a private filesystem driver with atomic parts and expiry cleanup", async () => {
  const storage = await read("src/lib/clip-vps-storage.ts");

  assert.match(storage, /CLIP_VPS_UPLOAD_DIR/);
  assert.match(storage, /incomplete/);
  assert.match(storage, /ready/);
  assert.match(storage, /createWriteStream/);
  assert.match(storage, /createHash\("sha256"\)/);
  assert.match(storage, /rename\(/);
  assert.match(storage, /cleanupExpiredVpsClipInputs/);
  assert.match(storage, /24 \* 60 \* 60 \* 1000/);
  assert.match(storage, /7 \* 24 \* 60 \* 60 \* 1000/);
  assert.doesNotMatch(storage, /https?:\/\//);
});

test("clip upload routes send VPS parts to a same-origin owner-authenticated endpoint", async () => {
  const [partUrl, part] = await Promise.all([
    read("src/app/api/clip/uploads/part-url/route.ts"),
    read("src/app/api/clip/uploads/part/route.ts"),
  ]);

  assert.match(partUrl, /isVpsClipStorageDriver/);
  assert.match(partUrl, /\/api\/clip\/uploads\/part/);
  assert.match(part, /export async function PUT/);
  assert.match(part, /resolveActiveUserSession/);
  assert.match(part, /getClipUploadForUser/);
  assert.match(part, /writePrivateMultipartPart/);
  assert.match(part, /ETag/);
});

test("large clip worker includes the private VPS source while preserving generated output storage", async () => {
  const [storage, worker] = await Promise.all([
    read("src/lib/clip-private-storage.ts"),
    read("src/lib/clip-large-worker.ts"),
  ]);

  assert.match(storage, /CLIP_UPLOAD_STORAGE_DRIVER/);
  assert.match(storage, /downloadVpsClipObjectToTemp/);
  assert.match(worker, /sourceBytes \* 3/);
  assert.match(worker, /cleanupExpiredVpsClipInputs/);
  assert.match(worker, /uploadGeneratedClipFile/);
});
