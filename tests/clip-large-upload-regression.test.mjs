import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("large clip initialization is authenticated and metadata-only", async () => {
  const route = await read("src/app/api/clip/uploads/init/route.ts");
  assert.match(route, /resolveActiveUserSession/);
  assert.doesNotMatch(route, /formData\(/);
  assert.doesNotMatch(route, /fal\.storage/);
});

test("private storage uses S3 multipart presigned URLs", async () => {
  const storage = await read("src/lib/clip-private-storage.ts");
  assert.match(storage, /CreateMultipartUploadCommand/);
  assert.match(storage, /UploadPartCommand/);
  assert.match(storage, /CompleteMultipartUploadCommand/);
  assert.match(storage, /HeadObjectCommand/);
  assert.match(storage, /getSignedUrl/);
});

test("all upload lifecycle routes authenticate before user-scoped access", async () => {
  const routes = await Promise.all(
    [
      "src/app/api/clip/uploads/init/route.ts",
      "src/app/api/clip/uploads/part-url/route.ts",
      "src/app/api/clip/uploads/complete/route.ts",
      "src/app/api/clip/uploads/abort/route.ts",
      "src/app/api/clip/uploads/[id]/route.ts",
    ].map(read),
  );
  for (const route of routes) {
    assert.match(route, /resolveActiveUserSession/);
    assert.match(route, /assertPrivateClipStorageConfigured/);
  }
});

test("generic upload and Fal video limits remain unchanged", async () => {
  assert.match(
    await read("src/app/api/upload/route.ts"),
    /MAX_UPLOAD_TOTAL_BYTES = 200 \* 1024 \* 1024/,
  );
  assert.match(
    await read("src/lib/fal-media.ts"),
    /MAX_VIDEO_BYTES = 100 \* 1024 \* 1024/,
  );
});
