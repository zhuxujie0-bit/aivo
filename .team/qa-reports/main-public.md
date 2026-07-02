# QA Report (STATIC / code-only): Public surface + redesigned /official homepage
Date: 2026-06-21
Mode: Pure source analysis — NO dev server / browser (concurrent runtime process owns that).

## ⚠️ Branch correction (read first)
The working tree (`polish/avatar-studio-premium`) is **behind** the Veldara `/official` redesign. The redesign + follow-up fixes are on **`origin/main` @ `8b53ce0`** (`redesign(official): Veldara-style…blooming-flower scroll-scrub` 629560d → `fix(official): scroll-drive the bloom on mobile` 8b53ce0). **All findings below were re-verified against `origin/main` (8b53ce0)** via `git show`, so they reflect what actually ships — not the stale checkout. The redesigned files audited: `src/app/official/{OfficialClient.tsx,page.tsx,site.css,Icon.tsx,LogoMark.tsx}` and `src/lib/site-content.ts` at 8b53ce0.

## Summary
PARTIAL PASS — the scroll-scrub bloom logic is **correct** (no functional bug), but 3 HIGH issues ship on `origin/main` (global zoom lock, a dead `#process` nav anchor, a missing WeChat QR that leaks an internal dev note to visitors) plus mobile-perf and a11y gaps on the new /official.

---

## /official scroll-scrub audit (the redesign — the thing the brief wanted reviewed)

**Logic is sound — PASS, no correctness bug found.** `OfficialVideoBg` (OfficialClient.tsx:19-194):
- Drives bloom by **polling scroll progress in a `requestAnimationFrame` `tick()`** (not a scroll listener) against `getOfficialScroller()` (line 42-47) — robust to the documented "body is the scroll container, `window.scrollY` is a no-op" quirk. ✅
- Desktop: extracts up to 96 `ImageBitmap` frames from a hidden `<video>` and `drawCover`s the nearest frame per progress; **graceful fallback** to live `<video>.currentTime` seek if extraction fails/timeouts (15s metadata, 3s per seek). ✅
- Mobile (`≤768px`): skips extraction (iOS `createImageBitmap` unreliable — correctly commented) and uses `<video>` seek only; `prime()` (play→immediately pause) so iOS will render seeks; `seeking` guard prevents seek pile-up (line 81-97). ✅
- `prefers-reduced-motion`: pauses the video, holds first frame, no `tick()` (line 37-40). ✅
- Cleanup: cancels rAF, removes resize/seeked listeners, **closes all ImageBitmaps**, nulls array (line 170-177). ✅
- `.reveal-mask` masked-reveal: `@property --maskpos` with documented fallbacks — reduced-motion forces `mask-image:none` (site.css:708-712) and a browser without `@property` support makes `var(--maskpos)` invalid → `mask-image` drops → content shows fully. So **masked Chinese content is protected against reduced-motion AND @property-unsupported browsers.** ✅ (But NOT against JS-disabled — see M9.)

Icon.tsx exists and maps emoji→line-SVG with an **emoji text fallback** when unmapped (Icon.tsx:166-168) — no missing-glyph break. Testimonial avatars `/avatars/avatar-1..6.jpg` all present. `EngintelLogo` is hardcoded inline SVG (no DB/asset dependency). ICP is a real number (`浙ICP备2026039734号-2`). All good.

---

## Issues Found (all verified on origin/main @ 8b53ce0)

### 🔴 HIGH

**H1. Global pinch-zoom disabled (`maximum-scale=1`) — a11y violation on every page incl. /official**
- `src/app/layout.tsx:5-9` → `viewport = { width:"device-width", initialScale:1, maximumScale:1 }`. Confirmed present on `origin/main`.
- Emits `<meta … maximum-scale=1>` → blocks pinch-to-zoom app-wide (official, root, login, pricing, /p/*). WCAG 2.1 SC 1.4.4 / 1.4.10. Same user-impact as `user-scalable=no`.
- Fix: drop `maximumScale`.

**H2. EnterpriseHome (root `/`) nav item "服务流程" (`#process`) is a dead anchor**
- `src/components/enterprise/shared/data.ts:381` `NAV_ITEMS` has `{label:"服务流程", href:"#process"}`, but `src/app/EnterpriseHome.tsx` (verified on main, lines 5-13/24-34) does **NOT** import or render `ProcessTimeline` (the only `id="process"` owner). `grep ProcessTimeline EnterpriseHome` = 0.
- `Nav.scrollToHash` (Nav.tsx:21-28): `getElementById("process")` → null → no `preventDefault()` → dead native jump / no-op. (Other 3 anchors `#services`/`#why`/`#trust` resolve.)
- Fix: render `<ProcessTimeline/>`, or remove the 服务流程 item from `NAV_ITEMS`.

**H3. `public/enterprise/wechat-qr.png` is MISSING on origin/main — broken placeholder + internal dev note shown to real visitors; primary conversion CTA is dead**
- `git cat-file -e 8b53ce0:public/enterprise/wechat-qr.png` → **MISS**. `WeChatModal.tsx:134-164` `<img src="/enterprise/wechat-qr.png">` 404s → `onError` reveals a fallback `<div>` whose literal text is **"请上传二维码至 public/enterprise/wechat-qr.png"** — an internal instruction visible to end users — over a checkerboard.
- Every root-homepage conversion funnels here: `ProductShowcase` CTAs (ProductShowcase.tsx:200) + `FinalCTA` (FinalCTA.tsx:122) → `openModal` (EnterpriseHome.tsx:27,31). Users cannot scan a QR; only the text id `winston-su` shows.
- Fix: commit the real `public/enterprise/wechat-qr.png`.

### 🟡 MEDIUM

**M1. EnterpriseHome (root homepage) has NO mobile nav menu**
- `Nav.tsx:166-181`: at `≤880px` `.enterprise-nav-center { display:none }`, and there is **no hamburger** (unlike /official). Mobile users get only logo + Login; the 4 in-page anchors are unreachable. (Acceptable-by-design only if Login is the sole intended mobile CTA — flag to confirm.)

**M2. /official particle canvas ignores `prefers-reduced-motion`**
- `OfficialClient.tsx:199-261` (`OfficialBackdrop`) runs the 60-node particle rAF loop unconditionally — no JS reduced-motion guard. (The video bloom bg correctly guards it; the particle layer does not.) Motion-sensitive users still get continuous animation + battery drain.
- Fix: early-return/freeze the particle loop when `matchMedia("(prefers-reduced-motion: reduce)").matches` (mirror `OfficialVideoBg:33-40`).

**M3. /official nav `<a>` items are not keyboard-accessible**
- `OfficialClient.tsx:348-354` (logo), `:356-360` (nav-links), `:372-376` (mobile-menu): `<a>` with `onClick` but **no `href`, no `role`/`tabindex`, no `onKeyDown`** → not focusable/operable by keyboard. (`AnchorLink` at :384-409 does it right; the nav doesn't use it.)
- Fix: give real `href="#id"` (+keep smooth-scroll onClick) or apply the AnchorLink role/tabindex/onKeyDown pattern.

**M4. /official `hero.ctaPrimaryLabel` is dead CMS content**
- `site-content.ts:174` seeds `ctaPrimaryLabel:"立即开始 →"`, but `page.tsx:67-71` renders **only** `ctaSecondaryLabel`. The primary label is never rendered → admin edits have no effect (silent dead field); hero exposes a single CTA.
- Fix: render a primary CTA (e.g. `<a>` to `cta.szyqHref`/products) or remove the field from type+seed+editor.

**M5. /official two distinct nav labels point to the same `#products` anchor**
- `site-content.ts:163-164`: "宸域GEO · AI搜索优化" → `products` AND "SZYQ AI · 电商内容生成" → `products`. Both scroll to the identical section — reads as broken. (All 5 anchors do resolve: about/products/products/solutions/testimonials exist.)
- Fix: distinct anchors per product, or merge the two entries.

**M6. EnterpriseHome ProductShowcase CTA label ↔ action mismatch**
- `ProductShowcase.tsx:200` renders `section.ctaLabel` ("立即体验生图"/"了解视频生产"/"了解托管方案") but `onClick={onCTAClick}` → `openModal` (WeChat QR, EnterpriseHome.tsx:27). "立即体验生图" (start generating) opens an add-WeChat modal, not the app/login.
- Fix: route "立即体验生图" to `/login` (like hero CTAs) or relabel.

**M7. /official ships a 7 MB hero video, eagerly (LCP + mobile cellular data)**
- `OfficialClient.tsx:183-190`: visible `<video src="/videos/official-bloom.mp4" preload="auto">` — `public/videos/official-bloom.mp4` is **7,067,802 bytes**, downloaded in full on **every viewport including mobile**. Desktop `extract()` (`:130`) loads a **second** copy of the same 7 MB → ~14 MB on desktop. On a CMS marketing landing this is a heavy LCP/data hit.
- Fix: `preload="metadata"`, gate the eager video/extraction on connection/`save-data`, or serve a smaller/poster-first asset on mobile.

**M8. /official desktop frame extraction holds up to ~96 ImageBitmaps in memory for the page lifetime**
- `OfficialClient.tsx:139` `count = max(36, min(96, duration*12))`; frames at ≤1280px wide are retained in `frames[]` (closed only on unmount, :175). ~96 × ~1280×720×4B ≈ **hundreds of MB** worst-case — memory pressure on low-end/older machines.
- Fix: cap frame count/size more aggressively, or release frames not near the current progress window.

**M9. /official content (incl. hero) is `opacity:0` until JS reveals it — no no-JS/timeout fallback**
- `site.css:93-103`: `.reveal` starts `opacity:0` (hero-content, every section-header, about, products, cta). `.reveal-mask` (solutions/testimonials) masked until `.unmasked`. Reveal happens only when the `IntersectionObserver` in `OfficialBackdrop` (`:265-281`) adds `.visible`/`.unmasked`. Reduced-motion (`:700-707`) and @property-unsupported browsers DO fall back to full-show — good — **but JS-disabled or a JS error leaves the whole page blank** (background only). No `<noscript>` reveal / safety timeout. IntersectionObserver is well-supported so real-world incidence is low, but it's a SEO/no-JS robustness gap on a content site (page is SSR `force-dynamic`, so the text IS in the HTML — just hidden by CSS).
- Fix: add a `<noscript>` style override (or a setTimeout that force-reveals) so content can't be permanently hidden.

### 🟢 LOW
- **L1.** /official hamburger touch target ~32px (`site.css:244-252`, 8px padding + ~16px bars) < 44px min.
- **L2.** EnterpriseHome small touch targets: hero tab-strip buttons ~34px (`Hero.tsx:212-236`), Nav Login ~38px (`Nav.tsx:148-160`).
- **L4.** `WeChatModal` has Esc + overlay-close + `aria-label` (good) but **no focus trap / focus return**; Tab escapes behind the overlay. Add `role="dialog"`/`aria-modal` + trap.
- **L6.** EnterpriseHome footer uses `<Link href="/#services">` etc. (Footer.tsx:112). Under the body-scroller quirk, verify at runtime that footer hash links actually scroll (native `:target` usually does, but confirm).
- **L7.** Latent duplicate DOM ids: `id="services"` in both `ProductShowcase` & `ServicesGrid`; `id="why"` in both `CapabilitiesGrid` & `WhySection`. Only one of each mounts today, so no clash — fragile if both ever render.
- **L8.** /official runs **two** perpetual rAF loops (particle loop + scrub `tick()`) every frame for the page lifetime even when idle — CPU/battery. Consider pausing the scrub loop when scroll is idle.
- **L9.** /official reduced-motion path pauses an **un-played `<video>` at currentTime 0 with no `poster`** (`OfficialClient.tsx:37-40,183-190`); a never-played video may not paint frame 0 → reduced-motion users may see an empty/black hero bg (scrim keeps text legible, so cosmetic).

### ✅ Resolved in the redesign (were issues pre-redesign / in my stale read — now fine)
- Heading font now `"Inter","Noto Sans SC",sans-serif` (site.css:55) — CJK fallback present.
- Video-bg canvas is DPR-scaled (`OfficialClient.tsx:55-65`).
- ICP is a real number `浙ICP备2026039734号-2` (site-content.ts:306) — NOT the old `XXXXXXXX` placeholder.
- Testimonial avatars + engintel logo assets all present.

---

## Wiring verification (PASS)
- `page.tsx` (root) + `pricing/page.tsx`: `szyqai_auth==="valid"` redirect to `/agent/*`, else `<EnterpriseHome/>` / `<LandingPage/>`. OK.
- `/p/[slug]`: static params over `MARKETING_PAGES`, unknown→`notFound()`, `__proto__` guarded (marketing-pages.ts:212-218); all 10 footer `/p/*` targets exist. OK.
- Enterprise Footer links (data.ts:428-467): `/#services`, `/#trust`, `/p/*` all resolve; `<Link>` keyboard-ok.
- /official CTAs/cards/footer (site-content.ts): geoHref `/chenyu-geo.html` (exists), szyqHref + product szyq `https://engintel.szyqai.com`, GEO商家端 `https://console.geo.yntianyun.com/`, mailto `contact@yqsz.ai` — all intact; external `target=_blank rel=noopener noreferrer`. 5 nav anchors all resolve (see M5 dup).
- `public/chenyu-geo.html`: own viewport `width=device-width, initial-scale=1.0` (NOT zoom-locked — standalone, not under layout.tsx), font link + `mailto:contact@yqsz.ai`, 2 inline scripts (runtime not checkable statically).
- HeroVideoBackground (enterprise hero): native HLS/Safari + lazy hls.js, honors reduced-motion, cleanup, aria-hidden, playsInline/muted/loop. OK.
- DocPage: history-aware back (backHref="/" for public), draft banner, word-break wrapping. OK.

---

## Coverage checklist
Legend: ✅ OK · ⚠️ issue (ID) · ⬜ needs runtime

### layout.tsx / globals.css / page.tsx (root)
- ⚠️ Viewport pinch-zoom lock (H1) · ✅ root auth redirect · ✅ szyq-glow reduced-motion guard

### /official (redesigned — OfficialClient, page, site.css, Icon, LogoMark)
- ✅ Scroll-scrub correctness (desktop frames + mobile seek + fallbacks + cleanup)
- ⚠️ 7 MB video eager/double-load (M7) · ⚠️ ImageBitmap memory (M8) · ⚠️ dual perpetual rAF (L8)
- ✅ Bloom honors reduced-motion · ⚠️ RM un-played frame-0 (L9)
- ⚠️ Particle canvas ignores reduced-motion (M2)
- ✅ reveal-mask reduced-motion + @property fallbacks · ⚠️ no-JS leaves content hidden (M9)
- ✅ Icon emoji→SVG + fallback · ✅ avatars present · ✅ EngintelLogo inline · ✅ ICP real
- ✅ Nav logo scroll-top · ⚠️ nav links keyboard a11y (M3) · ⚠️ hamburger target (L1)
- ✅ Mobile menu open/close + closes on select
- ✅ Hero secondary CTA→products · ⚠️ primary CTA dead field (M4) · ⚠️ two nav→same anchor (M5)
- ✅ Product cards href+target/rel · ✅ CTA geo/szyq hrefs · ✅ Footer link routing
- ✅ underlineKeyword("实战落地") matches titleLine2; safe no-match fallback
- ✅ Responsive 900/640 (grids collapse, hero CTAs stack, mask flips to vertical, hero min-height→auto)

### EnterpriseHome + enterprise/** (root homepage)
- ⚠️ #process dead nav (H2) · ⚠️ no mobile nav menu (M1) · ⚠️ nav login target (L2)
- ✅ Login CTA→/login · ✅ Hero 9-tab switch + mockups + scroll-snap strip · ⚠️ tab targets (L2)
- ✅ Hero mockup CTAs→/login · ✅ ProductShowcase sub-tabs · ⚠️ CTA label↔action (M6)
- ✅ HeroVideoBackground HLS/reduced-motion/cleanup
- ⚠️ WeChatModal QR missing (H3) · ⚠️ focus trap (L4)
- ✅ Footer columns/links · ⚠️ footer hash scroll under body-scroller (L6) · ⚠️ dup ids (L7)
- ⬜ Enterprise Hero `minHeight:100vh` (Hero.tsx:47) no mobile override — runtime check for URL-bar 100vh whitespace (official hero overrides to auto at ≤900px; enterprise doesn't). Low.

### login / pricing / p / DocPage / chenyu-geo.html
- ✅ Login Suspense + 100dvh fallback (LoginModal internals not deep-read) · ✅ Pricing gate
- ✅ /p static params + notFound + proto guard + metadata · ✅ DocPage back/draft/wrap
- ✅ chenyu own viewport + links · ⬜ chenyu 2 inline scripts (runtime)

---

## Recommendation
[x] Send back to devs — fix H1 (viewport), H2 (#process), H3 (wechat-qr.png) before ship; then M7/M8/M9 (official perf + no-JS) and M1-M6.

## Owners to message
- @frontend-dev: H1, H2, M1, M2, M3, M4, M5, M6, M7, M8, M9, L1/L2/L4/L6/L7/L8/L9
- @api-dev / @graphic-designer: H3 (`public/enterprise/wechat-qr.png` missing) · M4 (CMS `ctaPrimaryLabel` dead field) · M7 (smaller/poster-first bloom asset for mobile)
