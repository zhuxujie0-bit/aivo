# Generated Media Download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every live image/video generation result download directly from its result page without leaving the page, while preserving authentication and watermark rules.

**Architecture:** Add one server-side media source resolver that distinguishes trusted sealed proxy URLs, configured object-storage URLs, provider allowlist URLs, and safe local generated files. Add one client-side Blob download helper, then migrate every live result surface to that helper instead of raw cross-origin anchors or duplicated fetch code.

**Tech Stack:** Next.js 16 route handlers, React 19, TypeScript, Node test runner, Sharp, existing media proxy and watermark helpers.

## Global Constraints

- Do not change generation providers, credit charging, asset persistence, or history behavior.
- Do not turn the download endpoints into arbitrary external URL proxies.
- Keep free/top-up-only watermarking and paid-plan clean exports unchanged.
- Images support JPG, PNG, WebP and quality; videos download as MP4.
- Download failures stay on the current page and show a safe actionable message.
- Do not include existing unrelated modifications in commits.

## File Structure

- Create `src/lib/download-source.ts`: validate and fetch trusted remote, configured storage, and local generated media.
- Create `src/lib/generated-media-download.ts`: browser-only image/video Blob download API.
- Modify `src/lib/url-allowlist.ts`: recognize configured storage URLs without widening provider allowlists.
- Modify `src/app/api/download/route.ts`: consume the shared source resolver before image conversion/watermarking.
- Modify `src/app/api/download-video/route.ts`: consume the shared source resolver before video watermarking.
- Modify result pages/components: replace direct anchors and duplicated fetch/download code with the shared client API.
- Create `tests/generated-media-download-regression.test.mjs`: policy, routing, and page-wiring regression coverage.

---

### Task 1: Lock Down Download Source Policy

**Files:**
- Create: `tests/generated-media-download-regression.test.mjs`
- Modify: `src/lib/url-allowlist.ts`
- Create: `src/lib/download-source.ts`

**Interfaces:**
- Consumes: `resolveInput(raw: string): string` from `src/lib/media-proxy.ts`, existing image/media host allowlists, `isSafePublicHttpsUrl(raw: string)`.
- Produces: `readDownloadSource(rawUrl: string, kind: "image" | "video"): Promise<{ buffer: Buffer; contentType: string }>` and `DownloadSourceError`.

- [ ] **Step 1: Write failing policy tests**

Add tests that assert configured storage URLs must match HTTPS origin and configured path prefix, and source code must explicitly handle sealed proxy URLs, `/generated-local/` files, path traversal, and provider URLs:

```js
test("configured media storage URL stays inside its configured base", async () => {
  const { isAllowedConfiguredMediaUrl } = await loadTypeScriptModule("src/lib/url-allowlist.ts");
  const bases = ["https://assets.example.com/aivo/"];
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/aivo/job/a.jpg", bases), true);
  assert.equal(isAllowedConfiguredMediaUrl("https://assets.example.com/other/a.jpg", bases), false);
  assert.equal(isAllowedConfiguredMediaUrl("http://assets.example.com/aivo/a.jpg", bases), false);
});

test("download source distinguishes sealed, local and raw provider inputs", async () => {
  const source = await read("src/lib/download-source.ts");
  assert.match(source, /\/api\/m\//);
  assert.match(source, /generated-local/);
  assert.match(source, /path\.basename/);
  assert.match(source, /isSafePublicHttpsUrl/);
  assert.match(source, /isAllowedConfiguredMediaUrl/);
});
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL because `isAllowedConfiguredMediaUrl` and `src/lib/download-source.ts` do not exist.

- [ ] **Step 3: Add exact configured-storage validation**

Add to `src/lib/url-allowlist.ts`:

```ts
export function isAllowedConfiguredMediaUrl(
  raw: string,
  configuredBases = [
    process.env.OBJECT_STORAGE_PUBLIC_BASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ].filter((value): value is string => !!value),
): boolean {
  try {
    const target = new URL(raw);
    if (target.protocol !== "https:") return false;
    return configuredBases.some((rawBase) => {
      const base = new URL(rawBase);
      if (base.protocol !== "https:" || base.origin !== target.origin) return false;
      const prefix = base.pathname.endsWith("/") ? base.pathname : `${base.pathname}/`;
      return target.pathname === base.pathname || target.pathname.startsWith(prefix);
    });
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Implement the shared source reader**

Create `src/lib/download-source.ts` with these behaviors:

```ts
export class DownloadSourceError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function readDownloadSource(
  rawUrl: string,
  kind: "image" | "video",
): Promise<{ buffer: Buffer; contentType: string }> {
  // 1. A valid /api/m token may resolve to any safe public HTTPS provider URL.
  // 2. /generated-local/<basename> reads only from public/generated-local.
  // 3. Raw URLs require the existing kind allowlist or exact configured storage base.
  // 4. Remote non-2xx responses become DownloadSourceError(502, "E_MEDIA_FETCH", ...).
}
```

Use `path.basename(decodedName) === decodedName`, reject `/`, `\\`, `.` and `..`, and verify the resolved file path starts with `${generatedDir}${path.sep}` before `fs.readFile`. For proxied inputs, require `resolved !== rawUrl` and `isSafePublicHttpsUrl(resolved)`. For raw URLs, require `isAllowedImageHost`/`isAllowedMediaHost` or `isAllowedConfiguredMediaUrl`.

- [ ] **Step 5: Run focused tests and TypeScript**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: PASS or only previously recorded unrelated repository errors; no errors in `download-source.ts` or `url-allowlist.ts`.

- [ ] **Step 6: Commit the source-policy slice**

```bash
git add tests/generated-media-download-regression.test.mjs src/lib/url-allowlist.ts src/lib/download-source.ts
git commit -m "fix: support trusted generated media downloads"
```

---

### Task 2: Route Image and Video Downloads Through the Resolver

**Files:**
- Modify: `tests/generated-media-download-regression.test.mjs`
- Modify: `src/app/api/download/route.ts`
- Modify: `src/app/api/download-video/route.ts`

**Interfaces:**
- Consumes: `readDownloadSource(rawUrl, kind)` and `DownloadSourceError` from Task 1.
- Produces: authenticated image/video attachment responses that accept sealed proxy, configured storage, local generated, and existing allowlisted URLs.

- [ ] **Step 1: Write failing route-wiring tests**

```js
test("download routes use the shared trusted source reader", async () => {
  for (const route of ["src/app/api/download/route.ts", "src/app/api/download-video/route.ts"]) {
    const source = await read(route);
    assert.match(source, /readDownloadSource/);
    assert.match(source, /DownloadSourceError/);
    assert.doesNotMatch(source, /const res = await fetch\(/);
  }
});
```

- [ ] **Step 2: Run the test and confirm RED**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL because both routes still fetch/validate URLs themselves.

- [ ] **Step 3: Replace per-route URL fetching**

In the image route, replace `resolveInput`, host validation, and `fetch` with:

```ts
const { buffer: sourceBuffer } = await readDownloadSource(rawImageUrl, "image");
let buffer = sourceBuffer;
```

In the video route:

```ts
const { buffer: sourceBuffer, contentType } = await readDownloadSource(rawUrl, "video");
let buffer = sourceBuffer;
```

Return video `Content-Type` as `contentType.startsWith("video/") ? contentType : "video/mp4"`. In each catch block, return the `DownloadSourceError` status/code/message directly; pass unknown failures to `safeErrorResponse`.

- [ ] **Step 4: Verify route and watermark regression tests**

Run: `node --test tests/generated-media-download-regression.test.mjs tests/watermark-regression.test.mjs`

Expected: PASS, including existing paid-plan and watermark assertions.

- [ ] **Step 5: Commit route integration**

```bash
git add tests/generated-media-download-regression.test.mjs src/app/api/download/route.ts src/app/api/download-video/route.ts
git commit -m "fix: unify image and video download sources"
```

---

### Task 3: Add the Shared Browser Download API

**Files:**
- Modify: `tests/generated-media-download-regression.test.mjs`
- Create: `src/lib/generated-media-download.ts`

**Interfaces:**
- Produces: `downloadGeneratedImage(options): Promise<void>`, `downloadGeneratedVideo(options): Promise<void>`, `GeneratedDownloadError`.
- Options: `{ url: string; filename: string; format?: "jpg" | "png" | "webp"; quality?: number }` for image and `{ url: string; filename: string }` for video.

- [ ] **Step 1: Write failing client helper tests**

Test that the source exports both functions, posts to both protected endpoints, reads non-OK JSON errors, appends/clicks/removes a temporary anchor, and revokes the Blob URL:

```js
test("shared client downloader owns image and video Blob saves", async () => {
  const source = await read("src/lib/generated-media-download.ts");
  assert.match(source, /export async function downloadGeneratedImage/);
  assert.match(source, /export async function downloadGeneratedVideo/);
  assert.match(source, /\/api\/download-video/);
  assert.match(source, /URL\.revokeObjectURL/);
  assert.match(source, /GeneratedDownloadError/);
});
```

- [ ] **Step 2: Run focused tests and confirm RED**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL because the shared client helper is absent.

- [ ] **Step 3: Implement the Blob save helper**

Implement one private request function:

```ts
async function requestDownload(endpoint: string, payload: object, filename: string): Promise<void> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new GeneratedDownloadError(
      typeof data.error === "string" ? data.error : "下载失败，请稍后重试",
      response.status,
    );
  }
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = sanitizeFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
```

Clamp image quality to 1-100 and normalize extensions so the requested filename matches the selected format.

- [ ] **Step 4: Run tests and TypeScript**

Run: `node --test tests/generated-media-download-regression.test.mjs && npx tsc --noEmit`

Expected: focused test PASS; no new TypeScript errors.

- [ ] **Step 5: Commit the client helper**

```bash
git add tests/generated-media-download-regression.test.mjs src/lib/generated-media-download.ts
git commit -m "feat: add shared generated media downloader"
```

---

### Task 4: Migrate Image Result Pages

**Files:**
- Modify: `tests/generated-media-download-regression.test.mjs`
- Modify: `src/app/agent/inspiration/page.tsx`
- Modify: `src/app/agent/posterGeneration/page.tsx`
- Modify: `src/app/agent/aiTool/upscale/page.tsx`
- Modify: `src/app/agent/aiTool/recolor/page.tsx`
- Modify: `src/app/agent/aiTool/scene/page.tsx`
- Modify: `src/app/agent/aiTool/translate/page.tsx`
- Modify: `src/app/agent/aiTool/cutout/page.tsx`
- Modify: `src/components/viral-image/ViralImageWorkspace.tsx`

**Interfaces:**
- Consumes: `downloadGeneratedImage` and `GeneratedDownloadError` from Task 3.
- Produces: consistent in-page download progress/success/error behavior for every live image result surface.

- [ ] **Step 1: Write failing page-wiring tests**

Assert each listed file imports and invokes `downloadGeneratedImage`. Add targeted assertions that viral image and poster results no longer use raw result URLs as download anchors.

- [ ] **Step 2: Run focused tests and confirm RED**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL on the pages not using the shared helper.

- [ ] **Step 3: Replace duplicated and raw-link behavior**

For each page:

```ts
const [downloading, setDownloading] = useState(false);

async function handleDownload(url: string, filename: string) {
  if (downloading) return;
  setDownloading(true);
  setError("");
  try {
    await downloadGeneratedImage({ url, filename, format: "png", quality: 100 });
  } catch (downloadError) {
    setError(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please retry."));
  } finally {
    setDownloading(false);
  }
}
```

Reuse each page's existing toast/error state when available. In `/agent/inspiration`, keep its format/quality modal but delegate the Blob operation to the helper. For multi-image results, track the active URL/index so only the clicked button is disabled. Do not alter generation or asset-save code.

- [ ] **Step 4: Verify image page tests**

Run: `node --test tests/generated-media-download-regression.test.mjs tests/product-image-translate-regression.test.mjs tests/watermark-regression.test.mjs`

Expected: new tests PASS; the repository's known stale toolbox-count assertion may remain the only product-image test failure and must be recorded, not changed as part of this task.

- [ ] **Step 5: Commit image page migration**

```bash
git add tests/generated-media-download-regression.test.mjs src/app/agent/inspiration/page.tsx src/app/agent/posterGeneration/page.tsx src/app/agent/aiTool/upscale/page.tsx src/app/agent/aiTool/recolor/page.tsx src/app/agent/aiTool/scene/page.tsx src/app/agent/aiTool/translate/page.tsx src/app/agent/aiTool/cutout/page.tsx src/components/viral-image/ViralImageWorkspace.tsx
git commit -m "fix: enable direct image result downloads"
```

---

### Task 5: Migrate Video Result Pages

**Files:**
- Modify: `tests/generated-media-download-regression.test.mjs`
- Modify: `src/app/agent/inspiration/page.tsx`
- Modify: `src/app/agent/spokesperson/page.tsx`
- Modify: `src/app/agent/hotel-promo/page.tsx`
- Modify: `src/components/viral-video/ViralVideoWorkspace.tsx`

**Interfaces:**
- Consumes: `downloadGeneratedVideo` and `GeneratedDownloadError` from Task 3.
- Produces: direct MP4 saves from each live video generation result page.

- [ ] **Step 1: Write failing video page tests**

Assert every listed file invokes `downloadGeneratedVideo`, and spokesperson/hotel/viral-video no longer render result anchors labeled `下载 / 打开`.

- [ ] **Step 2: Run focused tests and confirm RED**

Run: `node --test tests/generated-media-download-regression.test.mjs`

Expected: FAIL until all result pages use the shared helper.

- [ ] **Step 3: Replace result anchors with stateful buttons**

Use each page's existing error/toast state and add only a local `downloading` boolean where needed:

```ts
async function handleVideoDownload() {
  if (!resultUrl || downloading) return;
  setDownloading(true);
  try {
    await downloadGeneratedVideo({ url: resultUrl, filename: `aivo-video-${Date.now()}.mp4` });
  } catch (downloadError) {
    setError(downloadError instanceof Error ? downloadError.message : "下载失败，请稍后重试");
  } finally {
    setDownloading(false);
  }
}
```

Buttons display `下载中…` while active and `下载` otherwise. They must not set `target="_blank"` or navigate away.

- [ ] **Step 4: Verify video and watermark tests**

Run: `node --test tests/generated-media-download-regression.test.mjs tests/watermark-regression.test.mjs tests/viral-video-remake-regression.test.mjs tests/spokesperson-background-regression.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit video page migration**

```bash
git add tests/generated-media-download-regression.test.mjs src/app/agent/inspiration/page.tsx src/app/agent/spokesperson/page.tsx src/app/agent/hotel-promo/page.tsx src/components/viral-video/ViralVideoWorkspace.tsx
git commit -m "fix: enable direct video result downloads"
```

---

### Task 6: End-to-End Verification

**Files:**
- Modify only if verification exposes a defect in files already listed above.

**Interfaces:**
- Consumes: all Tasks 1-5.
- Produces: evidence that downloads work and no unrelated behavior regressed.

- [ ] **Step 1: Run focused regression tests**

Run:

```bash
node --test tests/generated-media-download-regression.test.mjs tests/watermark-regression.test.mjs tests/viral-image-remake-regression.test.mjs tests/viral-video-remake-regression.test.mjs tests/spokesperson-background-regression.test.mjs
```

Expected: PASS.

- [ ] **Step 2: Run TypeScript and the full suite**

Run:

```bash
npx tsc --noEmit
npm test
```

Expected: no new TypeScript errors; full suite remains at or improves on the recorded baseline of 51 passing and 13 unrelated failures (12 clip-module/path assertions and one stale product-image toolbox-count assertion).

- [ ] **Step 3: Exercise real local attachment responses**

Start the app with `npm run dev`, generate or place a small image under `public/generated-local`, then use an authenticated browser session to download it from a result page. Verify:

- the browser saves rather than opens a new tab;
- response status is 200;
- `Content-Disposition` is attachment;
- the file is non-empty and opens correctly;
- the result-page button returns from “下载中…” to “下载”.

Repeat with a short generated video or a valid sealed `/api/m/...` video result.

- [ ] **Step 4: Review the final diff for scope and unrelated files**

Run:

```bash
git status --short
git diff --stat HEAD~5..HEAD
```

Confirm unrelated pre-existing modifications such as `src/app/api/ai-tool/viral-image/route.ts` and `src/lib/viral-video-provider.ts` were not staged by this work unless separately owned and reviewed.
