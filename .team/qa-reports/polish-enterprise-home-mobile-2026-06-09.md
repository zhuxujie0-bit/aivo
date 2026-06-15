# Polish QA: enterprise-home-mobile
Date: 2026-06-09
Branch: polish/enterprise-home-mobile
Commit: dfde6da
Verdict: PASS

Server: `npm run start` (prod build) on http://localhost:3000 — pid 92672, left running for Winston.
Note: Initial `npm run dev` (Turbopack) crashed with stale `.next/dev/.../middleware-manifest.json` from a prior `next-server` process. Followed the brief's fallback: `rm -rf .next && npm run build && npm run start`. Build succeeded, prod server healthy.

## Mobile 393×852 (iPhone 14 Pro)

### Horizontal scroll check
- `document.documentElement.scrollWidth`: **393 px** (matches viewport)
- `body.scrollWidth`: 389 px
- Sections 0 (hero) and 5 (Final CTA) have inner scrollWidth > clientWidth, but both have `overflowX: hidden` so they do NOT push page width. Page-level overflow: none.

### Hero pill-strip
- 9 tabs found: 商品主图 · 详情页生成 · 短视频创作 · 多语言翻译 · AI 工具集 · 内容复用(SOON) · 内容分析 · 社媒分析 · 数据管理
- `.hero-tab-strip-wrap` wrapper rendered, `position: relative`
- `.hero-tab-strip-fade` overlay rendered, `display: block`, `width: 56px`, `background: linear-gradient(90deg, rgba(20,20,38,0) 0%, rgba(20,20,38,0.95) 80%)`
- `scroll-snap-type: x mandatory` on the strip
- First button computed: `flex-shrink: 0`, `scroll-snap-align: start`
- Scroll left = 0..601px (601 = scrollWidth − clientWidth). Scrolled to 601: last tab "数据管理" fully visible inside viewport.

### ToolkitMockup grid (`AI 工具集` tab)
- `.toolkit-grid` grid-template-columns: `145.164px 145.164px` (2 columns confirmed)
- 8 cells, cell size ~145×104 (aspect-ratio `1.4 / 1`)
- Label font-size 11px, `white-space: nowrap` — `局部重绘`, `场景替换`, `商品换色` all render on one line
- Screenshot: `mobile-toolkit-grid.png` — clean 2×4 grid, no broken vertical text

### SocialAnalysisMockup pills (`社媒分析` tab)
- 4 pills in source, only 2 visible (display:none on pills 3–4): `小红书`, `抖音`
- `.social-header-time` font-size 9.5px reads `更新于 12 秒前`
- Strip computed `flex-wrap: nowrap`, `overflow-x: hidden`
- No vertical character stacking. Screenshot: `mobile-social-pills.png` — strip reads `扫描中 · 小红书 · 抖音 · 更新于 12 秒前` exactly as spec promised

### Nav backdrop (scrolled state)
- `.enterprise-nav-mobile` computed: `position: fixed`, `z-index: 100`, `height: 60.5px`
- `background: rgba(6, 6, 18, 0.78)` (matches spec)
- `backdrop-filter: blur(16px) saturate(1.4)` (matches spec)
- `border-bottom: rgba(255,255,255,0.06) 1px solid`
- `.nav-cta` computed `padding: 8px 16px`, `font-size: 13px` (matches spec)
- Mid-page screenshot (`mobile-393-mid.png`) confirms backdrop visibly blurs content below — eyebrow titles remain readable through the bar.

### Footer tap targets
- 16 `.enterprise-footer-link` anchors detected
- Each computed: `min-height: 32px`, `padding: 6px 0`, actual rendered height 32.25px, line-height 20.25px
- All ≥ spec floor (32px). WCAG 44×44 not fully met (height 32 not 44) but spec explicitly aimed at 32–36 — accepted as spec-compliant.

### ProductShowcase rows
- 3 rows render on mobile, all stacked single-column
- All 4 images loaded (`naturalWidth > 0`, `complete: true`): v1-showcase-studio-raw, v1-showcase-studio-final, v1-showcase-video-preview, v2-detail-garment
- No overflow, row gap tightened (showcase-rows gap rule from spec applied)

## Mobile 375×667 (iPhone SE)
- `documentElement.scrollWidth`: 375 px (no horizontal overflow)
- Hero fade overlay: `display: block` (visible)
- Nav backdrop: `rgba(6,6,18,0.78)` (mobile rule still applies — `max-width: 640px`)
- Nav height: 60.5px
- All 9 hero tabs still horizontally scrollable
- No layout breakage visible

## Desktop 1440×900 (regression)
- `documentElement.scrollWidth`: 1440 px (no horizontal scroll)
- Hero tab strip: `scrollWidth = clientWidth = 1025` — all 9 tabs fit in one row, no scrolling needed
- Hero fade overlay: `display: none` (correctly hidden above 720px breakpoint)
- ToolkitMockup grid: 4 columns (4 × 118px) — original desktop layout preserved
- SocialAnalysisMockup: all 4 platform pills visible (小红书, 抖音, TikTok, 微博)
- Center nav menu: `display: flex` (renders normally)
- Nav backdrop: transparent (mobile-only rule, correctly scoped to `max-width: 640px`)
- Screenshot: `desktop-1440-toolkit.png` — no regressions detected

## Console
- errors: 0 (after navigation; initial favicon 404 from first-load is benign and is gone after the prod server bootstrapped)
- warnings: 0
- network non-static failures: 0

## Type check
- `npx tsc --noEmit`: clean (no errors)

## Screenshots
- `mobile-393-hero.png` — initial hero at 393 (taken against stale next-server, retained for reference)
- `mobile-393-mid.png` — mid-page showing nav backdrop over content
- `mobile-toolkit-grid.png` — 2-col toolkit grid on 393
- `mobile-social-pills.png` — social header with 2 visible pills on 393
- `desktop-1440-toolkit.png` — desktop regression check, all 9 tabs + 4-col grid

## Issues Found

### Critical
None.

### Medium
None.

### Minor
1. **Initial favicon 404** on first load (`GET /favicon.ico 404`). Pre-existing on `main`, not introduced by this branch. Not worth blocking ship.

## Recommendation
[x] Ready to merge
[ ] Send back to devs
[ ] Escalate to Winston

All 5 spec fixes verified shipped and behaving as designed. Desktop layout unchanged. Mobile breakpoints (640/720) trigger exactly as spec'd. No regressions, no console errors, no broken images, no overflow.
