# Asset Video Preview Fit and Startup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make videos in 我的资产 → 视频创作 start promptly after an intentional play action and display their full source frame without crop.

**Architecture:** Keep the existing shared two-slot lazy-preview queue and existing media URLs. Change only `LazyVideoPreview`: it will use `object-fit: contain`, preserve the existing card background as letterbox space, and request playback as soon as the browser has a source instead of waiting for metadata. No generation, credit, download, provider, or export behavior changes.

**Tech Stack:** Next.js client component, React hooks, native HTML video, Node test runner.

## Global Constraints

- Modify only `src/app/agent/asset/page.tsx` and its dedicated regression test.
- Keep the two-concurrent-preview limit and interaction priority.
- Never regenerate media or add a model/API call for preview playback.
- Preserve the current download/export workflow unchanged.
- Preserve card navigation; video controls must not navigate away.

---

### Task 1: Preserve preview frame and request playback immediately

**Files:**
- Modify: `src/app/agent/asset/page.tsx:81-198`
- Modify: `tests/asset-video-preview-lazy-regression.test.mjs`

**Interfaces:**
- Consumes: `LazyVideoPreview({ src, label })`, `requestActivation(priority)` and the existing global two-slot preview queue.
- Produces: The same component API with complete-frame rendering and a direct user-initiated `HTMLVideoElement.play()` request.

- [x] **Step 1: Write the failing regression assertions**

```js
assert.match(lazyPreview, /objectFit: "contain"/);
assert.doesNotMatch(lazyPreview, /objectFit: "cover"/);
assert.match(lazyPreview, /setPlayRequested\(true\);[\s\S]*?requestActivation\(true\)/);
assert.match(lazyPreview, /if \(playRequested\) void video\.play\(\)\.catch/);
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/asset-video-preview-lazy-regression.test.mjs`

Expected: FAIL because the current preview crops with `objectFit: "cover"` and defers its play request until `loadedmetadata`.

- [x] **Step 3: Implement the minimal preview-only change**

```tsx
<video
  ...
  preload={playRequested ? "auto" : "metadata"}
  onLoadedMetadata={settleLoad}
  style={{ width: "100%", height: "100%", objectFit: "contain" }}
/>
```

Use an effect or a ref callback so that an explicit play-button action calls `video.play()` as soon as the `<video>` element exists. Do not add an endpoint call or alter `downloadGeneratedVideo`.

- [x] **Step 4: Run focused verification**

Run: `node --test tests/asset-video-preview-lazy-regression.test.mjs`

Expected: PASS with the previous queue/interaction assertions and the new fit/startup assertions.

- [x] **Step 5: Run type and production-build verification**

Run: `npx tsc --noEmit --pretty false && npm run build && git diff --check`

Expected: all commands exit 0.

- [x] **Step 6: Commit the scoped change**

```bash
git add src/app/agent/asset/page.tsx tests/asset-video-preview-lazy-regression.test.mjs docs/superpowers/plans/2026-07-27-asset-video-preview-fit-and-startup.md
git commit -m "fix: preserve asset video preview frames"
```
