# Absolute Video Media URLs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Return absolute same-origin proxy URLs from video status APIs without exposing provider media hosts.

**Architecture:** Keep `proxify()` as the privacy boundary that seals external provider URLs into `/api/m/<token>`. At the video-status and clip-status HTTP boundaries, use the existing request-aware public-origin helper to turn that safe proxy path into a fully qualified URL.

**Tech Stack:** Next.js route handlers, TypeScript, Node built-in test runner, existing `src/lib/media-proxy.ts` and `src/lib/public-url.ts` utilities.

## Global Constraints

- Keep original provider URLs private behind `/api/m/<token>`.
- Preserve direct FAL/object-storage persistence values in `generated_assets`.
- Derive absolute origin from configured public URL, forwarded headers, or the request URL through `publicBaseUrlFromHeaders`.
- Do not alter image, audio, or download endpoint behavior.

---

### Task 1: Lock the status URL contract with regression tests

**Files:**
- Create: `tests/video-media-absolute-url-regression.test.mjs`
- Test: `tests/video-media-absolute-url-regression.test.mjs`

**Interfaces:**
- Consumes: `proxify(url: string): string`, `publicBaseUrlFromHeaders(headers, requestUrl): string`, and `toPublicUrl(url, baseUrl): string`.
- Produces: source-level regression coverage requiring both video status routes to combine proxying and request-aware absolute URL construction.

- [ ] **Step 1: Write the failing test**

```js
test("video status APIs return absolute same-origin proxy URLs", async () => {
  const [videoStatus, clipStatus] = await Promise.all([
    read("src/app/api/video-status/route.ts"),
    read("src/app/api/clip-status/route.ts"),
  ]);

  for (const source of [videoStatus, clipStatus]) {
    assert.match(source, /publicBaseUrlFromHeaders/);
    assert.match(source, /toPublicUrl/);
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/video-media-absolute-url-regression.test.mjs`

Expected: FAIL because neither route imports the public URL helpers.

- [ ] **Step 3: Write minimal implementation**

```ts
const publicBaseUrl = publicBaseUrlFromHeaders(req.headers, req.url);
const publicProxyUrl = (url: string | null | undefined) =>
  toPublicUrl(proxify(url), publicBaseUrl);
```

Use `publicProxyUrl` for completed video, thumbnail, and chroma-key fields that
previously called `proxify` directly.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/video-media-absolute-url-regression.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tests/video-media-absolute-url-regression.test.mjs src/app/api/video-status/route.ts src/app/api/clip-status/route.ts
git commit -m "fix: return absolute video proxy urls"
```

### Task 2: Verify the affected video regression suite

**Files:**
- Test: `tests/video-media-absolute-url-regression.test.mjs`
- Test: `tests/clip-regression.test.mjs`
- Test: `tests/generated-media-download-regression.test.mjs`

**Interfaces:**
- Consumes: the completed status endpoint behavior from Task 1.
- Produces: passing coverage that confirms URL construction changes do not regress clipping or client video downloading.

- [ ] **Step 1: Run focused regression suite**

```bash
node --test \
  tests/video-media-absolute-url-regression.test.mjs \
  tests/clip-regression.test.mjs \
  tests/generated-media-download-regression.test.mjs
```

Expected: PASS with no failed tests.

- [ ] **Step 2: Run type checking**

```bash
npx tsc --noEmit
```

Expected: exit code 0.

- [ ] **Step 3: Commit any verification-only fixes if needed**

```bash
git add <only-files-needed-for-the-verification-fix>
git commit -m "test: cover absolute video media urls"
```
