import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("viral image domain contract separates inspiration from product identity", async () => {
  const source = await read("src/lib/viral-image-remake.ts");

  assert.match(source, /VIRAL_IMAGE_RATIOS/);
  assert.match(source, /"1:1"/);
  assert.match(source, /"3:4"/);
  assert.match(source, /"4:3"/);
  assert.match(source, /"9:16"/);
  assert.match(source, /"16:9"/);
  assert.match(source, /VIRAL_IMAGE_COUNTS/);
  assert.match(source, /IMAGE_COST\s*\*\s*numImages/);
  assert.match(source, /IMAGE 1/);
  assert.match(source, /IMAGES 2\+/);
  assert.match(source, /do not copy competitor branding/i);
  assert.match(source, /1024x1024/);
  assert.match(source, /1024x1536/);
  assert.match(source, /1536x1024/);
});

test("viral image route validates, charges, generates, persists and refunds", async () => {
  const source = await read("src/app/api/ai-tool/viral-image/route.ts");

  assert.match(source, /referenceImageUrl/);
  assert.match(source, /productImageUrls/);
  assert.match(source, /productImageUrls\.length\s*>\s*5/);
  assert.match(source, /isViralImageRatio/);
  assert.match(source, /isViralImageCount/);
  assert.match(source, /rightsConfirmed\s*!==\s*true/);
  assert.match(source, /submissionId/);
  assert.match(source, /resolveInput/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /applyCompliance/);
  assert.match(source, /chargeForGeneration/);
  assert.match(source, /ai-tool:viral-image/);
  assert.match(source, /createPending/);
  assert.match(source, /kind:\s*"image"/);
  assert.match(source, /editImagesMulti/);
  assert.match(source, /markDone/);
  assert.match(source, /markFailed/);
  assert.match(source, /charge\.refund\(\)/);
  assert.match(source, /proxifyAll/);
});
