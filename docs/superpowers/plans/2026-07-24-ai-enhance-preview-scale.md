# AI Enhance Preview Scale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce the AI-enhance result preview without changing the generated or downloaded image.

**Architecture:** Keep the existing result canvas and result URL flow. Apply responsive maximum width and height limits only to the result `<img>`, with the current contain behavior preserving its aspect ratio.

**Tech Stack:** Next.js, React, TypeScript, Node.js test runner

## Global Constraints

- Desktop preview limit: 75% of the result canvas.
- Mobile preview limit: 90% of the result canvas.
- Keep the original generated image URL for downloads.
- Do not change AI providers, APIs, generation behavior, or asset persistence.

---

### Task 1: Responsive result preview

**Files:**
- Modify: `src/app/agent/aiTool/upscale/page.tsx:247`
- Create: `tests/ai-enhance-preview-scale-regression.test.mjs`

**Interfaces:**
- Consumes: existing `isMobile`, `result`, and `downloadGeneratedImage`
- Produces: responsive result preview limits with unchanged download behavior

- [x] **Step 1: Write the failing regression test**

```js
test("AI enhance result preview is bounded without reducing downloads", () => {
  assert.match(page, /maxWidth:\s*isMobile \? "90%" : "75%"/);
  assert.match(page, /maxHeight:\s*isMobile \? "90%" : "75%"/);
  assert.match(page, /objectFit:\s*"contain"/);
  assert.match(page, /downloadGeneratedImage\(\{\s*url:\s*result/);
});
```

- [x] **Step 2: Verify the test fails before implementation**

Run: `node --test tests/ai-enhance-preview-scale-regression.test.mjs`

Expected: FAIL because the current result image still uses `maxWidth: "100%"`.

- [x] **Step 3: Add the responsive preview limits**

```tsx
style={{
  maxWidth: isMobile ? "90%" : "75%",
  maxHeight: isMobile ? "90%" : "75%",
  objectFit: "contain",
  borderRadius: 8,
  boxShadow: "0 8px 48px rgba(0,0,0,0.6)",
}}
```

- [x] **Step 4: Verify the regression, typecheck, and production build**

Run:

```bash
node --test tests/ai-enhance-preview-scale-regression.test.mjs
npx tsc --noEmit
npm run build
```

Expected: all commands exit successfully.

- [ ] **Step 5: Commit and push directly to main**

```bash
git add docs/superpowers/specs/2026-07-24-ai-enhance-preview-scale-design.md \
  docs/superpowers/plans/2026-07-24-ai-enhance-preview-scale.md \
  tests/ai-enhance-preview-scale-regression.test.mjs \
  src/app/agent/aiTool/upscale/page.tsx
git commit -m "fix: bound AI enhance result preview"
git push origin HEAD:main
```
