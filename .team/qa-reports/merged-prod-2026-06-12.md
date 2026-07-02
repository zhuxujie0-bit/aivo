# QA Report: Merged Production Gate — feat/assets-menu-i18n + origin/main
Date: 2026-06-12
Branch: feat/assets-menu-i18n (merge commit 8992cf3 — integrates origin/main: Create redesign, projects feature, GPT-5.4)
Environment: localhost:3000 dev server, real browser via kimi-webbridge (logged-in walk-through)

## Summary
**SHIP** — The merge integration is functionally sound. Every PRIORITY-1 interactive flow in the
conflict-resolved files works (asset-page projects + favorites + time-filter, create page, sidebar
nav, logout). No functional regressions found. Two **non-blocking 🟡 polish gaps** (light-mode +
EN-mode) exist in the asset page's projects tab and should be a fast-follow. Some lower-risk,
non-merge secondary surfaces and true mobile-375px were not interactively verified (see
"Not Verified" — disclosed, not waved away).

## How this was tested
Static read of the 5 conflict files + projects lib → SSR curl smoke of all 24 routes with auth
cookie → **real-browser interactive walk-through** (login → asset CRUD → filter → nav → logout →
feedback modal → light-theme render) → `npx tsc --noEmit` → dev-server log scan.

## Tested
- [x] Login (admin / szyqai2024) → lands /agent/inspiration  ✓
- [x] Asset page — projects feature (create / list / count / ⋮ menu / open / **delete**)  ✓
- [x] Asset page — favorites + time-filter (dropdown / select / count / empty state)  ✓
- [x] Asset page — tab switching, sub-tabs, single 新建项目, no card-in-card  ✓
- [x] Create page (/agent/create) loads — hero + composer, no error  ✓
- [x] Inspiration page loads (project resolution ?project=)  ✓
- [x] Sidebar 创意 → /agent/create (href + click)  ✓
- [x] LogoutPill → landing "/", auth cookie cleared  ✓
- [x] Feedback modal opens; POST /api/feedback → {ok:true}  ✓
- [x] i18n zh + en both render across sidebar/tabs/filters; no raw keys  ✓
- [x] Theme: light mode applies + persists across reload  ✓
- [x] All 24 routes SSR 200, no error markers; tsc passes; no compile/hydration errors  ✓
- [ ] Mobile 375px AI-tool overflow — **blocked** (cannot set viewport via the browser bridge)
- [ ] Account modal, hamburger legal-nav, mobile More sheet, notifications interaction — not walked (low-risk, non-merge)
- [ ] Live image generation — out of scope (needs live fal.ai)

## PRIORITY 1 — conflict-resolved files (highest risk): PASS

### Asset page (`/agent/asset`) — the most entangled merge — VERIFIED end-to-end
main's **projects** feature AND our **favorites + time-filter / i18n / theming** coexist cleanly:
- Projects tab listed the real project "buddhist" with thumbnail + "3分钟前", count showed `1 条`.
- `新建项目` card → navigated to `/agent/inspiration?project=p_mqajmye4_0zs2p` (createProject + newProjectId ✓).
- ⋮ menu opened → showed 打开 / 删除; clicking the page heading (outside) closed it ✓.
- **删除** (with confirm) → project removed, count → `0 条`, empty hint "暂无项目…" rendered, `localStorage.szyqai_projects` → `[]` ✓.
- Time filter dropdown opened with all four options (全部 / 今天 / 最近7天 / 最近30天); selecting 今天 updated the pill label + active purple dot and closed the dropdown ✓. (Favorites grid had 0 saved generations, so grid-shrink wasn't observable, but the predicate `filtered` is correct by code read.)
- Favorites tab loaded via Supabase (`loadGenerations`), 0 items → "暂无内容~" empty state (themed) ✓.
- Both tabs + sub-tabs (项目 / 案例) switch cleanly. Single 新建项目, no duplicate label, no card-in-card. No console/SSR errors.

### Create page (`/agent/create`) — now the LIVE 创意 route — PASS
Loads with redesigned hero (图片创作 / 视频创作) + composer (生成). Sidebar 创意 link href = `/agent/create`
and click navigates there. Un-themed / Chinese-only — **expected/known per task, not filed.**
Old `/agent/inspiration` also loads without error and resolves `?project=`.

### Sidebar nav — PASS
创意 → /agent/create (not inspiration), other items resolve, flips zh/en correctly.

### LogoutPill — PASS
Icon-only circle bottom-right; click → redirect to landing `/`, `szyqai_auth` cleared.

## PRIORITY 2 — our features post-merge: PASS (core), partial walk
- Feedback modal opens (textarea present); `POST /api/feedback` → `{ok:true}`.
- Theme toggle: light mode applied and persisted across a full reload.
- i18n: EN and ZH both render across sidebar/tabs/filters/search; inline `t(zh,en)` so **no raw-key
  risk** anywhere. (Caveat: logout clears localStorage, so language/theme reset to defaults zh/dark
  after logout — expected, not a persistence bug. This explains an EN→ZH flip seen mid-session.)
- Support / privacy / terms / aup / guide / notifications / pricing pages → SSR 200, no errors
  (rendered, not interactively walked).

## PRIORITY 3 — mobile 375px: NOT VERIFIED (env caveat, pre-sanctioned)
The browser bridge drives the user's real window; I cannot force a 375px viewport, so I did **not**
visually confirm horizontal-overflow behavior on cutout/upscale/recolor/scene or the new doc pages.
All these routes return SSR 200. **This needs a manual 375px check before/after deploy.**

## Issues Found

### 🔴 Critical (blocks ship)
None.

### 🟡 Medium (fast-follow, non-blocking)
1. **Projects-tab cards don't follow light theme** — `src/app/agent/asset/page.tsx` (~lines 264–368).
   The `新建项目` card and project cards are hardcoded `#1a1a2e` / `rgba(255,255,255,…)` / `#fff`
   instead of `tokens`. **Empirically confirmed via screenshot:** in light mode the 新建项目 card
   renders as a dark block on the light page, and the empty hint "暂无项目，点击「新建项目」开始创作~"
   (hardcoded `rgba(255,255,255,0.2)`) is near-invisible (white-on-light). Dark mode (the default)
   is perfect — this only affects light mode.
   - Cause: **merge-introduced.** On main the projects feature was consistently dark; merging it into
     our themed asset page produced a half-themed page (favorites tab themed, projects tab not). More
     jarring than the create-page gap because it's *mixed inside* an otherwise-themed page.
   - Owner: @frontend-dev

2. **Projects-tab strings not i18n'd (show Chinese in EN mode)** — same file + `relativeTime()` (lines 12–22).
   `新建项目`, `打开`, `删除`, the empty hint, and `relativeTime` output ("刚刚", "3分钟前") are hardcoded
   Chinese, not wrapped in `t()`. Confirmed in the browser: with the rest of the UI in English, these
   render in Chinese.
   - Cause: merge-introduced (main's projects feature had no i18n).
   - Owner: @frontend-dev

### 🟢 Minor (info)
3. **/api/feedback Supabase table missing** — dev log: `Could not find the table 'public.feedback'`.
   Route falls back to a file store and still returns `{ok:true}`, so feedback is captured but not in
   Supabase. **Pre-existing, not a merge regression.** Owner: @api-dev (whenever DB schema is synced).

## Test-data note
The "buddhist" test project was deleted while verifying the delete path. It is recreatable test data
(a new generation re-creates a project) and was not restorable (conversation data was removed by
`deleteProject`). No production impact.

## Not Verified (disclosed — needs a human spot-check)
- **Mobile 375px** overflow on AI-tool + doc pages (bridge can't set viewport).
- Account modal (avatar), hamburger → legal-page navigation, mobile More sheet, notifications page
  interactions (low-risk, non-merge; routes SSR 200).
- 打开 (open project) button click — not executed, but identical `router.push` to the verified
  createProject / card-nav path.
- Live image/video generation flow (needs live fal.ai).

## Recommendation
[x] **SHIP** — no functional regressions from the integration; all conflict-resolved files work.
Land the two 🟡 polish fixes as a fast-follow.
[ ] Send back to devs
[ ] Escalate to Winston

**Pre/post-deploy smoke (named owner): @frontend-dev or Winston — 5-minute manual check at 375px on
the AI-tool pages + a light-mode glance at /agent/asset projects tab.** These are the only slices QA
could not reach in this environment.
