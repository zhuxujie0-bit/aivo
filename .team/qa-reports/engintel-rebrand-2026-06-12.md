# QA Report: ENGINTEL Rebrand — Logo + Phone-OTP Login + Account Modal
Date: 2026-06-12
Branch: `feat/engintel-rebrand` (changes present as **uncommitted working-tree edits**; HEAD == `main` 6918b59)
Tester: qa-tester
Method: static review + `tsc` + `curl` API probing + viewing static assets + **live browser walk-through** via kimi-webbridge on `localhost:3000`

## Summary
**SHIP** — Both feature areas work. Logo rebrand renders correctly in dark + light with no white box and no invisible wordmark; UI chrome stays purple with no orange leak from the rebrand; access-code login, account modal (honest 401 placeholders), and logout all verified live. Backend SMS/account routes are correctly wired, validated, and gated. 0 critical, 0 medium, 5 minor/notes. The only things NOT verifiable in QA are the real-SMS send + OTP round-trip (needs a real phone on deployed env) and a pixel-true 375px render (the webbridge can't resize the user's window) — both addressed below with the evidence I do have.

## Tested
- [x] `tsc --noEmit` — passes (exit 0)
- [x] Login page — dark theme (live screenshot)
- [x] Login page — light theme (live screenshot, confirms `engintel-logo-light.png` swaps in)
- [x] Login page — zh + en strings
- [x] Access-code login (admin / szyqai2024) → lands on `/agent/inspiration` (live)
- [x] Sidebar orange atom mark renders (live)
- [x] VersionModal lockup renders (auto-shown on entry; dark lockup on dark card — legible)
- [x] Account modal — access-code session → honest "即将上线 / Coming soon" placeholders, NOT an error (live screenshot)
- [x] Logout → returns to `/` landing (live)
- [x] Logo assets — viewed each PNG/SVG directly: transparent bg, orange atom, orange i-dot preserved
- [x] Orange-leak scan across `src/` — no orange introduced into UI chrome by the rebrand
- [x] Display-text rebrand (posterGeneration SZYQAI→ENGINTEL)
- [x] API contract: `/api/auth`, `/api/account`, `/api/sms/send`, `/api/sms/verify` (curl, all expected statuses)
- [x] proxy.ts route registration (`/api/account` PROTECTED; `/api/sms/*` PUBLIC)
- [x] Dev server log — zero runtime errors across the session
- [~] Mobile 375px — verified by box-model analysis + responsive card render; could NOT capture a true 375 viewport (tooling limitation, see Minor #1)
- [~] Real phone-OTP round-trip — could NOT test (no SMS receipt in QA; see Minor #2)

## Live evidence (statuses observed in dev log)
```
POST /api/auth            200  (admin/szyqai2024 login)
POST /api/auth            401  (bad password)
GET  /api/account         401  (access-code session — clean, not 500)
POST /api/sms/send        400  (bad phone)
POST /api/sms/verify      400  (bad input)
POST /api/sms/verify      401  (valid phone, no code on record) — 1140ms app-code = real Supabase round-trip
POST /api/auth/logout     200
GET  /agent/inspiration   200  (post-login redirect)
```
- `/api/account` without auth → 307 redirect to `/login` (proxy gate working).
- `/api/sms/send` without auth → 400 (reached the route, i.e. PUBLIC — not redirected). Correct.
- SVG mark served `200 image/svg+xml`; contains only `#FD7413` paths, **no `<rect>` / white fill** → no white box on any background.

## Issues Found

### 🔴 Critical (blocks ship)
None.

### 🟡 Medium (should fix before ship)
None.

### 🟢 Minor / Notes (non-blocking)
1. **Mobile 375px not pixel-verified (tooling, not a defect).** kimi-webbridge drives the user's real (1680px) browser and `window.resizeTo` is blocked, so I could not render a true 375px viewport. Verified instead by the box model: login card is `width:420, maxWidth:100%`; at 375px the card is ~335px wide, and its fixed-width children (`+86` box 64px, `获取验证码` button 118px) plus gaps sum well under that — no overflow is possible, and `maxWidth:100%` prevents horizontal scroll. The card render at ~420px is clean. Confidence high; recommend a quick real-device glance post-deploy.
2. **Real phone-OTP round-trip not testable in QA.** No SMS receipt available locally. Verified everything up to the send: phone validation (bad → error), 60s countdown wiring, 6-digit field, `429`/`400`/`500` handling, and POSTs to `/api/sms/send` + `/api/sms/verify`. Aliyun creds + `SUPABASE_SERVICE_ROLE_KEY` + `SMS_CODE_PEPPER` are present in local `.env.local` and exist in Vercel — the real send + verify must be smoke-tested once on the deployed env.
3. **Supabase "tables exist" is inferred, not proven.** The `sms/verify` 401 and the 1140ms app-code time show Supabase is **reachable** and the clean no-code path works, but the helper (`getLatestUnexpiredSmsCode`) returns `null` on *any* error — so a missing `sms_codes`/`users` table would also surface as 401. Confirm the contract's SQL (users + sms_codes tables, RLS, service-role) was actually run in the Supabase project before relying on real phone login in prod.
4. **VersionModal uses the dark lockup unconditionally (intentional §3.3 deviation).** The modal's image card is a hardcoded dark gradient, so `engintel-logo-dark.png` (white wordmark) is used in both themes — the light variant's near-black text would vanish on that card. Documented in-code with a comment. Verified legible in light mode live. Correct call; noting for the record.
5. **Pre-existing, out-of-rebrand-scope (not introduced by this branch):**
   - `/agent/inspiration` internal panel renders hardcoded Chinese even with `lang=en` (the left rail + modals ARE i18n'd). Pre-existing i18n gap, not a rebrand regression.
   - Orange decorative gradients exist in `enterprise/Hero.tsx` (`#f59e0b→#f97316`) and `create/CreateHero.tsx` (rainbow title) — pre-existing marketing decoration, **not** in this branch's modified-file set, not the logo orange. Flagging only so it isn't mistaken for an orange leak.

## Intentional LEAVE refs — verified untouched (per spec §2, do NOT re-flag)
The stray-`SZYQAI` scan correctly surfaces only spec-sanctioned functional refs that must stay:
- Auth cookie `szyqai_auth`, user cookies `szyqai_user*`, storage keys `szyqai_*` (renaming orphans saved work).
- Referral code `SZYQAI8` + `INVITE_URL` (`szyqai.com`) in `invite/page.tsx`.
- `components/LandingPage 2.tsx` (`SZYQAI`, `© 2025 SZYQAI`) — known-dead duplicate file, confirmed not the live landing (`LandingPage.tsx` already says ENGINTEL). Ignore per task.
No stray visible "SZYQAI" remains in any live-rendered UI.

## Screenshots (local, this session)
- `/tmp/qa-login-dark.png` — login dark, lockup legible
- `/tmp/qa-login-light.png` — login light, `logo-light` swapped in, wordmark legible
- `/tmp/qa-login-mobile.png` — login card render (clean)
- `/tmp/qa-inspiration-light.png` — logged-in, sidebar orange mark + VersionModal lockup
- `/tmp/qa-account-modal.png` — account modal, honest "Coming soon" placeholders

## Recommendation
- [x] **Ready to merge / SHIP** (with the 2 deploy-env smoke tests below run after deploy)
- [ ] Send back to devs
- [ ] Escalate to Winston

### Post-deploy smoke checklist (cannot be done in QA)
1. Real phone → receive SMS → enter 6-digit code → lands in `/agent/...`; confirm `engintel_uid` cookie set and account modal then shows the real phone/credits/join-date.
2. Confirm the `users` + `sms_codes` tables (+ RLS + service-role) from the contract SQL are created in the Supabase project.
3. One real-device glance at `/login` at 375px.
