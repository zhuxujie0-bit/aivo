# QA Report: Full Functional + Mobile-Optimization Audit
Date: 2026-06-12
Branch: feat/assets-menu-i18n
Tester: qa-tester

## ⚠️ Method & Verification Boundary (read first)
The preview / Chrome MCP browser tools this role normally uses are **not available
this session** (no `preview_*` tools loaded, no kimi daemon running). So this audit
is **code-read + curl + `tsc` + computed-contrast**, NOT a true 375px visual render.

- **Verified empirically:** every route's HTTP render (curl w/ auth cookie), `tsc --noEmit`,
  live `POST /api/feedback`, all link/handler wiring, i18n source coverage, fixed-width
  math, light-mode contrast (computed from token hex pairs).
- **NOT visually confirmed (no browser):** actual pixel overflow/overlap at 375px, tap-target
  feel, hover/animation states, real legibility. Where a finding depends on rendering, it is
  marked *(code-verified, not visually confirmed)*. Per that gap, **every mobile/theme area is
  scored PARTIAL, never a clean visual PASS.**

Auth note: login is now **USERS_JSON / ACCESS_CODE** (admin + access code), not the
`SZYQAI_PASSWORD` in CLAUDE.md. Both env vars are set in `.env.local`; login succeeds and
sets `szyqai_auth=valid`. (Doc drift — CLAUDE.md still says `SZYQAI_PASSWORD`.)

---

## Summary
**PARTIAL PASS** — app is functionally healthy (all routes render, tsc clean, new features
honest and wired, reachability solid), but the 4 active **AI-tool pages break on mobile**
(fixed two-column grid, no breakpoint) and there are **untranslated hardcoded strings** on
the Create page and the Upscale tool.

| Area | Verdict |
|------|---------|
| A. Pages render + wiring (desktop) | ✅ PASS (live generation flow not exercised) |
| B. New features (account / feedback / support / hamburger / bell) | ✅ PASS |
| C. i18n (中文/English flip) | 🟡 PARTIAL — 2 real gaps |
| D. Light/dark theme | 🟡 PARTIAL — 1 light-mode legibility bug + low-alpha hints |
| E. Mobile @375px — reachability | ✅ PASS |
| E. Mobile @375px — layout | 🔴 PARTIAL — 4 AI-tools overflow |

---

## Tested
- [x] All 24 routes render (HTTP, authenticated)
- [x] `/agent/account` 404s + no live links (only a code comment references it) ✓
- [x] `npx tsc --noEmit` → exit 0 ✓
- [x] Account modal (honest states + logout) — code-verified
- [x] Feedback modal + live `POST /api/feedback`
- [x] Hamburger + bell wiring
- [x] i18n source coverage (multi-line-aware CJK scan)
- [x] Light-mode contrast (computed)
- [x] Mobile reachability (More sheet handlers)
- [x] Mobile layout math (fixed widths vs 375px)
- [ ] Visual 375px render — **BLOCKED (no browser tooling)**
- [ ] Hover/animation states — **BLOCKED (no browser tooling)**

---

## A. Pages render + wiring — ✅ PASS
All routes return 200 with the auth cookie except (both correct):
- `/agent/account` → **404** ✓ (page deleted, replaced by modal; only a comment in
  `AccountModal.tsx:11` mentions the old path — no live link)
- `/agent/landing` → **307 → /agent/inspiration** — **intentional**: the page is an
  unconditional `redirect("/agent/inspiration")` (`landing/page.tsx`, 5 lines) so logged-in
  users skip the marketing site. NOT dead code (the 91KB `LandingPage.tsx` renders on the
  public marketing route via `enterprise/*`).

`tsc --noEmit` passes.

**Scope caveat:** I verified **render (200) + handler/link wiring + `tsc`**, not the live
generation pipeline. The core flow `/api/expand-prompt` → 3 variants → `/api/generate-stream`
was **not exercised** (no browser; avoided burning paid OpenAI/fal calls). Route shapes look
correct (`POST` + `req.json()`), but treat "generation works end-to-end" as unverified this
session. No console/network scan possible without a browser.

## B. New features — ✅ PASS
- **Account modal** (`AccountModal.tsx`): honest — credits show `—` + `即将上线`, password-reset
  & SMS-binding are `aria-disabled` Coming-Soon rows (not fake-functional). `退出登录` →
  `POST /api/auth/logout` → `/`. Mobile-responsive (`min(440px,92vw)`, `maxHeight:88dvh`). ✓
- **Feedback** (`FeedbackModal.tsx` + `/api/feedback`): live `POST` returned **200 `{ok:true}`**.
  Route validates empty/oversized/malformed → 400 (never 500); persists Supabase-first with
  file fallback, swallows FS errors gracefully. Success toast `感谢反馈！`, failure toast wired. ✓
- **Support page** (`/agent/support`): 200, FAQ fully i18n'd (`qZh/qEn/aZh/aEn` via `t()`),
  feedback button present. ✓
- **Hamburger** (`HamburgerMenu.tsx`): `用户指南→/agent/guide`, `用户协议→/agent/terms`,
  `隐私政策→/agent/privacy`, `内容政策→/agent/aup`, `联系客服→/agent/support` ✓ (all wired)
- **Bell → `/agent/notifications`** on both desktop (`Sidebar.tsx:437`) and mobile
  (`MobileMoreSheet.tsx:193`). ✓

## C. i18n — 🟡 PARTIAL PASS
Mechanism is inline `t(zh, en)` pairs (`uiPrefs.tsx`), so there are **no key dictionaries and
no possible "raw key name" leaks** — the failure mode is hardcoded strings that bypass `t()`.
**Translate tab re-confirmed CLEAN** (now a coming-soon placeholder, fully `t()`'d). Poster,
support, pricing, asset filters, aiTool presets all correctly use `t()` / `{zh,en}` pairs.
**Doc pages verified (not extrapolated):** `t()`-call counts guide=32, terms=28, privacy=20,
aup=16, and `terms` bodies confirmed wrapped in multi-line `t()` with full English — the new
legal/guide pages flip correctly. Two real gaps remain (see 🟡 #2 and #3).

## D. Light/Dark theme — 🟡 PARTIAL (computed, not visually confirmed)
- `#6B4EFF` **identical in both modes** ✓ (token-confirmed).
- Computed AA contrast (light mode): primary text **15.4–17.1:1** PASS · white-on-accent button
  **5.05:1** PASS · accentSoft **6.52:1** PASS · danger **4.59:1** PASS.
- Low-alpha hint text (`textAlpha(0.45–0.5)`) computes ~**3.0–3.6:1** → AA-large only (🟢 #6).
- Upscale result/loading canvas hardcodes white text → light-mode legibility bug (🟡 #2).
- (Known/accepted: inspiration left rail stays dark in light mode — NOT re-filed.)

## E. Mobile @375px
- **Reachability — ✅ PASS (fully code-verified):** `MobileMoreSheet.tsx` is opened by the
  bottom-nav "More" button (`Sidebar.tsx:174`) and wires all six destinations with real
  handlers — Account modal, Notifications (`/agent/notifications`), Feedback modal, Support
  (`/agent/support`), theme toggle, language. Modals render via `sharedOverlays` on mobile too.
  `useIsMobile` = `innerWidth < 768`, so 375px correctly enters mobile chrome.
- **Layout — 🔴 PARTIAL:** see 🔴 #1 (the headline regression) + 🟡 #4 + 🟢 #5.

---

## Issues Found

### 🔴 Critical (blocks the mobile-optimization goal)

1. **Active AI-tool pages overflow / clip on mobile (375px)** — *(code-verified; not visually confirmed)*
   - **Where:** `cutout` (`320px 1fr`), `upscale` (`300px 1fr`), `recolor` (`340px 1fr`),
     `scene` (`340px 1fr`) — each:
     `<div style={{ display:"grid", gridTemplateColumns:"NNNpx 1fr", padding:24, height:"calc(100vh - 57px)" }}>`
   - **Problem:** fixed left-panel track + `padding:24*2` ≈ **388px on `recolor`/`scene` > 375px**.
     No `useIsMobile`/`@media` to stack to one column. `body { overflow-x:hidden }`
     (`globals.css:23`) means the right `1fr` canvas is **clipped & unreachable** (no scroll),
     and `height:calc(100vh - 57px)` ignores the 60px mobile bottom-nav, so the controls/CTA
     can sit under the nav.
   - **Expected:** stack to single column (`gridTemplateColumns: isMobile ? "1fr" : "NNNpx 1fr"`)
     and reserve bottom-nav space (`calc(100dvh - 57px - 60px)` or `padding-bottom:60px`).
   - **Actual:** left panel fills width, canvas clipped → tool unusable on a phone.
   - Owner: **@frontend-dev** · Files: `src/app/agent/aiTool/{cutout,upscale,recolor,scene}/page.tsx` (grid line ~97–109)
   - (The other 5 tools — translate/inpaint/outpaint/viral-image/product-swap — are centered
     "coming soon" placeholders and are mobile-safe.)

### 🟡 Medium (should fix before ship)

2. **Upscale tool: hardcoded Chinese + light-mode invisible text** — same strings, two bugs.
   - `src/app/agent/aiTool/upscale/page.tsx:229–230,245,252`:
     `"AI 正在增强画质..."` / `"AI 正在放大图片..."`, `"通常需要 20–60 秒"`, `重新处理`, `下载高清图`
     are **not wrapped in `t()`** → stay Chinese in English mode.
   - The same nodes use hardcoded `color:"rgba(255,255,255,0.6/0.3)"` on `background: tokens.bg`
     → in **light mode** this is white-on-light = **near-invisible**.
   - Fix: wrap in `t(zh,en)` and use `tokens.textAlpha(...)` instead of literal white.
   - Owner: **@frontend-dev**

3. **Create page: hardcoded Chinese generation-status / KB strings (don't flip to English)**
   - `src/app/agent/inspiration/page.tsx` — visible on every generation:
     `2238–2245` `"添加字幕中..."`, `"分析优化提示词..."`, `"视频生成中..."`, `"AI图片生成中..."`,
     `"准备中"`, `"即将完成..."`, `` `预计还需 ${remaining}s` ``;
     `1097` `"重新生成"` (overlay loading label);
     KB panel `1957` `"上传中..." / "点击上传参考广告图片"`, `1970` `"分析失败："+d.error`,
     `1976` `"AI分析中..." / "分析并保存到知识库"`; example chips `2175`
     `["粉色玻璃瓶精华液","咖啡色皮革手提包","白色无线降噪耳机"]`.
   - These bypass `t()` (the page otherwise uses it heavily) → English mode shows Chinese here.
   - Owner: **@frontend-dev** · File: `src/app/agent/inspiration/page.tsx`

4. **Brand page: fixed `width:360` cards can overflow 375px** — *(code-verified; not visually confirmed)*
   - `src/app/agent/brand/page.tsx:94,186` — two `width:360` cards in a `flex-wrap` row inside a
     page with horizontal padding. `360 + page padding > 375` → likely horizontal clip on phone.
     Use `width:"min(360px, 100%)"` / `maxWidth`.
   - Owner: **@frontend-dev**

### 🟢 Minor (nice to have)

5. **Asset gallery cramped on mobile** — masonry stalls at **3 columns below 900px**
   (`globals.css:105`) with no phone breakpoint, and page uses `padding:"32px 32px 48px"`
   (64px side padding). On 375px → ~100px thumbnails. Add a `<500px → columns:2` rule and trim
   mobile side padding. Owner: @frontend-dev (`globals.css`, `src/app/agent/asset/page.tsx:70`).
6. **Light-mode low-alpha hint text is AA-large only** — `textAlpha(0.45–0.5)` at 12–13px
   computes ~3.0–3.6:1 (below 4.5 AA for normal text). Secondary hints only; bump alpha for AA.
7. **`maximumScale: 1` disables pinch-zoom** (`src/app/layout.tsx` viewport) — WCAG 1.4.4
   accessibility concern; consider removing the cap. Owner: @frontend-dev.
8. **Dead/duplicate file committed:** `src/components/LandingPage 2.tsx` (28KB, May 28; a space-"2"
   iCloud-copy artifact). The live import is `LandingPage.tsx`. Remove it. Owner: @frontend-dev.
9. **Doc drift:** CLAUDE.md / role docs still reference `SZYQAI_PASSWORD`; auth is now
   `USERS_JSON` / `ACCESS_CODE`. Owner: @api-dev (or doc update).

---

## Recommendation
[x] **Send back to devs** — fix 🔴 #1 (mobile AI-tools) before this ships as "mobile optimized";
    🟡 #2–#4 should land in the same pass.
[ ] Ready to merge
[ ] Escalate to Winston

## Messages sent
- @frontend-dev: 🔴 AI-tool pages overflow at 375px (cutout/upscale/recolor/scene) + 🟡 hardcoded
  Chinese on Create page & Upscale + light-mode invisible upscale text + brand 360px cards —
  see this report for exact lines.
- @api-dev: doc drift only (SZYQAI_PASSWORD → USERS_JSON/ACCESS_CODE).

## Not verified (no browser this session)
Real 375px pixel overflow, tap-target feel, hover/animation states, console/network errors,
true light-mode legibility. A follow-up visual pass is needed once preview tooling is available.
