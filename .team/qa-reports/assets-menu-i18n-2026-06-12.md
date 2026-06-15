# QA Report: assets-menu-i18n (6 features)
Date: 2026-06-12
Branch: feat/assets-menu-i18n
Tester: qa-tester

## Summary
**PARTIAL PASS** — Features 1–5 work and were visually verified in a real browser. Feature 6 (light theme) is **broken on every /agent page except 我的资产**: the agent layout's `<main>` background is hardcoded `#0d0d1a` and does not flip, so the Create page (and others) render fully dark in light mode. One 🔴 blocks marking Feature 6 PASS. tsc passes; backend (api-key) is solid and auth-protected.

## Method / Environment (read this before trusting the checkmarks)
- `npx tsc --noEmit` → **exit 0** (clean).
- Dev server booted clean on :3000 (Next 16.2.6 Turbopack).
- The project's `preview_*` MCP tools are **not present** in this environment. I drove the user's **real logged-in browser via kimi-webbridge** instead and captured screenshots + computed styles, so the items below marked "verified live" were actually observed rendering — not just read from source.
- API auth uses `USERS_JSON` / `ACCESS_CODE`, **not** `SZYQAI_PASSWORD` (CLAUDE.md is stale on this — see 🟢-2). Login bypassed via the existing `szyqai_auth` session cookie.
- **NOT verified (no data / not exercised):** live filter counts against real saved generations (the favorites→项目 surface had 0 rows in this account); precise AA contrast ratios (assessed by eye on rendered pixels, not measured); slow-network/error-recovery states.

## Tested
- [x] Feature 1 — time filter dropdown opens, options correct, chevron flips (verified live)
- [~] Feature 1 — counts match visible cards (logic correct in code; **count not observed with real data** — 0 rows available)
- [x] Feature 2 — new-project card hover spec (verified in code; card navigates — verified live)
- [x] Feature 3 — API key modal renders, masked key, two-step rotate (verified live), backend GET/POST auth-protected (verified via curl)
- [x] Feature 4 — hamburger popover, all rows, mutual exclusion with user-menu (verified live + code)
- [x] Feature 5 — language switch instant, persists, full coverage, no raw keys (verified live)
- [x] Feature 6 — theme persists + asset page flips correctly (verified live); **but base page bg does not flip → see 🔴-1**
- [ ] Mobile viewport — not exercised live (ran out of scope; sidebar has a mobile branch in code but unverified)
- [ ] Error/slow-network states — not exercised

---

## Per-feature verdict

### 1. 我的资产 time filter — **PASS (with caveat)**
- Dropdown opens below the pill with 全部 / 今天 / 最近7天 / 最近30天; active row highlighted; funnel icon + chevron present, chevron rotates 180° on open. **Verified live** (`/tmp/qa-filter-open.jpeg`).
- Predicate logic (asset/page.tsx:49–64) is correct: 今天 = local midnight, 7d/30d = now − N×24h, ANDed with name search; counter uses `filtered.length`. Click-outside closes via a document listener; the trigger `stopPropagation`s so opening doesn't self-close.
- **Caveat (🟡-1):** the search box + time pill + `X 条` counter render on **both** tabs, but the filtered cards only render under 我的收藏 → 项目, and the counter is hardcoded to `0 条` on the default 我的项目 tab (asset/page.tsx:218 ternary). On the page as it first loads, clicking the time pill changes nothing visible and the counter never moves. Per the spec's "(project created_at once real projects exist)" this is defensible — favorites→项目 is the only live surface today — but it's the first thing a tester hits. The count-matching QA hook is therefore **only verifiable on favorites→项目, and was not observed with real data** (0 rows in this account).

### 2. 新建项目 card — **PASS**
- Navigates to `/agent/inspiration` (verified live). Hover affordance in code (asset/page.tsx:227–255) matches the spec table exactly: dashed border → purple, `translateY(-2px)`, `0 6px 20px rgba(107,78,255,0.15)` shadow, plus-circle bg 0.15→0.28, label 0.5→0.85, overlay tint. (Hover animation itself not frame-captured, but every value is correct.)

### 3. API key modal — **PASS (one behavior deviation, see 🟡-2)**
- Opens from sidebar "API"; renders title/subtitle, masked key `ek_live_••••••••••••OyeS`, 创建于 date, 重新生成 ghost-danger button, footer hint. **Verified live** (`/tmp/qa-apikey-modal.jpeg`).
- **Two-step rotate confirmed live:** one click on 重新生成 shows the warning block ("…旧密钥将立即失效…") with 确认重新生成 / 取消 and does **NOT** rotate. The QA hook "rotate cannot be triggered with one click" passes.
- Backend `/api/api-key` (GET) and `/api/api-key/rotate` (POST) both return correctly and are **307-redirected when unauthenticated** (auth-protected). Key is stored as a sha256 hash; only prefix+last4 persisted; full key returned only by rotate. Solid.

### 4. Hamburger menu — **PASS**
- Popover renders all rows: 浅色模式 (moon icon) / 语言 (中文 ›) / 联系客服 / 用户指南 / ICP footer `粤ICP备2023093796号-3`. **Verified live** (`/tmp/qa-hamburger.jpeg`).
- Mutual exclusion correct (Sidebar.tsx:256–258, 359–361): opening the avatar menu sets `showHamburger=false` and vice-versa — only one open at a time.
- Theme toggle keeps the popover open (no onClose) so the flip is visible, per spec.

### 5. Language selector — **PASS**
- Switching 中文 → English is **instant (pure re-render, no reload)** and **persists** (`localStorage engintel_lang=en` confirmed). h1 → "My Assets", sidebar → Create / AI Tools / Brand / My Assets, hamburger rows, tabs, Time filter, New Project — all flip. Active "English" row shows the ✓ checkmark in purple + bold. **No raw key names anywhere.** **Verified live** (`/tmp/qa-english.jpeg`).
- Implementation is `t(zh, en)` inline (uiPrefs.tsx), so "missing en falls back to zh, never the key" is structurally guaranteed — the only i18n risk class is *un-wrapped* strings. Asset page, Sidebar, both modals, and the aiTool index/translate pages are fully wrapped (the only Chinese-bearing lines lacking `t(` in the aiTool index are code comments).
- **Prior translate-tab bug is FIXED:** `aiTool/translate/page.tsx` is fully tokenized + i18n'd and renders cleanly.

### 6. Light theme — **PARTIAL / FAIL (blocks PASS)**
- What works (verified live): asset page flips cleanly (white sidebar, white cards, legible dark text, purple `#6B4EFF` preserved — `/tmp/qa-asset-light.jpeg`); `data-theme="light"` is set on `<html>`; theme persists across reload; `aside` (sidebar) computed bg = `rgb(255,255,255)` ✓; VersionModal flips white.
- **What's broken — see 🔴-1 and 🟡-3.** The Create/inspiration page renders **fully dark** in light mode (`/tmp/qa-inspiration-light.jpeg`); computed `main.agent-main` bg = `rgb(13,13,26)`.

---

## Issues Found

### 🔴 Critical (blocks Feature 6 PASS)
1. **Light mode doesn't flip the page background on any /agent page except 我的资产.**
   - Repro: hamburger → 浅色模式 → navigate to 创意 (Create). Whole page is dark.
   - Cause: `src/app/agent/layout.tsx:8` — the shared `<main className="agent-main">` has `background: "#0d0d1a"` hardcoded. Confirmed via computed style: `main.agent-main` bg = `rgb(13,13,26)` while `data-theme="light"`. 我的资产 only looks right because the asset page paints its own root with `tokens.bg` over the main; every page that doesn't (inspiration, etc.) shows the dark base.
   - Fix: drive the main background from the theme token (`tokens.bg`) instead of the literal. One line, but it's the base layer behind the whole app.
   - Owner: **@frontend-dev** — File: `src/app/agent/layout.tsx:8`

### 🟡 Medium (should fix before ship)
2. **API key modal: an existing key cannot be copied without rotating it.** When the modal is reopened for an existing key, GET returns metadata only, so `fullKey` is null and the key row shows "仅在生成时可复制" with **no 复制 button** (verified live). Spec §3.2 describes a 复制 button on the key row as standard. This is a defensible show-once security choice, but the user cost is real: the only way to retrieve the key is 重新生成, which invalidates the old key and breaks live integrations. Surface to Winston for a decision (e.g., keep as-is + clearer copy, or allow one-time reveal).
   - Owner: **@frontend-dev** (+ product call by Winston) — File: `src/components/ApiKeyModal.tsx:194–215`
3. **Light theme is incomplete beyond asset/sidebar/modals.** Hardcoded dark surfaces that do not flip:
   - `src/app/agent/inspiration/page.tsx` — ~7 panels/selects hardcoded `#1a1a2e` / `#111118` / `#14142a` (lines 2019, 2043, 2365, 2962, 2975, 3110, 4181). In light mode these stay dark.
   - `src/app/agent/asset/page.tsx:180` — the time-filter dropdown `boxShadow` is hardcoded `rgba(0,0,0,0.7)` (dark) — spec §6 maps it to `rgba(26,26,46,0.14)` in light.
   - Sidebar toast `boxShadow` `rgba(0,0,0,0.4)` (Sidebar.tsx:385) — same issue, minor.
   - Owner: **@frontend-dev**
4. **globals.css `body { color:#ffffff }` is never flipped for light mode** (confirmed: computed `body` color = `rgb(255,255,255)` under `data-theme="light"`). The theme effect in uiPrefs only sets `background`, not `color`. Any text node that inherits the body color (no explicit color set) is white-on-light = invisible in light mode. Not observed breaking the asset page (it sets explicit colors everywhere), so impact = latent; severity depends on which nodes lack an explicit color. Add a `html[data-theme="light"] body { color: #1A1A2E }` rule (or set it in the uiPrefs effect).
   - Owner: **@frontend-dev** — File: `src/app/globals.css:21`

### 🟢 Minor (nice to have)
1. **Scrollbar stays dark in light mode.** `globals.css:32–43` hardcodes track `#1a1a2e` / thumb `#3a3a5c`; spec §6 wants `#E9EAF2` / `#C5C7D6`. Cosmetic. (@frontend-dev)
2. **Stale env doc.** CLAUDE.md lists `SZYQAI_PASSWORD` but `/api/auth` actually reads `USERS_JSON` / `ACCESS_CODE`. Not a code bug — doc drift; flagging so the next tester doesn't chase a missing var. (@api-dev / Winston)
3. **Active-fill purple tint hardcoded at `0.14` in light** (asset/page.tsx:138,200) where spec §6 maps it to `0.10`. Barely perceptible. (@frontend-dev)
4. **No code-review gate ran for this branch.** `.team/reviews/` has only `.gitkeep`. QA normally follows code review; flagging that this QA ran without that gate. (process note)

## Screenshots (saved to /tmp)
- `/tmp/qa-asset-dark.jpeg` — asset page dark (baseline, "0 条" counter)
- `/tmp/qa-filter-open.jpeg` — time-filter dropdown open
- `/tmp/qa-asset-light.jpeg` — asset page light (correct)
- `/tmp/qa-inspiration-light.jpeg` — **Create page dark in light mode (the 🔴 bug)**
- `/tmp/qa-apikey-modal.jpeg` — API key modal (note "仅在生成时可复制", no copy button)
- `/tmp/qa-hamburger.jpeg` — hamburger popover
- `/tmp/qa-english.jpeg` — full English render

## Recommendation
- [x] **Send back to devs** — fix 🔴-1 (one line in `agent/layout.tsx`) to unblock Feature 6, then re-test light mode on Create + other pages.
- Features 1–5 are mergeable on their own merits; Feature 6 should not ship as "light theme" until the base background and the inspiration-page surfaces flip.
- 🟡-2 (API key copy) needs a Winston product decision.
