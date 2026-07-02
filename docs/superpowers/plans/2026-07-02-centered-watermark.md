# Centered Watermark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render a larger centered `AIVO` watermark on all forced image/video exports for non-plan users and remove the export watermark toggle from the UI.

**Architecture:** Keep entitlement on the server with the existing `userHasPaidPlan` gate and change only the watermark presentation and UI plumbing. The shared helper owns centered placement for image/video burn-in, while the export/download routes keep forcing watermark behavior for non-plan users.

**Tech Stack:** Next.js route handlers, React client UI, sharp, ffmpeg, Node test runner

---

### Task 1: Lock the new behavior with failing regression tests

**Files:**
- Modify: `tests/watermark-regression.test.mjs`

- [ ] **Step 1: Write the failing tests**

Add assertions for:
- no `exportWatermark` UI toggle state
- no `添加 ENGINTEL 水印` export label
- centered watermark placement markers in `src/lib/watermark.ts`

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL because the current code still uses bottom-right placement and still renders the export watermark toggle.

### Task 2: Implement the centered forced watermark

**Files:**
- Modify: `src/lib/watermark.ts`
- Modify: `src/app/agent/inspiration/page.tsx`

- [ ] **Step 1: Update watermark helper placement and styling**

Make the image and video helper render a larger, darker `AIVO` mark centered in the frame instead of bottom-right.

- [ ] **Step 2: Remove export watermark toggle UI/state**

Delete the `exportWatermark` state and the modal control so export behavior is fully automatic.

- [ ] **Step 3: Keep server entitlement wiring intact**

Ensure the existing `userHasPaidPlan` checks in download/export routes remain unchanged.

### Task 3: Verify with tests and media smoke test

**Files:**
- No source changes expected

- [ ] **Step 1: Run regression tests**

Run: `npm test`
Expected: PASS

- [ ] **Step 2: Run image/video smoke test**

Use synthetic media, run through the helper, and confirm the centered watermark is visibly burned into both outputs.

- [ ] **Step 3: Sanity-check TypeScript**

Run: `npx tsc --noEmit`
Expected: no new watermark-related failures; existing unrelated failures may remain.
