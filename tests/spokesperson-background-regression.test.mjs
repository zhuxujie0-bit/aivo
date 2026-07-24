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
  assert.match(source, /ALPHA_BLEED_CUTOFF\s*=\s*48/);
  assert.match(source, /lut=y='if\(lt\(val,\$\{ALPHA_BLEED_CUTOFF\}\),0,val\)'/);
  assert.ok(
    (source.match(/\.\.\.BRIA_ALPHA_DECODER_ARGS,\s*"-i",\s*args\.foreground/g)?.length ?? 0) >= 4,
    "every composition path must decode Bria VP9 alpha explicitly",
  );
});

test("default replacement keeps the transparent source frame instead of cropping or scaling the person", async () => {
  const source = await read("src/lib/spokesperson-background.ts");
  const preserveStart = source.indexOf("function preserveFrameOverlayFilter");
  const preserveEnd = source.indexOf("export function buildColorCompositeArgs");
  const preserveSource = source.slice(preserveStart, preserveEnd);

  assert.match(preserveSource, /export function buildPreserveFrameImageCompositeArgs/);
  assert.match(preserveSource, /export function buildPreserveFrameColorCompositeArgs/);
  assert.match(preserveSource, /\[0:v\]scale=\$\{width\}:\$\{height\}:flags=lanczos,format=yuva420p\[fg\]/);
  assert.doesNotMatch(preserveSource, /\[0:v\]crop=/);
  assert.match(preserveSource, /scale=\$\{width\}:\$\{height\}:force_original_aspect_ratio=increase/);
  assert.match(preserveSource, /crop=\$\{width\}:\$\{height\}/);
  assert.match(preserveSource, /color=c=\$\{args\.color\}:s=\$\{width\}x\$\{height\}:r=30/);
});

test("default replacement restores the HeyGen source frame when Bria changes its output resolution", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /sourceVideoUrl\?: string/);
  assert.match(source, /probeVideoFrame/);
  assert.match(source, /sourceFrame \?\? \{ width: alphaBounds\.sourceWidth, height: alphaBounds\.sourceHeight \}/);
  assert.match(source, /recomposeForeground\(foregroundUrl, background, undefined, heygenVideoUrl\)/);
});

test("new background replacements use the original video frame", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /const preserveSourceFrame = requestedComposition == null/);
  assert.match(source, /buildPreserveFrameImageCompositeArgs/);
  assert.match(source, /buildPreserveFrameColorCompositeArgs/);
  assert.match(source, /buildPreserveFrameVideoCompositeArgs/);
});

test("recomposing a saved background replacement keeps the original video frame", async () => {
  const route = await read("src/app/api/spokesperson/recompose/route.ts");

  assert.match(
    route,
    /recomposeForeground\(\s*loaded\.meta\.foregroundUrl!,\s*loaded\.background,\s*undefined,\s*loaded\.meta\.lipsyncVideoUrl,\s*\)/,
  );
  assert.doesNotMatch(route, /\{\s*\.\.\.composition,\s*mode:\s*"manual"\s*\}/);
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
  assert.match(source, /AI 生成背景/);
  assert.match(source, /视频背景/);
  assert.match(source, /setBackgroundChoice\(\{ mode: "image", url:/);
  assert.match(source, /background:\s*backgroundChoice/);
});

test("spokesperson wizard promises to retain the source orientation", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(source, /成片跟随原片横竖比例/);
  assert.doesNotMatch(source, /ratio:\s*"9:16"/);
  assert.doesNotMatch(source, /生成你自己产品的竖版口播视频/);
});

test("Seedream background generation has a dedicated configurable provider", async () => {
  const providerConfig = await read("src/lib/media-provider-config.ts");

  assert.match(providerConfig, /"digital-human-background"/);
  assert.match(providerConfig, /fal-seedream-v5-pro-spokesperson-background/);
});

test("background config stays on the owner asset and unsigned fallback cannot process it", async () => {
  const token = await read("src/lib/video-token.ts");
  const status = await read("src/app/api/video-status/route.ts");
  const submit = await read("src/app/api/generate-video/route.ts");

  assert.match(token, /spokespersonBackground/);
  assert.match(submit, /spokespersonBackground/);
  assert.match(submit, /bindVideoAssetWithRetry/);
  assert.match(status, /opened\.trusted/);
  assert.doesNotMatch(status, /getLocalBackgroundJob/);
});

test("database-free token fallback is explicitly untrusted without MEDIA_PROXY_SECRET", async () => {
  const token = await read("src/lib/video-token.ts");

  assert.match(token, /UNSEALED_VIDEO_TOKEN_PREFIX/);
  assert.match(token, /Buffer\.from\(payload, "utf8"\)\.toString\("base64url"\)/);
  assert.match(token, /rawModel\.startsWith\(UNSEALED_VIDEO_TOKEN_PREFIX\)/);
  assert.match(token, /trusted:\s*false/);
});

test("smart composition merges motion bounds and avoids the busiest backdrop region", async () => {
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
  assert.ok(layout.scale >= 0.22 && layout.scale <= 0.7);
  assert.ok(layout.y >= 0.5);
  assert.ok(layout.edgeFeather <= 0.35);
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

test("wide transparent foregrounds shrink enough to keep a portrait safety margin", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  assert.equal(typeof mod.calculateForegroundLayout, "function");

  const layout = mod.calculateForegroundLayout(
    {
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      sourceWidth: 1920,
      sourceHeight: 1080,
    },
    {
      mode: "auto",
      scale: 0.62,
      x: 0.5,
      y: 0.48,
      flipX: false,
      edgeFeather: 0.7,
    },
  );

  assert.ok(layout.width <= 672, `expected a 24px horizontal safety margin, received ${layout.width}px`);
  assert.ok(layout.height >= 360, `expected a readable upper-body scale, received ${layout.height}px`);
  assert.ok(layout.x >= 24, `expected a left safety margin, received x=${layout.x}`);
  assert.ok(layout.x + layout.width <= 696, `expected a right safety margin, received ${layout.x + layout.width}px`);
  assert.ok(layout.y > 0);
});

test("overflowing foregrounds anchor their visual focus instead of the source frame center", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const layout = mod.calculateForegroundLayout(
    {
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      sourceWidth: 1920,
      sourceHeight: 1080,
      focusX: 809,
      focusY: 429,
    },
    {
      mode: "auto",
      scale: 0.62,
      x: 0.28,
      y: 0.48,
      flipX: false,
      edgeFeather: 0.7,
    },
  );

  assert.ok(layout.x >= 24, `expected safe focus offset x=${layout.x}`);
  assert.ok(layout.x + layout.width <= 696, `expected safe right edge=${layout.x + layout.width}`);
});

test("alpha focus ignores a full-width opaque bottom band", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const focus = mod.calculateAlphaFocus(
    Uint8Array.from([
      0, 255, 0, 0,
      0, 255, 0, 0,
      0, 255, 0, 0,
      255, 255, 255, 255,
    ]),
    4,
    4,
  );

  assert.ok(focus);
  assert.ok(focus.x >= 0.9 && focus.x <= 1.1, `unexpected focus x=${focus.x}`);
  assert.ok(focus.y < 1.5, `unexpected focus y=${focus.y}`);
});

test("lower-body alpha fade removes source-frame bottom slabs", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  assert.equal(typeof mod.buildLowerBodyAlphaFade, "function");
  assert.equal(typeof mod.detectLowerBodyFadeStart, "function");
  assert.equal(typeof mod.shouldFadeLowerBody, "function");

  const slabMask = Uint8Array.from([
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 255, 255, 255, 255, 0, 0, 0,
    0, 255, 255, 255, 255, 255, 0, 0,
    255, 255, 255, 255, 255, 255, 0, 0,
    255, 255, 255, 255, 255, 255, 255, 0,
    255, 255, 255, 255, 255, 255, 255, 255,
  ]);
  const detected = mod.detectLowerBodyFadeStart(slabMask, 8, 8);
  // A source clip that is truncated at its bottom must not make the subject's
  // torso transparent. Only soften the final edge; placement handles the rest.
  assert.ok(detected >= 0.88 && detected <= 0.92, `unexpected fade start ${detected}`);

  const cleanMask = Uint8Array.from([
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 0, 255, 255, 0, 0, 0, 0,
    0, 255, 255, 255, 255, 0, 0, 0,
    0, 255, 255, 255, 255, 0, 0, 0,
    0, 255, 255, 255, 255, 0, 0, 0,
    0, 255, 255, 255, 255, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  assert.equal(mod.detectLowerBodyFadeStart(cleanMask, 8, 8), null);

  const filter = mod.buildLowerBodyAlphaFade(0.88);
  assert.match(filter, /H\*0\.88/);
  assert.match(filter, /H\*0\.12/);
  const fallbackFilter = mod.buildLowerBodyAlphaFade();
  assert.match(fallbackFilter, /H\*0\.92/);
  assert.match(fallbackFilter, /H\*0\.08/);

  assert.equal(
    mod.shouldFadeLowerBody({ fadeStartRatio: 0.9 }, { scale: 0.14, y: 0.22 }),
    false,
    "a small distant presenter should keep a solid silhouette",
  );
  assert.equal(
    mod.shouldFadeLowerBody({ fadeStartRatio: 0.9 }, { scale: 0.3, y: 0.22 }),
    true,
    "a large close-up still needs the lower-edge slab protection",
  );
  assert.equal(
    mod.shouldFadeLowerBody({ fadeStartRatio: 0.9 }, { scale: 0.3, y: 1 }),
    false,
    "a lower edge aligned to the canvas bottom must remain opaque",
  );

  const compositor = await read("src/lib/spokesperson-background.ts");
  const harness = await read("scripts/test-spokesperson-composition.mjs");
  assert.match(compositor, /detectLowerBodyFadeStart/);
  assert.match(compositor, /fadeStartRatio/);
  assert.match(compositor, /buildLowerBodyAlphaFade\(bounds\.fadeStartRatio\)/);
  assert.match(harness, /buildLowerBodyAlphaFade\(bounds\.fadeStartRatio\)/);
  assert.doesNotMatch(compositor, /H\*0\.72/);
  assert.doesNotMatch(compositor, /H\*0\.28/);
});

test("automatic composition anchors a bottom-truncated close-up to the canvas bottom", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const composition = mod.chooseAutomaticComposition(
    {
      x: 50,
      y: 540,
      width: 500,
      height: 360,
      sourceWidth: 720,
      sourceHeight: 1280,
      fadeStartRatio: 0.9,
    },
    { left: 1, center: 9, right: 8 },
  );

  assert.equal(composition.x, 0.24);
  assert.equal(composition.y, 1, "the clipped source edge must finish outside the visible canvas");
  assert.ok(composition.scale >= 0.28 && composition.scale <= 0.32,
    `truncated presenter should remain readable without obscuring the backdrop: ${composition.scale}`);
});

test("automatic side placement keeps the face inside a portrait safe area", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const bounds = {
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
    sourceWidth: 1920,
    sourceHeight: 1080,
    focusX: 819,
    focusY: 453,
  };

  const left = mod.chooseAutomaticComposition(bounds, { left: 0, center: 20, right: 40 });
  const right = mod.chooseAutomaticComposition(bounds, { left: 40, center: 20, right: 0 });
  assert.equal(left.x, 0.24);
  assert.equal(right.x, 0.76);
  assert.ok(left.scale <= 0.34);
  assert.ok(right.scale <= 0.34);

  const leftLayout = mod.calculateForegroundLayout(bounds, left);
  const sourceToLayer = leftLayout.height / bounds.height;
  const observedHeadLeft = leftLayout.x + 498 * sourceToLayer;
  const observedHeadRight = leftLayout.x + 1079 * sourceToLayer;
  assert.ok(observedHeadLeft >= 24, `head needs a left safety margin, received ${observedHeadLeft}px`);
  assert.ok(observedHeadRight <= 696, `head needs a right safety margin, received ${observedHeadRight}px`);
});

test("automatic layout clamps the whole detected foreground inside the portrait safe area", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const bounds = {
    x: 0,
    y: 0,
    width: 1510,
    height: 980,
    sourceWidth: 1920,
    sourceHeight: 1080,
    focusX: 790,
    focusY: 420,
  };
  const composition = mod.chooseAutomaticComposition(bounds, { left: 12, center: 3, right: 18 });
  const layout = mod.calculateForegroundLayout(bounds, composition);

  assert.ok(layout.x >= 24, `left edge must remain visible, received ${layout.x}`);
  assert.ok(layout.x + layout.width <= 696, `right edge must remain visible, received ${layout.x + layout.width}`);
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
  assert.ok(scores.center > scores.right);
});

test("backdrop scoring detects a smooth product even without internal edges", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const width = 9;
  const height = 3;
  const pixels = Uint8Array.from([
    20, 20, 20, 200, 200, 200, 20, 20, 20,
    20, 20, 20, 200, 200, 200, 20, 20, 20,
    20, 20, 20, 200, 200, 200, 20, 20, 20,
  ]);

  const scores = mod.scoreBackdropPixels(pixels, width, height);
  assert.ok(scores.center > scores.left + 40);
  assert.equal(scores.left, scores.right);

  const composition = mod.chooseAutomaticComposition(
    {
      x: 200,
      y: 80,
      width: 620,
      height: 900,
      sourceWidth: 1080,
      sourceHeight: 1920,
    },
    scores,
  );
  assert.notEqual(composition.x, 0.5);
  assert.ok(composition.scale <= 0.34);
});

test("smart compositor analyzes alpha, scores backdrops and ends with foreground", async () => {
  const source = await read("src/lib/spokesperson-background.ts");

  assert.match(source, /alphaextract,bbox=min_val=16/);
  assert.match(source, /gblur=sigma=/);
  assert.match(source, /shortest=1/);
  assert.match(source, /buildGreenScreenArgs/);
  assert.match(source, /0x00FF00/);
  assert.match(source, /scoreImageBackdrop/);
  assert.match(source, /scoreVideoBackdrop/);
  assert.match(source, /buildLowerBodyAlphaFade\(bounds\.fadeStartRatio\)/);
  assert.doesNotMatch(source, /if \(width > OUTPUT_WIDTH\)/);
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

test("result page keeps the person anchored to the source frame when replacing a background", async () => {
  const page = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(page, /人物的大小、位置和原视频横竖比例都会保留/);
  assert.match(page, /按原视频画面重新合成/);
  assert.doesNotMatch(page, /调整人物与背景|人物大小|左右位置|上下位置|左右翻转|边缘柔化|恢复智能构图|应用调整/);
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
