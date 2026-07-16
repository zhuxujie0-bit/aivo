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

test("viral image idempotency refs fit the legacy credit ledger limit", async () => {
  const source = await read("src/app/api/ai-tool/viral-image/route.ts");

  assert.match(source, /createHash/);
  assert.match(source, /function buildViralImageChargeRef/);
  assert.match(source, /\.digest\("hex"\)\.slice\(0,\s*48\)/);
  assert.match(source, /return `viral-image:\$\{digest\}`/);
  assert.doesNotMatch(
    source,
    /`viral-image:\$\{userId\}:\$\{body\.submissionId\}`/,
  );

  const chargeRefLength = "viral-image:".length + 48;
  assert.ok(`refund:${"x".repeat(chargeRefLength)}`.length <= 80);
});

test("viral image workspace exposes upload, controls, billing and saved results", async () => {
  const page = await read("src/app/agent/aiTool/viral-image/page.tsx");
  const workspace = await read("src/components/viral-image/ViralImageWorkspace.tsx");

  assert.match(page, /ViralImageWorkspace/);
  assert.doesNotMatch(page, /即将上线/);
  assert.match(workspace, /上传爆款参考图/);
  assert.match(workspace, /上传自己的商品图/);
  assert.match(workspace, /multiple/);
  assert.match(workspace, /最多 5 张/);
  assert.match(workspace, /VIRAL_IMAGE_RATIOS/);
  assert.match(workspace, /VIRAL_IMAGE_COUNTS/);
  assert.match(workspace, /viralImageCost/);
  assert.match(workspace, /\/api\/upload/);
  assert.match(workspace, /\/api\/ai-tool\/viral-image/);
  assert.match(workspace, /crypto\.randomUUID\(\)/);
  assert.match(workspace, /我已获得素材使用授权/);
  assert.match(workspace, /\/agent\/asset/);
  assert.match(workspace, /URL\.revokeObjectURL/);
});

test("viral image remake is discoverable without regressing viral video", async () => {
  const toolbox = await read("src/app/agent/aiTool/page.tsx");
  const createPage = await read("src/app/agent/create/page.tsx");

  assert.match(toolbox, /爆款图片复刻/);
  assert.match(toolbox, /href:\s*"\/agent\/aiTool\/viral-image"/);
  assert.match(toolbox, /tool-card-viral-image/);
  assert.match(toolbox, /爆款视频复刻/);
  assert.match(toolbox, /href:\s*"\/agent\/aiTool\/viral-video"/);
  assert.match(createPage, /"hit-image":\s*"\/agent\/aiTool\/viral-image"/);
});

test("viral image and video outputs have dedicated filters in my assets", async () => {
  const route = await read("src/app/api/ai-tool/viral-image/route.ts");
  const assetPage = await read("src/app/agent/asset/page.tsx");

  assert.match(route, /surface:\s*"agent-aiTool-viral-image"/);
  assert.match(assetPage, /\|\s*"viralImage"/);
  assert.match(assetPage, /\|\s*"viralVideo"/);
  assert.match(assetPage, /case "agent-aiTool-viral-image": return "viralImage"/);
  assert.match(assetPage, /case "agent-aiTool-viral-video": return "viralVideo"/);
  assert.match(assetPage, /raw === "viral-image"/);
  assert.match(assetPage, /爆款图片复刻/);
  assert.match(assetPage, /爆款视频复刻/);
});
