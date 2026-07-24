# Spokesperson History And Asset Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore completed spokesperson jobs as completed results without a new render, and load asset video previews only when the user needs them.

**Architecture:** The spokesperson wizard keeps the server-saved job as the source of truth. The asset grid owns a small, client-side preview scheduler so cards can request existing video metadata lazily without provider calls. The two surfaces are independent and may be implemented in parallel.

**Tech Stack:** Next.js client components, TypeScript, Node test runner, existing generated-media URLs.

## Global Constraints

- Do not call `/api/generate-video`, a provider endpoint, or a credit endpoint when opening history, changing steps, hovering, focusing, or previewing an existing video.
- Only the confirmed render submission path may start a new job.
- Preserve restoration polling for a genuinely pending job.
- Do not generate, transcode, or charge for historical preview thumbnails.
- Use no new dependencies.
- Stage and commit only files changed by these two tasks; never stage `node_modules`.

---

### Task 1: Restore completed spokesperson jobs as completed

**Files:**
- Modify: `src/app/agent/spokesperson/page.tsx`
- Create or modify: `tests/spokesperson-history-resume-regression.test.mjs`

**Interfaces:**
- Consumes: `GET /api/spokesperson/jobs`, whose job includes `outputs.resultUrl`, rendering status, and stored outputs.
- Produces: a completed job always renders step 6; a pending render remains eligible for `startPolling`.

- [ ] **Step 1: Write the failing test**

Add assertions that the page treats a saved `outputs.resultUrl` as a terminal result, that the stepper cannot navigate a completed result back to the generating step, and that only the confirmed render action references `/api/generate-video`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/spokesperson-history-resume-regression.test.mjs`

Expected: FAIL because completed results can still jump to step 5.

- [ ] **Step 3: Write minimal implementation**

Introduce a completed-result predicate from the restored result URL. Pass it to the stepper and prevent its step-5 action after completion; retain step-6 completion UI. Keep `startPolling(...)` reachable only for jobs that have no saved result URL and are genuinely rendering. Keep `handleRender` as the only generation submission path.

- [ ] **Step 4: Run tests to verify it passes**

Run: `node --test tests/spokesperson-history-resume-regression.test.mjs tests/lipsync-duration-fit-regression.test.mjs`

Expected: PASS with zero failures.

- [ ] **Step 5: Commit**

Run: `git add src/app/agent/spokesperson/page.tsx tests/spokesperson-history-resume-regression.test.mjs && git commit -m "fix: restore completed spokesperson results"`

### Task 2: Defer and prioritize asset-video previews

**Files:**
- Modify: `src/app/agent/asset/page.tsx`
- Create or modify: `tests/asset-video-preview-lazy-regression.test.mjs`

**Interfaces:**
- Consumes: existing `Generation.video_url` and legacy/project video URLs.
- Produces: an in-page preview component that receives `{ src, label }`, has no video `src` before scheduled activation, and promotes hover/focus/click requests ahead of passive visible-card work.

- [ ] **Step 1: Write the failing test**

Add assertions that video grid cards use the shared lazy preview component, that initial card rendering does not use a direct `<video src={mediaUrl}>`, and that the component schedules viewport candidates with concurrency two while hover/focus/click activates priority loading.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/asset-video-preview-lazy-regression.test.mjs`

Expected: FAIL because every asset card currently mounts its own video URL.

- [ ] **Step 3: Write minimal implementation**

Replace direct video card markup with a shared lazy preview component in the same file. Use `IntersectionObserver` with a near-viewport margin for passive scheduling. Maintain a two-request cap and move hover, keyboard focus, and click cards to the front. Render a neutral placeholder plus play affordance while inactive. Mount the real video with `preload="metadata"` only after activation; playback begins only from the explicit play control.

- [ ] **Step 4: Run tests to verify it passes**

Run: `node --test tests/asset-video-preview-lazy-regression.test.mjs tests/asset-creation-entry-regression.test.mjs`

Expected: lazy-preview test PASS. If the existing asset-entry test remains red, record it as an unrelated known baseline assertion; do not change its behavior in this task.

- [ ] **Step 5: Commit**

Run: `git add src/app/agent/asset/page.tsx tests/asset-video-preview-lazy-regression.test.mjs && git commit -m "perf: lazily load asset video previews"`
