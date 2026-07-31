import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("clip local sources use the resumable private multipart client", async () => {
  const [page, client] = await Promise.all([
    read("src/app/agent/clip/page.tsx"),
    read("src/lib/clip-large-upload-client.ts"),
  ]);

  assert.match(page, /uploadClipFileMultipart/);
  assert.match(page, /abortClipFileMultipart/);
  assert.match(page, /clipUploadId/);
  assert.match(page, /clipUploadIds/);
  assert.doesNotMatch(page, /xhr\.open\("POST", "\/api\/upload"\)/);
  assert.doesNotMatch(page, /100MB/);

  assert.match(client, /aivo-clip-uploads/);
  assert.match(client, /createObjectStore\("uploads", \{ keyPath: "fingerprint" \}\)/);
  assert.match(client, /64 \* 1024 \* 1024/);
  assert.match(client, /MAX_UPLOAD_WORKERS = 3/);
  assert.match(client, /MAX_PART_RETRIES = 3/);
  assert.match(client, /\/api\/clip\/uploads\/init/);
  assert.match(client, /\/api\/clip\/uploads\/part-url/);
  assert.match(client, /\/api\/clip\/uploads\/complete/);
  assert.match(client, /\/api\/clip\/uploads\/abort/);
  assert.match(client, /xhr\.open\("PUT", signedUrl\)/);
  assert.doesNotMatch(client, /\/api\/upload/);
  assert.doesNotMatch(client, /import-url|extract-video|videoUrl/);
});

test("clip local upload UI advertises 10GB and real transfer details", async () => {
  const page = await read("src/app/agent/clip/page.tsx");

  assert.match(page, /MP4\/MOV\/WebM，最大 10GB/);
  assert.match(page, /至少 2 个，合计最大 10GB/);
  assert.match(page, /uploadedBytes/);
  assert.match(page, /bytesPerSecond/);
  assert.match(page, /partNumber/);
  assert.match(page, /继续上传/);
  assert.match(page, /取消上传/);
  assert.doesNotMatch(page, /setProgress\(100\)[\s\S]{0,120}排队中/);
});

test("legacy direct-link submission remains separate from private local uploads", async () => {
  const page = await read("src/app/agent/clip/page.tsx");

  assert.match(page, /method === "link"/);
  assert.match(page, /videoUrl:\s*sourceUrl/);
  assert.match(page, /const linkSources = multiSources\.filter\(\(source\) => source\.kind === "link"\)/);
  assert.match(page, /videoUrls:\s*linkSources\.map\(\(source\) => source\.url\)\.filter\(Boolean\)/);
  assert.match(page, /请输入以 https:\/\/ 开头的公开视频直链/);
  assert.doesNotMatch(page, /importPublicClipVideo|queuePublicClipImport/);
});
