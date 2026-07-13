# Geoveris Pricing And Login Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect the six primary Geoveris CTAs to the production AI-GEO login and replace placeholder pricing with the approved basic, standard, and flagship annual packages.

**Architecture:** Keep the landing page as the existing single static HTML asset. Add a focused Node regression test that reads the shipped HTML, then make the smallest markup-only change to links, CTA labels, and the three pricing cards.

**Tech Stack:** Static HTML/CSS/JavaScript, Node.js built-in test runner, Next.js 16 repository checks.

## Global Constraints

- Login URL: `https://aigeo.szyqai.com/login?next=/ai-search-dashboard`
- Only the six primary actions listed in the design spec become live login links; footer login links remain unchanged.
- Packages are `基础版 12980元/年`, `标准版 19980元/年`, and `旗舰版 29980元/年`.
- Standard remains the visually featured `最受欢迎` package.
- Authoritative media source limits are `5000条`, `10000条`, and `20000条`.
- GEO report term limits are `不少于2000词`, `不少于4000词`, and `不少于8000词`.
- Existing brand colors, layout, typography, and coming-soon behavior for unrelated links remain unchanged.

---

### Task 1: Live CTAs And Quotation-Based Pricing

**Files:**
- Create: `tests/geoveris-pricing-links.test.mjs`
- Modify: `public/chenyu-geo.html:164-354`

**Interfaces:**
- Consumes: the static Geoveris page at `public/chenyu-geo.html`
- Produces: six external login anchors and exactly three quotation-backed pricing cards

- [ ] **Step 1: Write the failing regression test**

Create a Node test that loads `public/chenyu-geo.html`, locates anchors by their final visible labels, and asserts each has the exact login URL, `target="_blank"`, `rel="noopener noreferrer"`, and no `data-coming-soon`. In the pricing section, assert the three package names, prices, annual durations, source limits, and report-term limits, and assert that `商家版`, `企业版`, `代理 / OEM`, and `敬请期待` are absent.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/geoveris-pricing-links.test.mjs`

Expected: FAIL because the existing top/hero/package/closing anchors still use `javascript:void(0)` and the pricing section still contains placeholder packages.

- [ ] **Step 3: Implement the six links and three pricing cards**

In `public/chenyu-geo.html`:

- Point `进入控制台 →`, `立即开始优化`, `选择基础版`, `选择标准版`, `选择旗舰版`, and `立即进入平台 →` to the exact login URL.
- Remove `data-coming-soon` from those six anchors only.
- Add `target="_blank" rel="noopener noreferrer"` to those six anchors.
- Replace the placeholder pricing cards with the approved annual prices and quantitative differentiators.
- Use the shared capabilities from the quotation as supporting bullets without inventing package-exclusive features.

- [ ] **Step 4: Run focused and full verification**

Run:

```bash
node --test tests/geoveris-pricing-links.test.mjs
npm test
npx tsc --noEmit
npm run build
```

Expected: all commands exit `0`, with the focused regression test and all existing tests passing.

- [ ] **Step 5: Browser smoke test**

Start the production build locally, inspect desktop `1440x1000` and mobile `390x844`, confirm the three pricing cards do not clip or overlap, and verify the top control button resolves to the exact requested login URL.

- [ ] **Step 6: Commit the implementation**

```bash
git add public/chenyu-geo.html tests/geoveris-pricing-links.test.mjs
git commit -m "feat: link geoveris pricing to ai search login"
```

