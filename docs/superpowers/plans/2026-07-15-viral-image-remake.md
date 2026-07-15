# Viral Image Remake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a production-ready “爆款图片复刻” tool that uses one reference image as a visual blueprint, preserves the user's product identity from 1–5 product images, charges by output count, and saves every successful result to My Assets.

**Architecture:** A dedicated synchronous Next.js route validates and resolves uploaded media, applies the shared compliance guard, charges once with an idempotent submission reference, creates a pending `generated_assets` row, and calls the existing OpenAI multi-image edit helper. A focused domain module owns ratio mapping, cost calculation, and prompt boundaries; a client workspace owns upload, options, submission, result preview, and navigation.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, OpenAI Images through `src/lib/openai-image.ts`, PostgreSQL generated assets, Node test runner.

## Global Constraints

- Accept exactly one reference image and 1–5 product images.
- Generate 1–4 images per request; total cost is `IMAGE_COST * numImages` (currently 20算力 per image).
- The reference controls composition, lighting, color palette, and visual rhythm only; product images control shape, color, logo, label, packaging, and proportions.
- Do not reproduce a competitor's brand, logo, price, sales, certification, or unsupported advertising claim.
- Persist successful outputs as `kind: "image"` so they appear under My Assets > 图片创作.
- Charge before provider execution, refund on provider or persistence failure, and use `submissionId` as the idempotency anchor.
- Preserve existing viral-video functionality and the known baseline of 13 unrelated full-suite failures; this feature must not increase that count.

---

### Task 1: Domain Contract

**Files:**
- Create: `src/lib/viral-image-remake.ts`
- Create: `tests/viral-image-remake-regression.test.mjs`

**Interfaces:**
- Produces: `VIRAL_IMAGE_RATIOS`, `VIRAL_IMAGE_COUNTS`, `viralImageSize(ratio)`, `viralImageCost(numImages)`, and `buildViralImagePrompt(input)`.
- `buildViralImagePrompt` consumes `{ productBrief, ratio }` and returns a provider-ready English prompt with explicit reference/product role separation and copy/compliance constraints.

- [ ] **Step 1: Write the failing domain tests**

Add assertions that the helper file exports the accepted ratios/counts, maps portrait/landscape/square to OpenAI sizes, multiplies `IMAGE_COST`, and includes the exact role boundaries “IMAGE 1” and “IMAGES 2+” plus “do not copy competitor branding”.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: FAIL because `src/lib/viral-image-remake.ts` does not exist.

- [ ] **Step 3: Implement the domain helper**

Create a dependency-light module with these signatures:

```ts
export type ViralImageRatio = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
export function viralImageSize(ratio: ViralImageRatio): "1024x1024" | "1024x1536" | "1536x1024";
export function viralImageCost(numImages: number): number;
export function buildViralImagePrompt(input: { productBrief?: string; ratio: ViralImageRatio }): string;
```

The prompt must say that image 1 is inspiration only, images 2+ are the sole product identity source, output should be a fresh commercial composition, visible product text must stay faithful, and unsupported claims/text must not be invented.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: domain assertions PASS; route/page assertions added later may still fail.

- [ ] **Step 5: Commit the domain contract**

```bash
git add src/lib/viral-image-remake.ts tests/viral-image-remake-regression.test.mjs
git commit -m "feat: define viral image remake contract"
```

### Task 2: Generation Route, Charging, and Asset Persistence

**Files:**
- Create: `src/app/api/ai-tool/viral-image/route.ts`
- Modify: `tests/viral-image-remake-regression.test.mjs`

**Interfaces:**
- Consumes: domain helpers from Task 1, `editImagesMulti`, `chargeForGeneration`, `createPending`, `markDone`, `markFailed`, `resolveInput`, `isAllowedImageHost`, and `applyCompliance`.
- Produces: `POST /api/ai-tool/viral-image` accepting `{ referenceImageUrl, productImageUrls, productBrief, ratio, numImages, submissionId, rightsConfirmed }` and returning `{ imageUrls, assetId, cost, complianceIssues }`.

- [ ] **Step 1: Add failing route source-contract tests**

Assert the route validates one reference, 1–5 products, 1–4 outputs, approved ratios, rights confirmation, and a safe `submissionId`; resolves every media URL; calls compliance; charges with `ai-tool:viral-image`; creates a pending image asset before `editImagesMulti`; marks done on success; and marks failed plus refunds on failure.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: FAIL because the route is absent.

- [ ] **Step 3: Implement the route**

Use `submissionId` in a deterministic charge ref such as `viral-image:${submissionId}`. Resolve all proxied URLs before host validation. Call `applyCompliance` on `productBrief`; return 400 for blocked content and generate with the stripped safe text otherwise. Create the pending asset with provider `openai`, model `OPENAI_IMAGE_MODEL`, cost, charge metadata, context `viral-image`, and request id equal to the deterministic charge ref. Call `editImagesMulti` with `[referenceImageUrl, ...productImageUrls]`, mapped size, `n: numImages`, and `outputFormat: "png"`. Mark done before returning proxied URLs. On any post-charge failure, mark the asset failed when it exists, refund once, and pass the error through `safeErrorResponse`.

- [ ] **Step 4: Run focused tests and TypeScript**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: exit 0.

- [ ] **Step 5: Commit the backend**

```bash
git add src/app/api/ai-tool/viral-image/route.ts tests/viral-image-remake-regression.test.mjs
git commit -m "feat: generate and persist viral image remakes"
```

### Task 3: Viral Image Workspace

**Files:**
- Create: `src/components/viral-image/ViralImageWorkspace.tsx`
- Modify: `src/app/agent/aiTool/viral-image/page.tsx`
- Modify: `tests/viral-image-remake-regression.test.mjs`

**Interfaces:**
- Consumes: `/api/upload` for media and `/api/ai-tool/viral-image` for generation.
- Produces: a responsive, theme-aware two-column workspace with reference/product upload zones, controls, live cost, generation state, results, downloads, retry, and My Assets navigation.

- [ ] **Step 1: Add failing page/workspace tests**

Assert the placeholder copy is removed, the page renders `ViralImageWorkspace`, uploads use `/api/upload`, generation uses `/api/ai-tool/viral-image`, product input allows multiple images, controls expose all accepted ratios and 1–4 outputs, cost uses the domain helper, and the completed state links to `/agent/assets?tab=creation&type=image`.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: FAIL on missing workspace behavior.

- [ ] **Step 3: Implement the workspace**

Build a client component that:

```ts
type UploadMedia = { url: string; name: string; previewUrl: string };
```

Uploads the reference separately, uploads and caps products at five, revokes local previews when replaced/unmounted, accepts JPEG/PNG/WebP, sends a fresh `crypto.randomUUID()` per deliberate generation, disables submit until rights are confirmed, and renders provider errors (including 402 balance/needed) in Chinese. Keep the UI compact on desktop and stacked on mobile, use `useTheme()` tokens for dark/light contrast, and show a 1–4 result grid with download links.

- [ ] **Step 4: Run focused tests and TypeScript**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: exit 0.

- [ ] **Step 5: Commit the workspace**

```bash
git add src/components/viral-image/ViralImageWorkspace.tsx src/app/agent/aiTool/viral-image/page.tsx tests/viral-image-remake-regression.test.mjs
git commit -m "feat: add viral image remake workspace"
```

### Task 4: Toolbox Discovery and End-to-End Verification

**Files:**
- Modify: `src/app/agent/aiTool/page.tsx`
- Modify: `tests/viral-image-remake-regression.test.mjs`

**Interfaces:**
- Consumes: `/agent/aiTool/viral-image` from Task 3.
- Produces: a visible New “爆款图片复刻” card in AI Toolbox without changing viral-video routing.

- [ ] **Step 1: Add a failing toolbox discovery test**

Assert the toolbox source contains `爆款图片复刻`, `/agent/aiTool/viral-image`, a dedicated card class, and retains `爆款视频复刻` with `/agent/aiTool/viral-video`.

- [ ] **Step 2: Run focused test and verify RED**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: FAIL because the new toolbox card is absent.

- [ ] **Step 3: Add the card and theme-safe hover styling**

Insert the image-remake card before the video-remake card and include its class in base transitions, scan hover, overlay hover, reduced-motion rules, and a distinct warm coral/gold hover treatment.

- [ ] **Step 4: Run automated verification**

Run: `node --test tests/viral-image-remake-regression.test.mjs`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: exit 0.

Run: `npm test`

Expected: this new test passes and the known unrelated failure count remains 13, with no new viral-image failures.

- [ ] **Step 5: Run local browser verification**

Open `http://localhost:3000/agent/aiTool`, confirm both viral cards are visible, open `/agent/aiTool/viral-image`, verify desktop and mobile layouts, upload safe sample files, and verify the submit/cost state. If provider credentials and safe test media are available, run one image and confirm the result plus `/agent/assets?tab=creation&type=image`; otherwise verify through the focused route tests without consuming production credits.

- [ ] **Step 6: Commit discovery and verification fixes**

```bash
git add src/app/agent/aiTool/page.tsx tests/viral-image-remake-regression.test.mjs
git commit -m "feat: expose viral image remake in toolbox"
```
