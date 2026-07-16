import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("download route applies image watermarking for free users", async () => {
  const src = await read("src/app/api/download/route.ts");
  assert.match(src, /userHasPaidPlan/, "download route must check paid-plan status");
  assert.match(src, /watermarkImageBuffer/, "download route must burn image watermarks");
});

test("export route preserves forced AIVO watermark path", async () => {
  const src = await read("src/app/api/export/route.ts");
  assert.match(src, /watermarkImageBuffer/, "export route must route image exports through the shared watermark helper");
  assert.match(src, /applyMark/, "export route must branch on free-vs-paid watermarking");
  assert.doesNotMatch(src, /watermark\s*\?:\s*string/, "export route must not accept a manual watermark field");
});

test("video download watermark endpoint exists and is auth-protected", async () => {
  const proxySrc = await read("src/proxy.ts");
  assert.match(proxySrc, /\/api\/download-video/, "proxy must protect /api/download-video");

  const routeSrc = await read("src/app/api/download-video/route.ts");
  assert.match(routeSrc, /watermarkVideoBuffer/, "video download route must burn video watermarks");
  assert.match(routeSrc, /userHasPaidPlan/, "video download route must check paid-plan status");
});

test("video downloads go through the server watermark route", async () => {
  const pageSrc = await read("src/app/agent/inspiration/page.tsx");
  const downloaderSrc = await read("src/lib/generated-media-download.ts");
  assert.match(pageSrc, /downloadGeneratedVideo/, "video pages must use the shared downloader");
  assert.match(downloaderSrc, /"\/api\/download-video"/, "the shared downloader must go through /api/download-video");
});

test("export UI does not expose a manual watermark toggle", async () => {
  const pageSrc = await read("src/app/agent/inspiration/page.tsx");
  assert.doesNotMatch(pageSrc, /exportWatermark/, "export UI must not keep a manual exportWatermark toggle");
  assert.doesNotMatch(pageSrc, /添加 ENGINTEL 水印/, "export UI must not render a watermark toggle label");
});

test("shared watermark helper uses a larger centered placement", async () => {
  const watermarkSrc = await read("src/lib/watermark.ts");
  assert.match(watermarkSrc, /export const WATERMARK_TEXT = "AIVO"/, "shared helper must lock watermark copy to AIVO");
  assert.match(watermarkSrc, /export async function watermarkImageBuffer/, "image watermark helper must exist");
  assert.match(watermarkSrc, /export async function watermarkVideoBuffer/, "video watermark helper must exist");
  assert.match(watermarkSrc, /left:\s*Math\.max\(0,\s*Math\.round\(\(W - boxW\) \/ 2\)\)/, "image watermark must be centered horizontally");
  assert.match(watermarkSrc, /top:\s*Math\.max\(0,\s*Math\.round\(\(H - boxH\) \/ 2\)\)/, "image watermark must be centered vertically");
  assert.match(watermarkSrc, /overlay=\(W-w\)\/2:\(H-h\)\/2/, "video watermark must be centered");

  const creditsSrc = await read("src/lib/credits.ts");
  assert.match(creditsSrc, /export async function userHasPaidPlan/, "credits helper must expose paid-plan gate");
});
