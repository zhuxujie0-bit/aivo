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

test("compact generated-image downloads use efficient WebP output", async () => {
  const { COMPACT_IMAGE_DOWNLOAD } = await loadTypeScriptModule("src/lib/download-format.ts");

  assert.deepEqual(COMPACT_IMAGE_DOWNLOAD, { format: "webp", quality: 92 });
});

test("transparent flattened canvas exports retain lossless PNG while other canvas exports use WebP", async () => {
  const { canvasImageExportOptions } = await loadTypeScriptModule("src/lib/download-format.ts");

  assert.deepEqual(canvasImageExportOptions("transparent", "flatten"), { format: "png", quality: 100 });
  assert.deepEqual(canvasImageExportOptions("white", "flatten"), { format: "webp", quality: 92 });
  assert.deepEqual(canvasImageExportOptions("transparent", "items"), { format: "webp", quality: 92 });
});

test("generated-image download pages apply the compact policy without changing transparency exceptions", async () => {
  const compactPages = [
    "src/app/agent/aiTool/upscale/page.tsx",
    "src/app/agent/aiTool/translate/page.tsx",
    "src/app/agent/posterGeneration/page.tsx",
    "src/components/viral-image/ViralImageWorkspace.tsx",
  ];

  for (const page of compactPages) {
    const source = await read(page);
    assert.match(source, /COMPACT_IMAGE_DOWNLOAD/);
  }

  const cutout = await read("src/app/agent/aiTool/cutout/page.tsx");
  assert.match(cutout, /format:\s*"png",\s*quality:\s*100/);

  for (const page of ["src/app/agent/aiTool/scene/page.tsx", "src/app/agent/aiTool/recolor/page.tsx"]) {
    const source = await read(page);
    assert.match(source, /format:\s*"jpg",\s*quality:\s*95/);
  }
});

test("server image conversion uses the shared practical PNG compression level", async () => {
  for (const route of ["src/app/api/download/route.ts", "src/app/api/export/route.ts"]) {
    const source = await read(route);
    assert.match(source, /LOSSLESS_PNG_COMPRESSION_LEVEL/);
    assert.doesNotMatch(source, /compressionLevel:\s*Math\.round\(\(100 - q\) \/ 11\)/);
  }
});

test("configured media storage URL stays inside its configured base", async () => {
  const { isAllowedConfiguredMediaUrl } = await loadTypeScriptModule("src/lib/url-allowlist.ts");
  const bases = ["https://assets.example.com/aivo/"];

  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/job/a.jpg", bases), true);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo", bases), true);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/other/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo-evil/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("http://assets.example.com/aivo/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("https://other.example.com/aivo/a.jpg", bases), false);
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
});

test("download routes use the shared trusted source reader", async () => {
  for (const route of ["src/app/api/download/route.ts", "src/app/api/download-video/route.ts"]) {
    const source = await read(route);
    assert.match(source, /readDownloadSource/);
    assert.match(source, /DownloadSourceError/);
    assert.doesNotMatch(source, /const res = await fetch\(/);
  }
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
});

test("high-definition image download upscales before saving an efficient WebP", async () => {
  const source = await read("src/lib/generated-media-download.ts");

  assert.match(source, /export async function downloadHighDefinitionImage/);
  assert.match(source, /export async function requestHighDefinitionImageUrl/);
  assert.match(source, /"\/api\/ai-tool\/upscale"/);
  assert.match(source, /format:\s*"webp"/);
  assert.match(source, /quality:\s*92/);
});

test("main single-image download uses the high-definition downloader", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /正在生成高清图/);
});

test("canvas export upgrades every image layer and selects a compact format safely", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");

  assert.match(source, /requestHighDefinitionImageUrl/);
  assert.match(source, /正在生成\s*\$\{imageLayerCount\}\s*张高清图/);
  assert.match(source, /canvasImageExportOptions\(exportBg, mode\)/);
  assert.match(source, /canvas-hd\.zip/);
  assert.match(source, /canvas-hd\.\$\{exportFormat\}/);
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
