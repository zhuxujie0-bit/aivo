# Aivoya Four-Card Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the /official product entry show four readable desktop cards, centered Aivoya branding, and copy that matches the four-product layout.

**Architecture:** Keep Aivoya as a homepage-only product object and preserve the existing generic card renderer. Add a product-section-specific container modifier so the global 1200px content width remains unchanged elsewhere. Replace only the Aivoya raster logo asset and use its existing image tile with explicit centered cropping.

**Tech Stack:** Next.js App Router, React/TypeScript, scoped CSS, Node built-in test runner.

## Global Constraints

- Keep product order Aivoya, AIGC & 数字人, 宸域 AI-GEO, Synix.
- Use the user-provided square compass image as the Aivoya asset.
- At desktop widths use four equal cards without clipping; below 1260px use two columns and below 900px preserve the existing single-column behavior.
- Do not change other product URLs, lower Aivoya 02 solution content, CMS data structures, or the Aivoya standalone app.

---

### Task 1: Lock the desktop layout and copy with a regression test

**Files:**
- Modify: `tests/official-aivoya-product-entry.test.mjs`
- Modify: `src/app/official/page.tsx`
- Modify: `src/app/official/site.css`

**Interfaces:**
- Consumes: the homepage-only `aivoyaProduct` and `productEntries` in `src/app/official/page.tsx`.
- Produces: a `.products-container` modifier with a 1600px maximum desktop width and a static four-product heading/subheading rendered by `OfficialPage`.

- [ ] **Step 1: Write the failing test**

```js
test("official products use the approved wide four-card layout and four-product copy", () => {
  assert.match(page, /const productHeading = "四大AI引擎，全链路赋能"/);
  assert.match(page, /const productSubheading = "从企业大脑到内容生产，四大引擎覆盖企业 AI 落地全链路"/);
  assert.match(page, /className="container products-container"/);
  assert.match(css, /\.official-root \.products-container\s*\{[^}]*max-width:\s*1600px;/s);
  assert.match(css, /@media \(max-width:\s*1259px\)\s*\{[\s\S]*?\.official-root \.product-cards-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*1fr\)/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/official-aivoya-product-entry.test.mjs`

Expected: FAIL because the product heading, container modifier, and 1259px two-column breakpoint do not exist.

- [ ] **Step 3: Write minimal implementation**

```tsx
const productHeading = "四大AI引擎，全链路赋能";
const productSubheading = "从企业大脑到内容生产，四大引擎覆盖企业 AI 落地全链路";

<div className="container products-container">
  <h2>{productHeading}</h2>
  <p>{productSubheading}</p>
```

```css
.official-root .products-container { max-width: 1600px; }
@media (max-width: 1259px) {
  .official-root .product-cards-grid { grid-template-columns: repeat(2, 1fr); }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/official-aivoya-product-entry.test.mjs`

Expected: PASS with all Aivoya product-entry assertions green.

- [ ] **Step 5: Commit**

```bash
git add src/app/official/page.tsx src/app/official/site.css tests/official-aivoya-product-entry.test.mjs
git commit -m "fix(official): widen Aivoya product cards"
```

### Task 2: Replace and center the approved Aivoya compass mark

**Files:**
- Modify: `public/solutions/aivoya-compass-logo.png`
- Modify: `src/app/official/site.css`
- Modify: `tests/official-aivoya-product-entry.test.mjs`

**Interfaces:**
- Consumes: the user-provided square reference image at `/var/folders/xp/ryx0_m3907g8j1rd2yy8ndn00000gn/T/TemporaryItems/NSIRD_screencaptureui_e4pa0h/截屏2026-07-29 10.33.17.png`.
- Produces: the same public asset path used by the Aivoya card, with explicit centered image fitting in its existing square tile.

- [ ] **Step 1: Write the failing test**

```js
test("Aivoya compass mark stays centered in its square product tile", () => {
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-img\s*\{[^}]*object-fit:\s*cover;[^}]*object-position:\s*center;/s);
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-icon\s*\{[^}]*overflow:\s*hidden;/s);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/official-aivoya-product-entry.test.mjs`

Expected: FAIL because the Aivoya-specific image centering and tile clipping declarations do not exist.

- [ ] **Step 3: Write minimal implementation**

```css
.official-root .product-entry-card.aivoya .card-logo-icon {
  overflow: hidden;
}
.official-root .product-entry-card.aivoya .card-logo-img {
  object-fit: cover;
  object-position: center;
}
```

Copy the approved square reference image to `public/solutions/aivoya-compass-logo.png` with mode 0644.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/official-aivoya-product-entry.test.mjs`

Expected: PASS with all Aivoya product-entry assertions green.

- [ ] **Step 5: Commit**

```bash
git add public/solutions/aivoya-compass-logo.png src/app/official/site.css tests/official-aivoya-product-entry.test.mjs
git commit -m "fix(official): center Aivoya compass mark"
```

### Task 3: Verify the approved desktop and mobile presentation

**Files:**
- Verify: `src/app/official/page.tsx`
- Verify: `src/app/official/site.css`
- Verify: `tests/official-aivoya-product-entry.test.mjs`

**Interfaces:**
- Consumes: the widened desktop grid from Task 1 and centered image asset from Task 2.
- Produces: evidence that the local /official page has four full desktop cards and no mobile horizontal overflow.

- [ ] **Step 1: Run the focused regression tests**

Run: `node --test tests/official-aivoya-product-entry.test.mjs tests/official-nav-layout.test.mjs`

Expected: PASS with zero failures.

- [ ] **Step 2: Run the production build**

Run: `npm run build`

Expected: exit code 0 and Next.js reports a successful optimized production build.

- [ ] **Step 3: Capture visual verification**

Open the local /official page at 2048px width and confirm:

```js
{
  titles: ["Aivoya", "AIGC & 数字人", "宸域 AI-GEO", "Synix"],
  gridColumns: "four equal columns",
  horizontalOverflow: false
}
```

Then repeat at 390px width and confirm one product column with no horizontal overflow.

- [ ] **Step 4: Commit verification-only follow-up if needed**

If visual verification requires no source edits, do not create another commit. If it reveals a scoped defect, write a failing regression assertion first and repeat the applicable task.
