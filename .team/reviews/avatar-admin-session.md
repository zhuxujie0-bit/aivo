# Code Review: avatar for admin/password sessions
Date: 2026-06-16
Branch: fix/avatar-admin-session (HEAD 8915dc0)
Diff: origin/main...fix/avatar-admin-session (4 files, +47/-17)

## Verdict
**PASS** — deterministic admin-session avatar fallback is correct; logout/expiry collapse it properly; no new colors/fonts; tsc green. Zero blocking issues. Maintainability nits below are non-gating.

## Skills run
- /code-review (high effort): 2 correctness angles + cleanup angle via parallel finders on the branch diff. Correctness: **0 findings**. Cleanup: 5 maintainability findings (all 🟡/🟢).
- /security-review: **n/a** — this diff touches no API routes, `middleware.ts`, auth logic, payments, or file I/O. It only reads a client-readable cookie in client components. (The `/api/auth/*` routes were read for verification but are unchanged by this branch.)

## What the change does
Admin/password login (`/api/auth/route.ts`) sets `szyqai_auth` + `szyqai_user` but no `engintel_uid`, so `/api/user/me` returns 401 → the avatar was null → placeholder icon. This branch falls back to seeding the deterministic AbstractAvatar from the client-readable `szyqai_user` (username) cookie. Phone-login (200) behavior is unchanged (phone stays the primary seed). `getCookie` is promoted to a single shared export in `AbstractAvatar.tsx` and the local duplicate in `UserAvatar.tsx` is removed.

## Findings

### 🔴 Blocking (must fix before QA)
None.

### 🟡 Should fix (non-gating — recommend follow-up, does not block QA)
1. **Auth-session-shape logic scattered across 3 view files (altitude)** — `Sidebar.tsx:92-104`, `UserAvatar.tsx:38-50 & 54-70`, `userCenter/page.tsx:201`.
   The "on 401, seed from `szyqai_user` cookie" rule is encoded in the view layer in 4 places. The deeper fix is for `/api/user/me` to return admin identity so all clients stay on one contract. The dev already flagged this as api-dev work (see note below). When that lands, these 4 fallback branches become dead code to hunt down.
   - Owner: @api-dev (proper fix) — frontend fallback is acceptable as an interim.
2. **Duplicated cookie→user logic could be one helper (simplification)** — `UserAvatar.tsx:38` (mount effect) and `:54` (focus `check`) now hold near-identical phone-then-username readers; `Sidebar.tsx:103` repeats a third variant. A shared `readSessionUser(): {phone,nickname}|null` would prevent the two `UserAvatar` effects from drifting (e.g. if admin `avatarUrl` is later added to only one).
   - Owner: @frontend-dev
3. **`getCookie` placement (reuse/placement)** — `AbstractAvatar.tsx:44`. A generic browser-cookie parser now lives in a presentational component, so `Sidebar` imports `AbstractAvatar` just for the cookie util. `src/lib/` (alongside `logout.ts`, `supabase.ts`) is the conventional home. Moving it keeps `AbstractAvatar` purely presentational and gives non-avatar code a sane import path.
   - Owner: @frontend-dev

### 🟢 Nice to have / nits
1. **userCenter fallback is inert today (intentional, correct-by-construction)** — `userCenter/page.tsx:201`. Admin 401 hard-redirects to `/login` before this line runs, and phone users have no `szyqai_user` cookie, so the fallback never produces a value yet. The dev documented this in-code; keeping it consistent with the sidebar is the right call. No action.
2. **Defense-in-depth note (verified safe)** — the avatar now keys off the client-readable `szyqai_user` rather than a 200 from `/api/user/me`. Verified this cannot show a stale "logged-in" avatar: `/api/auth/logout/route.ts` explicitly clears `szyqai_user` (both httpOnly and non-httpOnly variants, `path:"/"`), and `szyqai_user` shares the exact 7-day `maxAge` of `szyqai_auth`, so they expire together. The avatar is cosmetic only — route access is still gated by `szyqai_auth` in `middleware.ts`, which this diff does not touch.

## Out of scope (correctly deferred, not regressions)
- Legacy `ACCESS_CODE` login path sets only `szyqai_auth` (no `szyqai_user`) → still shows placeholder. Pre-existing; this branch targets the USERS_JSON admin path.
- Making `/api/user/me` return admin identity (the deep fix for finding 🟡1) — api-dev work, flagged for Winston.

## Checks
- [x] tsc --noEmit passes — ran clean on the actual branch (isolated worktree).
- [x] No new protected routes — diff adds none; `middleware.ts` untouched (correct).
- [x] No new colors/fonts — diff adds only `getCookie` (pure logic). No hex/font literals introduced. (Note: the pre-existing `PALETTE` in AbstractAvatar already carries purple-family tones beyond the 4 locked tokens, but it is unchanged by this branch — out of scope.)
- [x] No needless duplication of helpers — grep confirms a single `getCookie` definition + single `document.cookie` access after the diff; the branch *removes* a duplicate. (Cross-file dedup of the fallback pattern itself is 🟡2, non-gating.)
- [x] Edits to shipped files don't break existing callers — `getCookie` had no prior external importers; the userCenter `nickname → profile?.nickname` swap is inert (phone wins in `avatarSeed`; admin is redirected); falsy-zero credits handled; no SSR/hydration mismatch.

## Verification notes
- Run on an isolated detached worktree of the branch (main untouched); reviewer made no source edits.
- No browser/Preview MCP available this session → NO screenshot and NO console-error check were performed. Visual render of the admin-session avatar and console cleanliness must be confirmed by @qa-tester.
