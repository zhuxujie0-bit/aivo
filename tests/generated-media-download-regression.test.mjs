import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function loadTypeScriptModule(path) {
  const source = await read(path);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, "utf8").toString("base64")}#${Date.now()}-${Math.random()}`;
  return import(moduleUrl);
}

test("configured media storage URL stays inside its configured base", async () => {
  const { isAllowedConfiguredMediaUrl } = await loadTypeScriptModule("src/lib/url-allowlist.ts");
  const bases = ["https://assets.example.com/aivo/"];

  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/job/a.jpg", bases), true);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo", bases), true);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/other/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo-evil/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("http://assets.example.com/aivo/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://other.example.com/aivo/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/%2e%2e%2fsecret.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/folder%5c..%5csecret.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/%252e%252e%252fsecret.jpg", bases), false);
});

test("video MIME normalization ignores case and parameters", async () => {
  const { normalizeVideoContentType } = await loadTypeScriptModule("src/lib/media-content-type.ts");

  assert.equal(normalizeVideoContentType("video/webm; codecs=vp9"), "video/webm");
  assert.equal(normalizeVideoContentType("Video/QuickTime"), "video/quicktime");
  assert.equal(normalizeVideoContentType("video/mp4; charset=binary"), "video/mp4");
  assert.equal(normalizeVideoContentType("application/octet-stream"), "video/mp4");
});

test("download source distinguishes sealed, local and raw provider inputs", async () => {
  const source = await read("src/lib/download-source.ts");

  assert.match(source, /\/api\/m\//);
  assert.match(source, /generated-local/);
  assert.match(source, /path\.basename/);
  assert.match(source, /isSafePublicHttpsUrl/);
  assert.match(source, /isAllowedConfiguredMediaUrl/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /isAllowedMediaHost/);
  assert.match(source, /redirect:\s*"manual"/);
  assert.match(source, /MAX_REDIRECTS/);
  assert.match(source, /assertAllowedRemoteSource/);
});

test("download routes use the shared trusted source reader", async () => {
  for (const route of ["src/app/api/download/route.ts", "src/app/api/download-video/route.ts"]) {
    const source = await read(route);
    assert.match(source, /readDownloadSource/);
    assert.match(source, /DownloadSourceError/);
    assert.doesNotMatch(source, /const res = await fetch\(/);
  }
});

test("sealed media proxy enforces the trusted host policy on every redirect", async () => {
  const source = await read("src/app/api/m/[token]/route.ts");

  assert.match(source, /isAllowedMediaHost/);
  assert.match(source, /isAllowedConfiguredMediaUrl/);
  assert.match(source, /isSafePublicHttpsUrl/);
  assert.match(source, /redirect:\s*"manual"/);
  assert.match(source, /MAX_REDIRECTS/);
});

test("shared client downloader owns image and video Blob saves", async () => {
  const source = await read("src/lib/generated-media-download.ts");

  assert.match(source, /export async function downloadGeneratedImage/);
  assert.match(source, /export async function downloadGeneratedVideo/);
  assert.match(source, /\/api\/download-video/);
  assert.match(source, /URL\.createObjectURL/);
  assert.match(source, /URL\.revokeObjectURL/);
  assert.match(source, /GeneratedDownloadError/);
  assert.match(source, /response\.json\(\)/);
  assert.match(source, /redirect:\s*"manual"/);
  assert.match(source, /content-disposition/);
  assert.match(source, /content-type/);
});

test("high-definition image download upscales before saving a PNG", async () => {
  const source = await read("src/lib/generated-media-download.ts");

  assert.match(source, /export async function downloadHighDefinitionImage/);
  assert.match(source, /export async function requestHighDefinitionImageUrl/);
  assert.match(source, /\/api\/ai-tool\/upscale/);
  assert.match(source, /format:\s*"png"/);
  assert.match(source, /quality:\s*100/);
});

test("main single-image download uses the high-definition downloader", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /正在生成高清图/);
});

test("canvas export upgrades every image layer before exporting PNG files", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /requestHighDefinitionImageUrl/);
  assert.match(source, /正在生成\s*\$\{imageLayerCount\}\s*张高清图/);
  assert.match(source, /format:\s*"png",\s*quality:\s*100/);
  assert.match(source, /canvas-hd\.zip/);
});

test("video download keeps the final container and filename aligned", async () => {
  const route = await read("src/app/api/download-video/route.ts");
  const helper = await read("src/lib/generated-media-download.ts");

  assert.match(route, /finalContentType/);
  assert.match(route, /video\/webm/);
  assert.match(route, /video\/quicktime/);
  assert.match(helper, /extensionForVideoType/);
});

test("high-definition image download upscales before saving a lossless PNG", async () => {
  const source = await read("src/lib/generated-media-download.ts");

  assert.match(source, /export async function downloadHighDefinitionImage/);
  assert.match(source, /export async function requestHighDefinitionImageUrl/);
  assert.match(source, /"\/api\/ai-tool\/upscale"/);
  assert.match(source, /format:\s*"png"/);
  assert.match(source, /quality:\s*100/);
});

test("main single-image download uses the high-definition downloader", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /正在生成高清图/);
});

test("canvas export upgrades every image layer before exporting PNG files", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /requestHighDefinitionImageUrl/);
  assert.match(source, /正在生成\s*\$\{imageLayerCount\}\s*张高清图/);
  assert.match(source, /format:\s*"png",\s*quality:\s*100/);
  assert.match(source, /canvas-hd\.zip/);
  assert.match(source, /canvas-hd\.png/);
});

test("asset project export upgrades images before producing an efficient WebP ZIP", async () => {
  const source = await read("src/app/agent/asset/page.tsx");

  assert.match(source, /requestHighDefinitionImageUrl/);
  assert.match(source, /正在生成\s*\$\{imageAssetCount\}\s*张高清图/);
  assert.match(source, /format:\s*"webp",\s*quality:\s*92/);
  assert.match(source, /-hd\.zip/);
});

test("asset library image cards use the high-definition downloader", async () => {
  const source = await read("src/app/agent/asset/page.tsx");

  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /高清下载/);
  assert.doesNotMatch(source, /<a\s+href=\{mediaUrl\}[\s\S]{0,500}download/);
});

test("all image generation result pages use the shared downloader", async () => {
  const imageResultPages = [
    "src/app/agent/inspiration/page.tsx",
    "src/app/agent/posterGeneration/page.tsx",
    "src/app/agent/aiTool/upscale/page.tsx",
    "src/app/agent/aiTool/recolor/page.tsx",
    "src/app/agent/aiTool/scene/page.tsx",
    "src/app/agent/aiTool/translate/page.tsx",
    "src/app/agent/aiTool/cutout/page.tsx",
    "src/components/viral-image/ViralImageWorkspace.tsx",
  ];

  for (const page of imageResultPages) {
    const source = await read(page);
    assert.match(source, /downloadGeneratedImage/, `${page} should use the shared image downloader`);
  }

  const posterSource = await read("src/app/agent/posterGeneration/page.tsx");
  const viralImageSource = await read("src/components/viral-image/ViralImageWorkspace.tsx");
  assert.doesNotMatch(posterSource, /href=\{url\}[\s\S]{0,180}target="_blank"/);
  assert.doesNotMatch(viralImageSource, /href=\{url\}[\s\S]{0,180}download=/);
});

test("all video generation result pages use the shared downloader", async () => {
  const videoResultPages = [
    "src/app/agent/inspiration/page.tsx",
    "src/app/agent/spokesperson/page.tsx",
    "src/app/agent/hotel-promo/page.tsx",
    "src/app/agent/clip/page.tsx",
    "src/components/viral-video/ViralVideoWorkspace.tsx",
  ];

  for (const page of videoResultPages) {
    const source = await read(page);
    assert.match(source, /downloadGeneratedVideo/, `${page} should use the shared video downloader`);
  }

  const pagesWithLegacyOpenLinks = [
    "src/app/agent/spokesperson/page.tsx",
    "src/app/agent/hotel-promo/page.tsx",
    "src/components/viral-video/ViralVideoWorkspace.tsx",
  ];
  for (const page of pagesWithLegacyOpenLinks) {
    const source = await read(page);
    assert.doesNotMatch(source, /下载 \/ 打开|Download \/ Open/);
  }
});
