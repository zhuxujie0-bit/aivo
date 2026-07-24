import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const assetPageUrl = new URL("../src/app/agent/asset/page.tsx", import.meta.url);

test("asset video cards defer previews and prioritize direct interaction", async () => {
  const assetPage = await readFile(assetPageUrl, "utf8");

  assert.match(assetPage, /function LazyVideoPreview\(\{ src, label \}/);
  assert.match(assetPage, /<LazyVideoPreview src=\{cover\} label=\{project\.title\}/);
  assert.match(assetPage, /<LazyVideoPreview src=\{mediaUrl\} label=\{generation\.prompt_preview\}/);
  assert.match(assetPage, /<LazyVideoPreview src=\{mediaUrl\} label=\{g\.prompt_preview\}/);
  assert.doesNotMatch(assetPage, /<video\s+src=\{(?:cover|mediaUrl)\}/);

  assert.match(assetPage, /const MAX_CONCURRENT_VIDEO_PREVIEW_LOADS = 2/);
  assert.match(assetPage, /new IntersectionObserver/);
  assert.match(assetPage, /rootMargin: "320px 0px"/);
  assert.match(assetPage, /lazyVideoPreviewQueue\.unshift\(task\)/);
  assert.match(assetPage, /const queuedIndex = lazyVideoPreviewQueue\.indexOf\(task\)/);
  assert.match(assetPage, /lazyVideoPreviewQueue\.splice\(queuedIndex, 1\)/);
  assert.match(assetPage, /const previewLoadPendingRef = useRef\(false\)/);
  assert.match(assetPage, /if \(previewLoadPendingRef\.current\) \{\s*const task = taskRef\.current;\s*if \(priority && task && lazyVideoPreviewQueue\.includes\(task\)\) scheduleVideoPreview\(task, true\);\s*return;/s);
  assert.match(assetPage, /previewLoadPendingRef\.current = false/);
  assert.doesNotMatch(assetPage, /queuedRef/);
  assert.match(assetPage, /onMouseEnter=\{\(\) => requestActivation\(true\)\}/);
  assert.match(assetPage, /onFocus=\{\(\) => requestActivation\(true\)\}/);
  assert.match(assetPage, /onClick=\{handlePlay\}/);
  assert.match(assetPage, /preload="metadata"/);
  assert.doesNotMatch(assetPage, /autoPlay/);
  assert.doesNotMatch(assetPage, /Video preview|Play \$\{label\}/);
  assert.doesNotMatch(assetPage, /pointerEvents: "none"/);

  const lazyPreview = assetPage.match(/function LazyVideoPreview[\s\S]*?\n}\n\nconst LOCAL_CLIP_GENERATIONS_KEY/)?.[0] ?? "";
  assert.match(lazyPreview, /onClick=\{\(\) => requestActivation\(true\)\}/);
  assert.match(lazyPreview, /const handlePlay[\s\S]*?event\.stopPropagation\(\)/);
  assert.match(lazyPreview, /<video[\s\S]*?onClick=\{\(event\) => event\.stopPropagation\(\)\}/);
});
