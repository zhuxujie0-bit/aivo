import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("spokesperson background contract supports original, color, image and video", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /mode:\s*"original"/);
  assert.match(source, /mode:\s*"color"/);
  assert.match(source, /mode:\s*"image"/);
  assert.match(source, /mode:\s*"video"/);
  assert.match(source, /parseSpokespersonBackground/);
});

test("background pipeline submits transparent Bria video and produces MP4 composition", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /bria\/video\/background-removal\/v3/);
  assert.match(source, /output_container_and_codec:\s*"webm_vp9"/);
  assert.match(source, /background_color:\s*"Transparent"/);
  assert.match(source, /-stream_loop/);
  assert.match(source, /-map",\s*"0:a\?"/);
  assert.match(source, /libx264/);
});

test("background compositor decodes Bria VP9 alpha with libvpx-vp9", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /BRIA_ALPHA_DECODER_ARGS\s*=\s*\["-c:v",\s*"libvpx-vp9"\]/);
  assert.equal(source.match(/\.\.\.BRIA_ALPHA_DECODER_ARGS,\s*"-i",\s*args\.foreground/g)?.length, 4);
});

test("HeyGen lipsync persists background metadata and delays completion until it is composed", async () => {
  const submit = await read("src/app/api/generate-video/route.ts");
  const capture = await read("src/lib/generation-capture.ts");

  assert.match(submit, /parseSpokespersonBackground\(resolveBackgroundInput\(body\.background\)\)/);
  assert.match(submit, /spokespersonBackground/);
  assert.match(capture, /advanceBackgroundProcessing/);
  assert.match(capture, /updatePendingMeta/);
});

test("spokesperson wizard exposes all background choices and sends the selected setting", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(source, /保留原背景/);
  assert.match(source, /纯色背景/);
  assert.match(source, /图片背景/);
  assert.match(source, /视频背景/);
  assert.match(source, /background:\s*backgroundChoice/);
});

test("database-free fallback carries the signed background config into polling", async () => {
  const token = await read("src/lib/video-token.ts");
  const status = await read("src/app/api/video-status/route.ts");
  const localStore = await read("src/lib/local-spokesperson-background.ts");

  assert.match(token, /spokespersonBackground/);
  assert.match(status, /getLocalBackgroundJob/);
  assert.match(status, /advanceBackgroundProcessing/);
  assert.match(localStore, /rememberLocalBackgroundJob/);
});

test("database-free fallback keeps background config even without MEDIA_PROXY_SECRET", async () => {
  const token = await read("src/lib/video-token.ts");

  assert.match(token, /UNSEALED_VIDEO_TOKEN_PREFIX/);
  assert.match(token, /Buffer\.from\(payload, "utf8"\)\.toString\("base64url"\)/);
  assert.match(token, /rawModel\.startsWith\(UNSEALED_VIDEO_TOKEN_PREFIX\)/);
});

test("smart composition merges motion bounds and chooses the quietest backdrop region", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const bounds = mod.mergeAlphaBounds([
    { x: 120, y: 80, width: 160, height: 500 },
    { x: 80, y: 70, width: 240, height: 510 },
    { x: 100, y: 75, width: 200, height: 505 },
  ], 360, 640);

  assert.ok(bounds.x <= 80);
  assert.ok(bounds.x + bounds.width >= 320);

  const layout = mod.chooseAutomaticComposition(bounds, { left: 80, center: 12, right: 55 });
  assert.equal(layout.mode, "auto");
  assert.ok(layout.x > 0.35 && layout.x < 0.65);
  assert.ok(layout.scale >= 0.45 && layout.scale <= 1.05);
});

test("manual composition validation clamps unsafe values", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const layout = mod.parseSpokespersonComposition({
    mode: "manual",
    scale: 9,
    x: -2,
    y: 4,
    flipX: true,
    edgeFeather: 20,
  });

  assert.deepEqual(layout, {
    mode: "manual",
    scale: 1.05,
    x: 0,
    y: 1,
    flipX: true,
    edgeFeather: 2,
  });
});

test("backdrop scoring identifies the quietest image third", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const width = 9;
  const height = 3;
  const pixels = Uint8Array.from([
    0, 255, 0, 80, 80, 80, 20, 20, 20,
    255, 0, 255, 80, 80, 80, 20, 20, 20,
    0, 255, 0, 80, 80, 80, 20, 20, 20,
  ]);

  const scores = mod.scoreBackdropPixels(pixels, width, height);
  assert.ok(scores.left > scores.center);
  assert.equal(scores.center, 0);
  assert.equal(scores.right, 0);
});

test("smart compositor analyzes alpha, scores backdrops and ends with foreground", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /alphaextract,bbox=min_val=16/);
  assert.match(source, /gblur=sigma=/);
  assert.match(source, /geq=lum=/);
  assert.match(source, /shortest=1/);
  assert.match(source, /buildGreenScreenArgs/);
  assert.match(source, /0x00FF00/);
  assert.match(source, /scoreImageBackdrop/);
  assert.match(source, /scoreVideoBackdrop/);
});

test("recompose is owner scoped and does not charge or call external models", async () => {
  const route = await read("src/app/api/spokesperson/recompose/route.ts").catch(() => "");
  const assets = await read("src/lib/generated-assets.ts");

  assert.match(route, /findByIdForUser/);
  assert.match(route, /updateDoneAssetForUser/);
  assert.match(route, /recomposeForeground/);
  assert.doesNotMatch(route, /chargeForGeneration|fal\.queue|submitLipsync|synthesizeSpeech/);
  assert.match(assets, /updateDoneAssetForUser/);
  assert.match(assets, /rehostAssetUrls/);
  assert.match(assets, /meta\.chromaKeyUrl/);
});

test("video status returns saved smart composition metadata", async () => {
  const capture = await read("src/lib/generation-capture.ts");
  const status = await read("src/app/api/video-status/route.ts");

  assert.match(capture, /assetId/);
  assert.match(capture, /chromaKeyUrl/);
  assert.match(capture, /composition/);
  assert.match(status, /asset\.meta/);
  assert.match(status, /chromaKeyUrl/);
});

test("result page can tune and recompose the person layer", async () => {
  const page = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(page, /调整人物与背景/);
  assert.match(page, /人物大小/);
  assert.match(page, /上下位置/);
  assert.match(page, /左右位置/);
  assert.match(page, /左右翻转/);
  assert.match(page, /边缘柔化/);
  assert.match(page, /恢复智能构图/);
  assert.match(page, /应用调整/);
  assert.match(page, /\/api\/spokesperson\/recompose/);
  assert.match(page, /下载色键绿素材/);
});

test("visual composition harness uses bundled ffmpeg and local output paths", async () => {
  const script = await read("scripts/test-spokesperson-composition.mjs").catch(() => "");

  assert.match(script, /ffmpeg-static/);
  assert.match(script, /--foreground/);
  assert.match(script, /--background/);
  assert.match(script, /--output-dir/);
  assert.doesNotMatch(script, /FAL_KEY|HEYGEN_API_KEY|OPENAI/);
});
