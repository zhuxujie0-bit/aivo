# High-Definition Image Download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the main AIVO image-download action create and download a true 4× high-definition PNG.

**Architecture:** Keep the existing `fal-ai/aura-sr` endpoint as the sole super-resolution provider. Add a focused client helper that requests that endpoint and then reuses the existing trusted download endpoint; wire it only to the main single-image download action so bulk downloads do not silently incur one charge per image.

**Tech Stack:** Next.js, TypeScript, Node test runner, existing `/api/ai-tool/upscale` and `/api/download` routes.

## Global Constraints

- Do not modify generation, authentication, watermark, or credit rules.
- Downloaded HD files use PNG and quality 100.
- Preserve the current multi-image detail-page download behavior.
- Stage and commit only files changed for this feature.

---

### Task 1: Add a high-definition download helper

**Files:**
- Modify: `src/lib/generated-media-download.ts`
- Test: `tests/generated-media-download-regression.test.mjs`

**Interfaces:**
- Consumes: `GeneratedImageDownloadOptions`, `/api/ai-tool/upscale`, and `downloadGeneratedImage`.
- Produces: `downloadHighDefinitionImage(options: GeneratedImageDownloadOptions): Promise<void>`.

- [ ] **Step 1: Write the failing test**

```js
test("high-definition image download upscales before saving a PNG", async () => {
  const source = await read("src/lib/generated-media-download.ts");
  assert.match(source, /export async function downloadHighDefinitionImage/);
  assert.match(source, /"\/api\/ai-tool\/upscale"/);
  assert.match(source, /format:\s*"png"/);
  assert.match(source, /quality:\s*100/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL because `downloadHighDefinitionImage` is not yet exported.

- [ ] **Step 3: Write minimal implementation**

```ts
export async function downloadHighDefinitionImage(
  options: GeneratedImageDownloadOptions,
): Promise<void> {
  const response = await fetch("/api/ai-tool/upscale", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl: options.url }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.url !== "string") throw new GeneratedDownloadError("高清处理失败，请稍后重试。", response.status);
  await downloadGeneratedImage({ ...options, url: data.url, format: "png", quality: 100 });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: PASS.

### Task 2: Make the main single-image action download HD output

**Files:**
- Modify: `src/app/agent/inspiration/page.tsx`
- Test: `tests/generated-media-download-regression.test.mjs`

**Interfaces:**
- Consumes: `downloadHighDefinitionImage` from `src/lib/generated-media-download.ts`.
- Produces: A single-image download action that first creates a 4× HD result and surfaces an in-progress toast.

- [ ] **Step 1: Write the failing test**

```js
test("main single-image download uses the high-definition downloader", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");
  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /正在生成高清图/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL because the page uses only `downloadGeneratedImage`.

- [ ] **Step 3: Write minimal implementation**

```ts
showToast(t("正在生成高清图...", "Preparing HD image..."));
await downloadHighDefinitionImage({
  url: selectedImage,
  filename: "aivo-image-hd",
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: PASS.

### Task 3: Verify the integrated download path

**Files:**
- Test: `tests/generated-media-download-regression.test.mjs`

**Interfaces:**
- Consumes: Completed helper and main-page wiring.
- Produces: Verified TypeScript and regression-test results.

- [ ] **Step 1: Run targeted regression tests**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: PASS with zero failures.

- [ ] **Step 2: Run the full test suite**

Run: `npm test`

Expected: PASS with zero failures.

- [ ] **Step 3: Run TypeScript validation**

Run: `npx tsc --noEmit`

Expected: exit code 0.
