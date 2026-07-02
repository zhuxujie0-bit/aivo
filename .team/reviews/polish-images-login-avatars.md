# Code Review: Images-tab fix · Login motion BG · Abstract avatars
Date: 2026-06-16
Branch: polish/images-login-avatars
Diff: origin/main...polish/images-login-avatars (7 files, +184/-22)

## Verdict
PASS (re-review 2026-06-16, commit `2f9b0a0`) — the 🔴 Sidebar seed blocker is resolved. Sidebar now seeds the avatar from `/api/user/me` (same endpoint/field userCenter uses), so both the 36px sidebar and 80px account avatars render the identical identicon for a given user. tsc clean, logged-out placeholder preserved (401 → null → person SVG), no other files regressed. Handed to @qa-tester.

_(Original verdict: CHANGES REQUESTED — Sidebar identicon seeded from cookie `szyqai_user_phone` that no login flow ever sets, so the avatar never rendered in the sidebar. Fixed — see Re-review at bottom.)_

## Skills run
- /code-review: ran on the branch diff. One blocking correctness/functionality finding (Sidebar phantom-cookie seed), two non-blocking notes (dead `UserAvatar`, out-of-scope avatarUrl). All other dimensions pass.
- /security-review: n/a — no API routes, middleware, auth logic, payments, or file I/O changed. Pure client-side (components + globals.css). Polish-only constraint satisfied.

## Findings

### 🔴 Blocking (must fix before QA)
1. **Sidebar identicon never renders — seeds from a cookie that is never set** — `src/components/Sidebar.tsx:102-105`
   - `read("szyqai_user_phone")` drives `avatarUser`. Repo-wide grep confirms **no backend route sets `szyqai_user_phone` or `szyqai_user_name`** — they are only *cleared* on logout. The real login flows (`/api/sms/verify`, `/api/auth/wechat/*`, legacy `/api/auth`) set only `szyqai_auth`, `engintel_uid`, and legacy `szyqai_user`.
   - Result: `avatarUser` is always `null` → the new `<AbstractAvatar>` branch is dead → the sidebar always shows the old person-SVG placeholder, even for logged-in users. Task 3's sidebar deliverable does not function.
   - This directly fails the spec's QA acceptance line: *"verify same phone → identical avatar across sidebar + account page."* It is not a regression (users see the same placeholder as before), but a core deliverable is non-functional, so it must not pass to QA.
   - **Fix:** seed the sidebar avatar from `/api/user/me`, not a cookie. Sidebar already calls `/api/user/me` on mount for `balance` — read `phone` (and optionally `nickname`) off that same response and feed `avatarSeed(phone, nickname)`. `userCenter` seeds from `profile.phone`, which is the **masked** value returned by `/api/user/me`; using the same endpoint's `phone` in the sidebar guarantees both surfaces produce the *identical* seed and therefore the *identical* avatar. Do NOT seed from `engintel_uid` — that cookie is set, but the user-id seed would not match userCenter's phone seed and the two avatars would differ (re-breaks the same spec line).
   - Owner: @frontend-dev

### 🟡 Should fix
(none required for this gate — see notes below)

### 🟢 Nice to have / nits
1. **`UserAvatar.tsx` is dead code** — grep shows it is never imported or rendered anywhere (only the doc-comment mentions it). The live avatar paths are Sidebar's own 36px block and `userCenter`'s 80px block. The `avatarUrl`-override + `AbstractAvatar` polish added to `UserAvatar` therefore never executes. Harmless, and the file changes are correct if it is ever mounted — but the spec called `UserAvatar` "the single source of truth," whereas the live code bypasses it. Flagging so it isn't mistaken for the wired path. No action needed for this polish.
2. **avatarUrl override not wired into Sidebar/userCenter — correctly out of scope.** Neither surface ever displayed the uploaded photo before this change (userCenter showed an initial; sidebar showed a person SVG), so showing the identicon there is no regression. The single-source generator (`AbstractAvatar` + `avatarSeed`) is correctly the fallback, and the main `UserAvatar` button + dropdown still honor `avatarUrl`. Do not "fix" this — it's an acceptable follow-up the spec did not ask for.

## Checks
- [x] tsc --noEmit passes (exit 0 on branch)
- [x] No server changes — no routes / middleware / lib API touched; security-review n/a
- [x] No new colors/fonts — palette confined to the 6 approved purple tones + `#1a1a2e` base + `rgba(107,78,255,...)` = `#6B4EFF`; no new fonts (the removed `'Inter'` reference reduces, not adds, font usage)
- [x] Single source of truth — `AbstractAvatar` + `avatarSeed` defined once, imported by all call sites (no copy-paste)
- [x] Reduced-motion guard present — `@media (prefers-reduced-motion: reduce)` disables `loginGlowA`/`loginGlowB`
- [x] LoginModal click-to-close preserved — glow layer `pointerEvents:none` + `zIndex:0`, card `zIndex:1` with `onClick stopPropagation` (line 452); overlay `handleClose` still fires
- [x] MasonryShowcase filter correct — image tab now `!c.video` (13 image cards), video tab unchanged (3 cards); waterfall reflows automatically
- [ ] Edits to shipped files don't break existing callers — PASS except the Sidebar blocker above (feature non-functional, not a crash/regression)

## Re-review (2026-06-16, commit `2f9b0a0`) — RESOLVED ✅
Finding #1 fixed. `src/components/Sidebar.tsx`:
- The dead cookie effect reading `szyqai_user_phone`/`szyqai_user_name` is deleted.
- Avatar seeding is folded into the existing `/api/user/me` fetch (already pulling `balance` on mount): on 200 it sets `avatarUser = { phone: d.phone || "", nickname: d.nickname || "" }` and feeds `avatarSeed(...)`.
- Matches userCenter: both seed from `/api/user/me`'s masked `phone` + `nickname`, so the same user renders the identical avatar across sidebar (36px) and account page (80px). Did not use `engintel_uid` (correct — would have mismatched userCenter).
- Logged-out preserved: `/api/user/me` 401s → `r.ok ? r.json() : null` → `avatarUser` stays null → person-SVG placeholder renders, unchanged.

Re-diff confirmed only the 7 expected files changed; no collateral edits. `npx tsc --noEmit` passes (exit 0). No new findings.

**Verdict: PASS → handed to @qa-tester.**
