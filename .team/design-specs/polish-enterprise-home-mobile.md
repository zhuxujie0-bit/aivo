# Polish brief — Enterprise homepage mobile pass

**Target:** `https://szyqai.com` at iPhone 14 Pro **393×852**, gracefully handle 375×667 and 430×932.
**Scope:** Additive responsive-CSS only. No palette/font changes, no section removals.
**Owner to implement:** `@frontend-dev`
**Audit date:** 2026-06-09
**Screenshots:** `.team/design-specs/screenshots-mobile/01-…21-…png`

Brand lock (must respect every edit):
- bg `#060612` (deeper) / `#0d0d1a` (landing) | sidebar `#111118` | cards `#1a1a2e`
- purple `#6B4EFF` | purpleSoft `#9B6BFF` | purpleGradient `linear-gradient(135deg, #6B4EFF, #9B6BFF)`
- text white / `rgba(255,255,255,0.72|0.5|0.32)`
- typography Noto Sans SC — DO NOT TOUCH

---

## TL;DR — Top 5 issues

| # | Section | Severity | Issue |
|---|---------|----------|-------|
| 1 | Hero — `hero-tab-strip` | HIGH | 9 hero pill tabs but only 2 visible at 393px. Strip scrolls horizontally yet shows zero scroll affordance — users never discover tabs 3–9. |
| 2 | Hero — `ToolkitMockup` (`tab=toolkit`) | HIGH | 4-column tool grid renders ~50px-wide cells inside MockupFrame at 393px → Chinese labels wrap to 1 character per line, looks broken. (`screenshot 16`) |
| 3 | Hero — `SocialAnalysisMockup` (`tab=social-analyze`) | MED | Header strip stuffs `扫描中` + 4 platform pills + timestamp into ~245px → pills compress, labels wrap vertically. (`screenshot 18`) |
| 4 | Nav — fixed `预约演示` pill | MED | Top-right CTA sits at z-index 100 over all content. Eats every section eyebrow it crosses (e.g. `已支持的电商平台`, `卖家真实反馈`, footer's `SZYQ Studio`). Visible covering in `screenshots 04, 10, 11, 14`. |
| 5 | Footer — link rows | LOW-MED | Every footer link is `<a>` height 17px. Below WCAG 44×44 touch-target floor. Fingers will mis-tap. |

---

## Section-by-section findings + fixes

### 1. `Nav.tsx` — fixed header obscures section eyebrows

**Files:** `src/components/enterprise/Nav.tsx`

**Finding.** `<motion.nav>` is `position: fixed; zIndex: 100` with `padding: 16px 24px` (≈ 64px tall when scrolled). It correctly hides the desktop menu under `@media (max-width: 880px)` via `.enterprise-nav-center`. The logo + `预约演示` pill still render, but the **purple gradient pill in the top-right is opaque and floats above every below-the-fold eyebrow** as the user scrolls. Visible covering in screenshots 04 (showcase row-2 title), 10 (`已支持的电商平台`), 11 (`小红书` tile label), 14 (`SZYQ Studio` footer link).

There's no clean way to push every section's top padding to `64px+` without redesigning structure. Instead — **shrink the nav slightly on mobile + ensure its blurred backdrop is always on** so the eclipsed text is at least legible behind it.

**Fix.** Add a mobile media query inside Nav's `<style>` block (currently only contains the `.enterprise-nav-center { display:none }` rule):

`src/components/enterprise/Nav.tsx` lines 125–129

```diff
      <style>{`
        @media (max-width: 880px) {
          .enterprise-nav-center { display: none !important; }
        }
+       @media (max-width: 640px) {
+         /* Always show blurred backdrop on mobile so content underneath stays legible */
+         .enterprise-nav-mobile {
+           background: rgba(6,6,18,0.78) !important;
+           backdrop-filter: blur(16px) saturate(140%) !important;
+           -webkit-backdrop-filter: blur(16px) saturate(140%) !important;
+           border-bottom: 1px solid rgba(255,255,255,0.06) !important;
+         }
+         .enterprise-nav-mobile > div { padding: 12px 16px !important; }
+         .enterprise-nav-mobile .nav-cta { padding: 8px 16px !important; font-size: 13px !important; }
+       }
      `}</style>
```

And add the className `enterprise-nav-mobile` to the `<motion.nav>` (line 18) and `nav-cta` to the `<motion.button>` (line 104). No JS state changes.

**Outcome.** Nav stays 56px tall on mobile (instead of 64), has a permanent dark-blur backdrop so eyebrows and titles below remain readable through it.

---

### 2. `Hero.tsx` — `hero-tab-strip` horizontal-scroll discovery

**Files:** `src/components/enterprise/Hero.tsx` (lines 180–258)

**Finding.** `HERO_TABS` contains **9 tabs**. At 393px the strip is `max-width:100%; overflow-x:auto` so it IS scrollable, but visually only the first 2 fit. No scroll indicator, no fade edge, no scroll-snap — users assume `商品主图` + `详情页生成` are the only modes.

**Fix.** Two additive layers — (a) a right-edge fade gradient that signals "more →", (b) scroll-snap + scroll-padding so each tab lands cleanly.

`src/components/enterprise/Hero.tsx` lines 180–248 — wrap the existing `<div role="tablist">` in a positioned container, and append rules to the `<style>` block at line 252:

```diff
-        <motion.div ... style={{ marginTop: 36, display: "flex", justifyContent: "center" }}>
-          <div role="tablist" style={{ ... maxWidth: "100%", overflowX: "auto" }} className="hero-tab-strip">
+        <motion.div ... style={{ marginTop: 36, display: "flex", justifyContent: "center" }}>
+          <div className="hero-tab-strip-wrap" style={{ position: "relative", maxWidth: "100%" }}>
+          <div role="tablist" style={{ ... maxWidth: "100%", overflowX: "auto", scrollSnapType: "x mandatory", scrollPaddingLeft: 8 }} className="hero-tab-strip">
             {HERO_TABS.map(...)
+              // add to button style: scrollSnapAlign: "start", flexShrink: 0,
             }
           </div>
+          {/* Right-edge fade hint */}
+          <div aria-hidden className="hero-tab-strip-fade" />
+          </div>
        </motion.div>

       <style>{`
         .hero-tab-strip::-webkit-scrollbar { display: none; }
         .hero-tab-strip { scrollbar-width: none; -ms-overflow-style: none; }
+        .hero-tab-strip-wrap { position: relative; }
+        .hero-tab-strip-fade {
+          position: absolute; top: 0; right: 0; bottom: 0; width: 56px;
+          pointer-events: none;
+          background: linear-gradient(90deg, rgba(20,20,38,0) 0%, rgba(20,20,38,0.95) 80%);
+          border-radius: 0 999px 999px 0;
+          display: none;
+        }
         @media (max-width: 720px) {
           .hero-tab-strip button { padding: 9px 14px !important; font-size: 12px !important; }
+          .hero-tab-strip-fade { display: block; }
+        }
+        @media (max-width: 480px) {
+          /* Tighter on small phones — give 2.5 tabs visible so the cut-off pill teases scroll */
+          .hero-tab-strip button { padding: 8px 12px !important; font-size: 11.5px !important; gap: 5px !important; }
         }
       `}</style>
```

The two buttons inside the loop also need `flexShrink: 0` so they never compress. Add to the button `style` object (line 205):

```diff
   style={{
     position: "relative",
     display: "inline-flex",
+    flexShrink: 0,
+    scrollSnapAlign: "start",
     alignItems: "center",
     gap: 6,
     padding: "9px 14px",
```

**Outcome.** Right edge fades to dark on mobile — universally understood "scroll for more" affordance. Tabs snap when flicked. No layout change above 720px.

---

### 3. `Hero.tsx` — `ToolkitMockup` 4-col grid cramped on mobile

**Files:** `src/components/enterprise/Hero.tsx` (lines 1397–1497)

**Finding.** 4-column 1:1 grid inside MockupFrame. At 393px, each tile is ~50×50 with 10px padding → label area ~30px → 4-char Chinese labels (`局部重绘`, `场景替换`) wrap to 1 char per line (`screenshot 16`). Looks like a broken prototype.

**Fix.** Drop to 2 columns on phones via media query keyed off a class. Add class `toolkit-grid` to the existing grid div (line 1448 area), then media rule:

`src/components/enterprise/Hero.tsx` line 1437 — add className to grid + style block at end of `ToolkitMockup` (before closing `</MockupFrame>`):

```diff
       <div
+        className="toolkit-grid"
         style={{
           position: "absolute",
           top: "18%",
           left: "10%",
           right: "20%",
           maxHeight: "66%",
           display: "grid",
           gridTemplateColumns: "repeat(4, 1fr)",
           gap: 10,
         }}
       >
         {tools.map(...)}
       </div>
+      <style>{`
+        @media (max-width: 640px) {
+          .toolkit-grid {
+            grid-template-columns: repeat(2, 1fr) !important;
+            gap: 8px !important;
+            top: 22% !important;
+            left: 6% !important;
+            right: 6% !important;
+            max-height: 70% !important;
+          }
+          .toolkit-grid > div { aspect-ratio: 1.4 / 1 !important; padding: 8px !important; }
+        }
+      `}</style>
```

Also reduce the inner label font on tight viewports — the label `<div>` inside the loop (line 1493) uses `fontSize: 10.5`. Either add `whiteSpace: "nowrap"` inline OR include in the media block:

```diff
+          .toolkit-grid > div > div:last-child { font-size: 11px !important; white-space: nowrap !important; }
```

Note: hiding the 12-款工具 right badge inside MockupFrame is fine; only fix the inner grid.

**Outcome.** Tools render in a 2×4 grid, labels stay on one line, mockup still feels "matrix-y".

---

### 4. `Hero.tsx` — `SocialAnalysisMockup` header strip overflow

**Files:** `src/components/enterprise/Hero.tsx` (lines 1169–1257)

**Finding.** Header strip at line 1194 packs `扫描中 + 小红书 + 抖音 + TikTok + 微博 + 更新于 12 秒前` into a single flex row inside an `8/10` of mockup width (~245px on 393px viewport). The 4 platform pills compress horizontally and Chinese characters stack vertically (`screenshot 18`).

**Fix.** Allow flex-wrap on the strip, hide the platform pills on tight mobile to keep the live-pulse + tag visible.

`src/components/enterprise/Hero.tsx` line 1195 — add className + media rule:

```diff
       <div
+        className="social-header-strip"
         style={{
           position: "absolute",
           top: "20%",
           left: "10%",
           right: "10%",
           padding: "10px 14px",
           ...
           display: "flex",
           alignItems: "center",
           gap: 12,
         }}
       >
         ...
-        {["小红书", "抖音", "TikTok", "微博"].map((p) => (
+        {["小红书", "抖音", "TikTok", "微博"].map((p) => (
           <span
             key={p}
+            className="social-header-pill"
             style={{ ... padding: "2px 8px", ... }}
           >
             {p}
           </span>
         ))}
-        <div style={{ marginLeft: "auto", fontSize: 10.5, color: tokens.textFaint }}>更新于 12 秒前</div>
+        <div className="social-header-time" style={{ marginLeft: "auto", fontSize: 10.5, color: tokens.textFaint }}>更新于 12 秒前</div>
       </div>
+      <style>{`
+        @media (max-width: 640px) {
+          .social-header-strip { gap: 8px !important; padding: 8px 10px !important; flex-wrap: nowrap !important; overflow: hidden !important; }
+          .social-header-pill:nth-of-type(n+3) { display: none !important; }
+          .social-header-time { font-size: 9.5px !important; }
+        }
+      `}</style>
```

Trend cards grid (line 1223) already uses `gridTemplateColumns: "1fr 1fr"` — 2-col stays readable, no change needed.

**Outcome.** Strip shows `扫描中 · 小红书 · 抖音 · 更新…` on mobile, no broken vertical-text characters.

---

### 5. `ProductShowcase.tsx` — text section spacing under sticky nav

**Files:** `src/components/enterprise/ProductShowcase.tsx`

**Finding.** Each `showcase-row` stacks correctly at `<880px` (mockup on top, text below — `screenshot 04`). However, when the user scrolls into the text half, the section titles (`一张随手拍，一套商业大片`) sit right under the fixed nav and the purple `预约演示` pill chops into them.

This is partly addressed by fix #1 (mobile nav backdrop), but we should also bump `gap` between mockup and copy down a touch since the stacked layout uses the same desktop gap (clamp 28–80px) on tight mobile.

`src/components/enterprise/ProductShowcase.tsx` lines 204–210 — extend the existing media query:

```diff
       <style>{`
         @media (max-width: 880px) {
           .showcase-row { grid-template-columns: 1fr !important; }
           .showcase-row > div:first-child { order: 1 !important; }
           .showcase-row > div:last-child { order: 2 !important; }
+          .showcase-row { gap: 32px !important; }
         }
+        @media (max-width: 640px) {
+          .showcase-row > div:last-child > div:first-child { font-size: 18px !important; }
+        }
       `}</style>
```

Also tighten the row separator. `ProductShowcase` line 44 uses `gap: 120` between rows — overkill on mobile. Add to the outer SectionContainer wrap a className or apply via media:

Add `className="showcase-rows"` to the parent grid at line 44:

```diff
-      <div style={{ display: "grid", gap: 120 }}>
+      <div className="showcase-rows" style={{ display: "grid", gap: 120 }}>
         {SHOWCASE_SECTIONS.map((s) => (
           <ShowcaseRow key={s.id} section={s} onCTAClick={onCTAClick} />
         ))}
       </div>
```

And the media block becomes:

```diff
+        @media (max-width: 640px) {
+          .showcase-rows { gap: 72px !important; }
+        }
```

**Outcome.** Vertical rhythm tightens by ~40%, less scrolling, eyebrow titles less likely to land directly under the fixed pill.

---

### 6. `Footer.tsx` — touch targets

**Files:** `src/components/enterprise/Footer.tsx`

**Finding.** Footer links currently `font-size: 13.5; line-height: ~17px`, gap 10px between rows. Hit area ~17×60. Should be ≥36×60 to clear thumb-tap accuracy on phones.

**Fix.** Add vertical padding to each link, hide the bullet alignment so it doesn't expand the visual gap.

`src/components/enterprise/Footer.tsx` lines 105–118 (the `<a>` inside `FooterCol`):

```diff
       <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
         {links.map((l) => (
           <li key={l}>
             <a
               href="#"
-              style={{ fontSize: 13.5, color: tokens.textMuted, textDecoration: "none", transition: "color 0.2s" }}
+              className="enterprise-footer-link"
+              style={{ fontSize: 13.5, color: tokens.textMuted, textDecoration: "none", transition: "color 0.2s", display: "inline-block" }}
```

And extend the bottom `<style>` block:

```diff
       <style>{`
         @media (max-width: 880px) {
           .footer-grid { grid-template-columns: 1fr 1fr !important; }
         }
         @media (max-width: 520px) {
           .footer-grid { grid-template-columns: 1fr !important; gap: 24px !important; }
+          .enterprise-footer-link { padding: 6px 0 !important; min-height: 32px !important; line-height: 1.5 !important; }
         }
       `}</style>
```

Also the bottom legal row (line 59) — at narrow widths `space-between` puts `© 2026 SZYQ AI` on one line and `中文 / EN · Singapore · 杭州` on another. `flexWrap: "wrap"` is already set — fine. No fix needed.

**Outcome.** Each link gets a 32–44px tall hit area, no visual layout change (padding is transparent).

---

### 7. `TrustSection.tsx` — testimonial 2-col on slightly wider phones

**Files:** `src/components/enterprise/TrustSection.tsx`

**Finding.** Testimonial grid (line 95) uses `repeat(auto-fit, minmax(280px, 1fr))`. At 393px content width = 345px → single column (correct). At 430px (iPhone 15 Pro Max) → still single. **No fix needed** — confirmed working.

Platform grid (line 53) uses `repeat(auto-fit, minmax(120px, 1fr))`. At 393px content width = 345 → 2 columns (matches `screenshot 11`). At 430 → 3 cols. Both look good. **No fix needed.**

---

### 8. `SolutionsGrid.tsx`, `CapabilitiesGrid.tsx`, `FinalCTA.tsx`

All confirmed working at 393×852 — single column, no overflow, no clipped CTAs. (`screenshots 05–09, 13`). **No fix needed.**

---

## Summary for `@frontend-dev`

7 files touched, all in `src/components/enterprise/`:

| File | Change type | LOC delta (approx) |
|------|-------------|--------------------|
| `Nav.tsx` | Add className + media query | +12 |
| `Hero.tsx` (hero-tab-strip) | Add fade-edge wrapper + scroll-snap classes | +20 |
| `Hero.tsx` (ToolkitMockup) | className + media block | +14 |
| `Hero.tsx` (SocialAnalysisMockup) | classNames + media block | +12 |
| `ProductShowcase.tsx` | Two new media rules | +6 |
| `Footer.tsx` | className + 1 media rule | +5 |

**Total expected change: ~70 lines of additive CSS-in-JSX across 4 files.** No new dependencies, no token changes, no copy changes, no API touches.

## Things NOT to do
- Do NOT introduce a `useIsMobile()` hook or any JS-driven conditional rendering — pure CSS media queries are sufficient and avoid hydration mismatches.
- Do NOT change `containerMax`, `sectionPaddingY`, or any value in `shared/tokens.ts`.
- Do NOT touch the imagery — the v1/v2/v3 swap already shipped.
- Do NOT remove the comingSoon `SOON` chip — it's intentional for the `内容复用` tab.

## Open questions for Winston (none blocking)

1. Should `9 hero tabs` be reduced to e.g. the top 6 on mobile? Current plan: keep all 9, fade-edge signals scroll. **Recommend keep all 9.**
2. The fixed `预约演示` pill — instead of adding a mobile backdrop to the nav, would you prefer the pill auto-hide on scroll-down / reappear on scroll-up? Heavier change, not in this brief. **Recommend the current additive backdrop approach.**

End of brief.
