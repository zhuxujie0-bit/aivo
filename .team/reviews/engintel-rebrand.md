# Code Review: ENGINTEL rebrand + phone-OTP login

Date: 2026-06-12
Branch: feat/engintel-rebrand
Diff: working tree vs main (branch HEAD == main; all changes uncommitted + untracked)
Scope: 11 modified files (+393/-295) + untracked new files (`src/lib/otp.ts`, `src/lib/sms.ts`, `src/app/api/sms/send`, `src/app/api/sms/verify`, `src/app/api/account`, `public/brand/*`, scripts)

## Verdict
**PASS** — mergeable to production, **conditional on the service-role deploy gate below being confirmed by Winston.** No code blockers. All of the task's explicit must-haves are met; remaining findings are 🟡/🟢.

## Skills run
- `/code-review`: manual dimensional review performed. **Caveat:** the entire OTP/auth surface (`otp.ts`, `sms.ts`, `sms/send`, `sms/verify`, `account/route.ts`) is **untracked**, so the `git diff`-based automated skills have **no visibility** into those files. Coverage on them is my manual review, not the skill. Tracked files (login page, supabase.ts, proxy.ts, AccountModal, Logo, etc.) reviewed against the diff.
- `/security-review`: auth/routes/secrets touched → reviewed manually across the OWASP-relevant surface (auth bypass, IDOR, injection, secret exposure, PII-in-logs, cookie flags, rate-limit). Same untracked-file caveat applies — the new route + lib files were covered by hand.

## Task must-haves — all verified
- ✅ `/api/sms/send` + `/api/sms/verify` are **PUBLIC** — confirmed NOT in `proxy.ts` PROTECTED_PREFIXES.
- ✅ `/api/account` is **PROTECTED** — added to PROTECTED_PREFIXES.
- ✅ Access-code login (`/api/auth`) unchanged and intact; old `/api/auth/send-code` + `/api/auth/verify-code` fully removed (no dangling refs).
- ✅ OTP stored **hashed** (`sha256(phone:code:pepper)`), never plaintext; **constant-time** compare via `timingSafeEqual` (with length guard).
- ✅ Rate-limit on send: ≤1/60s cooldown + ≤5/rolling-hour, per phone.
- ✅ Attempt cap on verify: 5; 5-min expiry on codes.
- ✅ No SMS/code/secret leakage — code never returned to client, never logged; Aliyun/Supabase errors logged server-side only, generic messages to client.
- ✅ Phone masking in AccountModal (`maskPhone` → `138****8888`).
- ✅ `getSupabase()` prefers `SUPABASE_SERVICE_ROLE_KEY`; service role is **server-only** (never `NEXT_PUBLIC`, only referenced in `src/lib/supabase.ts`).
- ✅ Brand-lock: orange mark (`engintel-mark.svg` fill `#FD7413`) is the approved official-mark exception; **all UI chrome stays purple** (`#6B4EFF` / `#9B6BFF` / `rgba(107,78,255,*)`). No new orange in buttons/gradients/borders. No new fonts.
- ✅ Logo swap clean: `LogoMark`/`LogoWordmark` signatures preserved → all 8 call sites (Sidebar, QueuePanel, LandingPage, brand, poster, not-found, VersionModal-removed) compile and work.
- ✅ AccountModal handles 200 (real user) AND 401 (access-code session) gracefully; SSR-safe (`UiPrefsProvider` wraps the whole app at root `layout.tsx`; context has a non-throwing `DEFAULT_VALUE`).
- ✅ `npx tsc --noEmit` passes (exit 0).

## Findings

### 🔴 Blocking
None.

### 🟢 Pre-merge DEPLOY GATE (config — Winston must confirm; not a code defect)
This is the single highest-consequence item. `getSupabase()` silently falls back:
```
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
```
- If `SUPABASE_SERVICE_ROLE_KEY` is **unset in prod**: either login breaks (RLS blocks anon on the new tables), **or** — if the contract's DEV-ONLY anon RLS policies were applied — **every phone number + code hash becomes world-readable through the public `NEXT_PUBLIC_SUPABASE_ANON_KEY`.**
- **Before merging to prod, confirm BOTH:** (1) `SUPABASE_SERVICE_ROLE_KEY` is set in Vercel prod env, AND (2) the DEV-ONLY anon policies from `.team/contracts/sms-accounts.md` lines 122-125 are **NOT** applied to the prod Supabase project (RLS enabled, no anon policy).
- Owner: @winston (env/Supabase config) — code is correct; this is a deployment checklist item.

### 🟡 Should fix (not blocking, recommend before/shortly after merge)
1. **OTP uses `Math.random()`** — `src/lib/otp.ts:16` `generateCode()` uses `Math.floor(Math.random() * 1_000_000)`. `Math.random()` is not a CSPRNG; an attacker collecting codes sent to their own phone can recover V8's PRNG state and predict codes issued to others. One-line fix: `crypto.randomInt(0, 1_000_000).toString().padStart(6, "0")` (you already import from `crypto`). — Owner: @api-dev
2. **SMS-pumping / toll-fraud cost vector + send-side TOCTOU** — `/api/sms/send` is public and per-phone rate-limited, but (a) there is **no global cap / CAPTCHA**, so an attacker iterating many phone numbers can burn Aliyun SMS quota and incur real cost; and (b) the cooldown check is non-atomic — `getRecentSmsActivity` → check `lastSentAt` → `insertSmsCode` is a read-then-write with no DB constraint, so N concurrent sends to the **same** phone all read the same `lastSentAt`, all pass the 1/60s gate, and all insert, bursting past the per-phone cooldown and amplifying (a). Mitigations: a global/IP send budget or a Turnstile/CAPTCHA on send, and/or a DB-level uniqueness/window constraint to make the cooldown atomic. — Owner: @api-dev
3. **`incrementSmsAttempts` read-modify-write race (verify side)** — `src/app/api/sms/verify/route.ts:43-44` reads `row.attempts` then writes `current + 1`. Concurrent wrong-code submissions can interleave and undercount, letting an attacker exceed the 5-attempt cap via parallelism. Combined with the 10^6 space the practical brute-force risk stays low, but an atomic DB-side increment (RPC / `update ... set attempts = attempts + 1`) would close it. — Owner: @api-dev
4. **Unsigned `engintel_uid` session cookie (defense-in-depth)** — `/api/account` trusts an unsigned UUID cookie. The gate cookie `szyqai_auth=valid` is a static shared constant any client can set, and `engintel_uid` carries no integrity binding, so account access reduces to "present a valid user UUID." Practically unreachable (v4 UUIDs are 122-bit random and never exposed to other clients), so **not a 🔴**, but signing the uid (HMAC) would harden it. — Owner: @api-dev
5. **`SMS_CODE_PEPPER` optional** — if unset, a DB-read attacker can brute-force a 6-digit code from a leaked hash (phone-salted only). Documented in the contract; recommend setting it in prod. — Owner: @winston (env)

### 🟢 Nice to have / nits
1. **Rate-limit ledger weakened by `deleteSmsCode` on success** — verify deletes the used code row, which also removes it from the hourly `getRecentSmsActivity` count. A successful login isn't abuse, so impact is negligible; noting for completeness. — @api-dev
2. **`/api/account` returns the full unmasked phone in JSON** — correct (it's the user's own account; masking is a UI concern), just confirming this is intentional. — no action
3. Brand assets are new files under `public/brand/` (no shipped asset overwritten) — compliant with the asset rule. ✅

## Checks
- [x] tsc --noEmit passes (exit 0)
- [x] New protected route `/api/account` registered in proxy.ts; `/api/sms/*` correctly left PUBLIC
- [x] No new colors/fonts outside brand lock (orange mark is the approved official-mark exception; UI chrome stays purple)
- [x] No needless duplication — supabase helpers refactored/reused, not copied; login styles consolidated
- [x] Edits to shipped files don't break existing callers (Logo signatures preserved; all 8 call sites verified; SSR providers present at root)
- [ ] **DEPLOY GATE (Winston):** SERVICE_ROLE_KEY set in prod AND dev-only anon RLS policies NOT applied — confirm before merge
