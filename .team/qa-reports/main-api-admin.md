# Static Security + Wiring Audit — API Routes, Middleware, Admin

**Scope:** ALL `src/app/api/**` routes, the routing middleware (`src/proxy.ts`), the user/admin auth APIs, and the admin surface.
**Source:** git worktree at `origin/main` — `/tmp/szyqai-qa-main` (deployed code). HEAD `7d5d94f` (Merge #48, deploy/console-v2-fixes).
**Method:** Static read-only. No server started. 85 route files enumerated and audited.
**Auditor:** sole auditor for this area.

---

## TL;DR

- **Severity counts:** 🔴 1 CRITICAL-grade (admin-gate forgery — the admin facet of A1) · 🔴 HIGH ×4 · 🟠 MEDIUM ×3 · 🟡 LOW/INFO ×8. Confirmed by **three independent sole-auditor passes** over the same worktree (`7d5d94f`) that all converged on the identical core findings (A1–A4), plus direct spot-verification of A1/A2/A3/A4 and the `requireAdmin`-coverage claim against source. No issue is purely cosmetic — the top items are real, reachable abuse paths.
- **ADMIN_PASSWORD verdict:** ✅ **FAIL-CLOSED (secure).** With `ADMIN_PASSWORD` empty/unset, `verifyAdminCredentials()` returns `false` → admin **login is impossible**. There is **no** "empty password" or "any password" bypass. Compare is constant-time. **However** this protects only *login*; the admin *gate* itself is a static forgeable cookie (Finding A1) — that is the real admin exposure, and it is independent of the password.
- **Top security issues:** (A1) the user **and** admin gates are static, guessable, forgeable cookie *values* (`szyqai_auth=valid`, `engintel_admin=valid`), not signed tokens; (A2) paid compute **fails open** to free/unmetered when no signed uid is present — combine with A1 = unlimited free fal.ai/OpenAI billed to the operator; (A3) **SSRF** in `/api/extract-video`; (A4) `/api/api-key/rotate` mints+discloses a shared platform key to any gated caller.

**Good news first (confirmed defenses):** `proxy.ts` is the correct Next 16 middleware filename (the gate **is** wired). `engintel_uid` identity cookie is **HMAC-signed, fail-closed** (`session-cookie.ts`). Alipay notify does RSA2 verify + app_id + amount checks + idempotent RPC + server-side pricing. Every `/api/admin/*` method calls `requireAdmin()` (defense-in-depth). Owner-scoping is correct on projects, generations, user/me, credits, spokesperson, payment/status. SSRF allowlist (`isAllowedImageHost/MediaHost`, https-only, host-suffix) is applied on the server-fetch routes. SMS has cooldown + hourly cap + hashed+peppered codes + 5-attempt lockout.

---

## HIGH

### A1 — User AND admin auth gates are static, forgeable cookie *values* (not signed)
**Severity:** 🔴 HIGH (admin path is arguably CRITICAL)
**Location:** `src/proxy.ts:33-34,59-60`; `src/lib/admin-auth.ts:12-13,49-51`; `src/app/api/auth/route.ts:25`; `src/app/api/admin/auth/route.ts:27`
**Expected:** Reaching a protected or admin route should require an unforgeable, server-signed credential.
**Actual:** The gate accepts a hardcoded constant: user → `szyqai_auth === 'valid'`; admin → `engintel_admin === 'valid'`. `httpOnly` only blocks JavaScript *reading* a cookie — it does **not** stop a client from *setting* one. Anyone can send `Cookie: szyqai_auth=valid` (or `engintel_admin=valid`) on a raw HTTP request and pass the gate. The admin path then reaches every `/api/admin/*` handler and the `/admin` console (read all-user PII, mutate credits/users/packages/site-content).
**Root cause:** Gate authorization is a shared constant, not a per-session signature. (The *identity* cookie `engintel_uid` IS HMAC-signed — the design simply never extended that to the gate.)
**Why login being fail-closed doesn't save it:** `verifyAdminCredentials` is only consulted at `POST /api/admin/auth`. The gate check (`proxy.ts:34`, `hasAdminCookie`) just compares the cookie to the literal `"valid"` — it never re-checks the password — so a manually-set cookie sails through regardless of whether login is possible.
**Fix:** Sign the gate cookies with the existing `SESSION_SECRET` HMAC pattern (`signUid`/`verifyUid`), or drop `engintel_admin` and gate admin on a signed `engintel_uid` carrying an `is_admin` claim. At minimum make the admin cookie an unguessable signed token.

### A2 — Paid compute fails OPEN → unlimited free/unmetered generation via a forged gate cookie
**Severity:** 🔴 HIGH (wallet-DoS / cost abuse)
**Location:** `src/lib/credit-guard.ts:19-25` (`resolveUserId`), `:75-80` (`chargeForGeneration` no-op when `!userId`); reached by `generate-stream`, `generate-veo3`, `generate-seeddance`, `generate-ark`, `generate-video`, all `ai-tool/*`, `tts`, `voice-clone`, `extract-script`, `rewrite-script`, and the unmetered `expand-prompt`/`chat`/`generate`.
**Expected:** Expensive third-party compute requires a verified, billable identity.
**Actual:** `resolveUserId` returns `null` when there's no valid **signed** `engintel_uid` (the forged `szyqai_auth` gate carries no identity). `chargeForGeneration` then returns a `charged:false` **no-op** and the route **still runs the fal.ai/OpenAI job for free**. So an attacker who only sets `szyqai_auth=valid` (Finding A1) gets unlimited generation billed to the operator. `/api/generate/route.ts` has no credit guard at all.
**Contrast (proves intent):** `agent/run` *does* fail closed — `route.ts:64-68` returns 401 when `resolveUserId` is null. The generation/AI-tool/LLM routes should do the same.
**Root cause:** "Graceful degradation for dev/未登录" (credit-guard.ts:6-7) was left enabled on the production code path; the only barrier is the forgeable gate.
**Fix:** In production require a verified uid for every paid route (return 401 when `resolveUserId` is null) instead of a silent no-op charge; gate `dev` skip behind an explicit non-prod env flag.

### A3 — SSRF in `/api/extract-video` (loose host test + redirect-follow)
**Severity:** 🔴 HIGH
**Location:** `src/app/api/extract-video/route.ts:36` (`isDouyin = /douyin\.com/i.test(u)`), `:129`→`:46-50` (`fetch(shareUrl, { redirect: "follow" })`)
**Expected:** Server-side fetch of a user-supplied URL must be restricted to known external hosts and must reject internal/metadata addresses.
**Actual:** `isDouyin` is a **substring** match on the whole URL, not a hostname check. `http://169.254.169.254/douyin.com` or `http://100.100.100.200/latest/meta-data?x=douyin.com` (Aliyun metadata) passes, and the server then fetches that internal address with `redirect: "follow"`. Response body isn't reflected (blind SSRF), but the request to the attacker-chosen internal host **is** made — dangerous on the China/Aliyun ECS the product runs on (metadata endpoint holds RAM credentials). Gated only by the forgeable `szyqai_auth`.
**Root cause:** Allowlisting by substring instead of parsed hostname; no private-IP rejection; redirect-follow.
**Fix:** `new URL(url)`, check `hostname` ∈ {`v.douyin.com`,`www.douyin.com`,`www.iesdouyin.com`} (and the real 小红书 hosts when wired), reject loopback/private/link-local IPs, use `redirect: "manual"` and re-validate each hop. Same review for the secondary `fetch(playUrl)` (currently sourced from douyin's JSON, lower risk).

### A4 — `/api/api-key` + `/api/api-key/rotate`: no per-user identity; any gated caller can mint & steal a shared key
**Severity:** 🔴 HIGH (key theft + DoS) — MEDIUM if a single shared key is intended, but the disclosure-to-any-session remains.
**Location:** `src/app/api/api-key/route.ts:6-9`, `src/app/api/api-key/rotate/route.ts:8-11`
**Expected:** Reading/rotating an API key must be bound to the verified owner.
**Actual:** Both call `getApiKeyMetadata("default")` / `rotateApiKey("default")` with a hardcoded id and **no `resolveUserId`/`verifyUid`**. Any caller past the (forgeable) gate can `POST /api/api-key/rotate` to generate a new platform key — returned **in full, once** — and **atomically invalidate the prior key**, breaking every legitimate consumer (DoS) while handing the attacker the live key.
**Root cause:** Endpoint treats the key as global/single-tenant with no caller binding.
**Fix:** Scope keys to the verified uid; require a real authenticated identity (not just the gate) to read/rotate; confirm whether single-tenant is intended.

---

## MEDIUM

### B1 — `/api/knowledge-base` is not gated at all (missing from `PROTECTED_PREFIXES`)
**Severity:** 🟠 MEDIUM
**Location:** `src/proxy.ts:9` (absent); `src/app/api/knowledge-base/route.ts` GET/POST/DELETE
**Expected:** Mutating + LLM-invoking endpoints require auth.
**Actual:** `/api/knowledge-base` is not in `PROTECTED_PREFIXES` and the handler has no in-route check → fully **public**: GET reads all saved prompts; **POST** runs an unauthenticated LLM image-analysis call on an arbitrary `imageUrl` (`:48-66`) = free LLM cost-abuse + provider-side fetch of any URL; **DELETE** lets anyone wipe entries. Also it writes to a repo file (`src/lib/knowledge-base-user.json`, `:19-21`) which is read-only on serverless → POST/DELETE 500 in prod (reliability).
**Fix:** Add `/api/knowledge-base` to `PROTECTED_PREFIXES` (ideally per-user); validate `imageUrl` against the fal allowlist; move storage off the bundled FS to Supabase.

### B2 — Internal error detail leaked via `String(err)` in 500 bodies (broad)
**Severity:** 🟠 MEDIUM (info disclosure)
**Location:** `{ error: String(err) }` in `generate`, `generate-veo3`, `generate-seeddance`, `generate-ark`, `projects/[id]`, `payment/create`, `payment/status`, `payment/fulfill`, `knowledge-base`, `upload`, `download`, `export`, `merge`, `expand-prompt`, `chat`, `tts`, `voice-clone`, `rewrite-script`, all `ai-tool/*`, `spokesperson/*`.
**Expected:** Clients get a generic message; details go to server logs only.
**Actual:** Raw exception text (DB/fal/OpenAI errors, sometimes containing identifiers) is returned to the caller.
**Fix:** `console.error` server-side, return a fixed user-facing string (the auth/account/feedback routes already do this — follow that pattern).

---

## LOW / INFO

### C1 — `video-status` IDOR (by `requestId`, no owner scope)
🟡 LOW · `src/app/api/video-status/route.ts:35` `findByRequestId(requestId)` has no user filter; a caller with another user's (high-entropy fal) requestId can read its terminal `videoUrl` and trigger capture accounting. Low because the id is unguessable. **Fix:** scope to the resolved uid like `generate-status` does (`generate-status/route.ts:39` `findByIdForUser`).

### C2 — `/api/account` returns the **full unmasked phone**
🟡 INFO · `account/route.ts:34` returns `user.phone` raw, while `user/me/route.ts:6-9,23` masks it. It is the caller's own data (verifyUid-scoped), so not a cross-user leak — just inconsistent. **Fix:** mask consistently.

### C3 — `/api/auth` hardening
🟡 LOW · `auth/route.ts:8` `await req.json()` not wrapped → empty body = 500; `:18-20` plaintext password compare with `===` (non-constant-time); credentials stored plaintext in `USERS_JSON`/`ACCESS_CODE`. **Fix:** wrap parse, constant-time compare, hash stored secrets.

### C4 — Dev OTP logging fallback
🟡 INFO · `sms/send/route.ts:67-69,77-79` logs the plaintext OTP when `SMS_DEV_LOG=true` or Aliyun creds are absent. Ensure neither condition holds in prod (creds present + `SMS_DEV_LOG` unset) or codes are written to logs. **Also**: `sms/send:77-79` is a fail-OPEN degrade — if `ALIYUN_SMS_ACCESS_KEY_ID` is ever unset in prod, the route stops sending real SMS, logs the code, and still returns `ok:true` (the OTP only lives in server logs). Not externally exploitable (verify still needs the real code) but it silently disables the login channel.

### C5 — OTP generated with `Math.random()` (not a CSPRNG)
🟡 LOW · `otp.ts:14-19` `generateCode()` uses `Math.floor(Math.random()*1e6)`. V8's `Math.random` is not cryptographically secure — its internal state is recoverable from observed outputs, so an attacker who can observe codes (e.g. via their own login flow) could in principle predict subsequent codes for a concurrent victim session. The 5-attempt lockout + 60s/5-per-hour rate-limit blunt brute force, but the generator itself is the weak link. **Fix:** `crypto.randomInt(0, 1_000_000)`.

---

## Confirmed defenses (no action)

- **Middleware wired:** Next `^16.2.6` uses `proxy.ts`/`export function proxy` as the official middleware convention — the gate executes. (Not a bug.)
- **ADMIN_PASSWORD fail-closed:** `admin-auth.ts:36-37` — unset ⇒ `false` ⇒ login impossible; constant-time `safeEqual`.
- **Signed identity:** `session-cookie.ts` HMAC-SHA256, constant-time verify, **fail-closed** when `SESSION_SECRET` missing → no plaintext-uid billing forgery.
- **Admin defense-in-depth:** every method of all 17 admin routes calls `requireAdmin(req)` at the top (verified by grep).
- **Alipay notify (`payment/notify/alipay`):** RSA2 `aliVerifyNotify` + `app_id` check + `total_amount` vs order snapshot + idempotent `creditOrder` RPC; ACK-on-unknown to stop retry storms. `payment/create` never trusts client amount (server pkg price). `payment/fulfill` is `PAYMENT_WEBHOOK_SECRET`-protected + idempotent.
- **Owner-scoping:** projects, projects/[id], generations, generate-status, spokesperson/jobs(/[id]), user/me, credits/ledger, credits/claim, referrals/me, payment/status — all derive the userId from signed `engintel_uid` and filter at the data layer; wechat `bind-phone` adds account-takeover guards.
- **SSRF allowlist** (`url-allowlist.ts` https-only + host-suffix) applied on the server-fetch routes: download, export, merge, crop, cutout, inpaint, generate-video, generate-ark, voice-clone, extract-script. (ai-tool routes that hand the URL to fal instead of fetching it server-side don't need it.)
- **SMS:** 60s per-phone cooldown + 5/hour cap (`sms/send`), peppered hash `hashCode(phone,code)`, 5-attempt lockout + expiry + single-use (`sms/verify`), disabled-account block.
- **WeChat callback:** `verifyWeChatSignature` gate; server-to-server, no CSRF surface.

---

## Coverage checklist (every route)

Legend: ✅ no material issue · ⚠️ issue raised above · ⬜ not reached

| Route | Verdict | Note |
|---|---|---|
| middleware `src/proxy.ts` | ⚠️ | A1 static gate values |
| `auth/route.ts` | ⚠️ | C3 |
| `auth/logout`, `logout` | ✅ | clears cookies |
| `admin/auth/route.ts` | ✅ | fail-closed login; A1 applies to the *gate* |
| `account/route.ts` | ⚠️ | C2 unmasked phone (own data) |
| `user/me/route.ts` | ✅ | verifyUid, masked, avatar-validated |
| `projects/route.ts`, `projects/[id]/route.ts` | ✅ | owner-scoped |
| `generations/route.ts` | ✅ | owner-scoped (listForUser) |
| `credits/claim`, `credits/ledger` | ✅ | verifyUid, idempotent |
| `referrals/me` | ✅ | verifyUid |
| `payment/create` | ⚠️ | solid; B2 String(err) |
| `payment/status` | ⚠️ | owner-checks ok; B2 |
| `payment/fulfill` | ✅ | secret-gated, idempotent |
| `payment/notify/alipay` | ✅ | RSA2 + amount + idempotent |
| `payment/packages` | ✅ | public catalog, read-only |
| `sms/send`, `sms/verify` | ✅ | rate-limited, hashed, lockout |
| `auth/wechat/qrcode|callback|status|bind-phone` | ✅ | signature-verified; bind-phone verifyUid + takeover guards |
| `generate/route.ts` | ⚠️ | A2 (no credit guard at all); B2 |
| `generate-stream` (SSE) | ⚠️ | A2 fail-open; otherwise charge+refund+SSE-close correct |
| `generate-veo3` / `-seeddance` / `-ark` / `-video` | ⚠️ | A2 fail-open; SSRF-guarded (ark/video); B2 |
| `generate-detail-page` (SSE) | ⚠️ | A2 fail-open (same credit-guard pattern) |
| `generate-status` | ✅ | owner-scoped (findByIdForUser) |
| `video-status` | ⚠️ | C1 IDOR by requestId |
| `expand-prompt`, `chat` | ⚠️ | A2 unmetered LLM; B2 |
| `ai-tool/crop` | ✅ | host-validated, cost 0 |
| `ai-tool/cutout|inpaint` | ⚠️ | A2 fail-open; host-validated |
| `ai-tool/upscale|translate|outpaint|scene|recolor|regenerate|enhance|text-removal` | ⚠️ | A2 fail-open; URL handed to fal (no server fetch); B2 |
| `upload` | ✅ | validateMedia type+size; B2 minor |
| `download`, `export`, `merge` | ✅ | host-allowlisted, bounded; B2 |
| `add-overlay` (SSE-ish) | ✅ | fixed fal host; fail-soft |
| `tts`, `voice-clone`, `extract-script`, `rewrite-script` | ⚠️ | A2 fail-open; voice-clone/extract host-validated; B2 |
| `extract-video` | ⚠️ | A3 SSRF |
| `knowledge-base` | ⚠️ | B1 unauthenticated mutate + free LLM |
| `agent/run` (SSE) `/observe` `/stop` | ✅ | **fail-closed** (401 on null uid) |
| `spokesperson/jobs`(/[id]) | ✅ | owner-scoped; B2 minor |
| `feedback` | ✅ | validated, generic errors |
| `showcase`, `site-content` | ✅ | public GET only (writes live under admin) |
| `api-key`, `api-key/rotate` | ⚠️ | A4 no identity, shared key |
| **admin** `users`,`users/[id]`,`users/[id]/credits`,`users/[id]/disabled`,`ledger`,`audit`,`stats`,`stats/timeseries`,`models`,`model-health`,`llm-config`,`packages`,`prompt-templates`,`showcase`,`site-content`,`api-keys`,`plan-orders` | ✅ | all methods call `requireAdmin`; `api-keys` returns prefix/last4 only (no plaintext). Residual exposure = A1 gate forgery, not per-route. |

**Note on admin PII:** `admin/users` returns phone numbers + credits and `admin/users/[id]/credits` mutates balances. These are correctly `requireAdmin`-gated; their real-world exposure is entirely downstream of A1 (forge `engintel_admin=valid` ⇒ full admin). Fixing A1 closes the admin surface.

---

## Appendix — second independent pass (corroboration + 2 additions)

A second sole-auditor pass over the same worktree (`7d5d94f`) **independently reproduced every finding above** — A1 (static forgeable gate, admin path treated as CRITICAL), A2 (fail-open billing), A3 (extract-video SSRF via substring `isDouyin`), A4 (shared api-key rotate), B1/B2, and C1–C4 — and confirmed the same defenses (signed `engintel_uid`, RSA2 alipay notify, `requireAdmin` on all 17 admin routes, SSRF allowlist, SMS rate-limit/lockout, Next-16 `proxy.ts` wired, `ADMIN_PASSWORD` fail-closed). Convergence of two independent audits raises confidence these are real. Two items to add:

### A1b — Chain: forged admin cookie → stored content → possible stored XSS to all visitors
Downstream of A1, an attacker who forges `engintel_admin=valid` can `PUT /api/admin/site-content` (and `admin/showcase`, `admin/llm-config`, `admin/prompt-templates`) — content that renders on the **public** site. Output-encoding on the render side was **not** verified in either pass, so this is flagged as a **chain, not a confirmed XSS**: if any of those admin-authored fields are injected as HTML, A1 escalates from "admin console compromise" to "stored XSS against every public visitor." Action: confirm the public renderers escape admin-authored strings (independent of, but reinforcing, the A1 fix).

### D1 — `maxDuration = 300` vs Vercel ~60s cap (deployment-dependent, INFO)
`add-overlay`, `agent/run`, `generate-stream`, `generate-detail-page`, `generate-veo3`, `generate-seeddance`, `generate-ark` all export `maxDuration = 300` — consistent with the long-lived China ECS deployment (per CLAUDE.md). If any of these are ever served from Vercel Hobby (60s function cap), long video/详情图 jobs are silently killed mid-stream. SSE routes refund-on-error in `finally`, so the blast radius is bounded to a failed job + refund, not a stuck charge. No action while on ECS; gate a Vercel deploy on raising the function limit.

---

## Appendix — third independent pass (corroboration + 2 additions)

A third sole-auditor pass over the same worktree (`7d5d94f`) **independently reproduced and source-verified the headline findings** before trusting this report: A1 (forgeable `engintel_admin`/`szyqai_auth` gate values — confirmed at `proxy.ts:34,60` + `admin-auth.ts:50`), A2 (fail-open billing — confirmed `credit-guard.ts` `resolveUserId → DEV_USER_ID||null` then `chargeForGeneration` no-ops when `!userId`; contrasted against `agent/run` which fails closed), A3 (`extract-video:36` `isDouyin` is a whole-string substring regex + `:50` `redirect:"follow"`), A4 (`api-key/rotate:8-11` → `rotateApiKey("default")`, no identity, full key returned once + old key atomically invalidated), C1 (`video-status:35` `findByRequestId` has no owner filter). Also re-verified the defenses: signed `engintel_uid` fail-closed (`session-cookie.ts:71-92`), RSA2 alipay notify + idempotent `credit_order` RPC + server-side pricing, `requireAdmin` on all **17** admin handlers (grep-confirmed), `ADMIN_PASSWORD` fail-closed at login (`admin-auth.ts:36-37`), `download` SSRF allowlist (`isAllowedImageHost`), `upload` `validateMedia`, video routes using `fal.queue.submit` (no inline-await timeout), `credits/claim` idempotent via `welcome_credit_claimed_at`, WeChat callback signature-verified with no open-redirect. **ADMIN_PASSWORD verdict re-affirmed: FAIL-CLOSED (secure) at login, but moot — the gate cookie it would issue is the forgeable constant of A1.** Two additions:

### D2 — ai-tool routes: synchronous `fal.subscribe` + `maxDuration` 120–180s ⇒ charged-without-refund on a 60s platform kill
**Severity:** 🟠 MEDIUM (distinct from D1, which covers the SSE/`finally`-refunded routes). `runAiToolCharge` (`credit-guard.ts`) charges *before* `await fal.subscribe(...)` and refunds in its `try/catch` (and on a ≥400 response) — correct for normal errors. But every `ai-tool/*` route awaits `fal.subscribe` **synchronously** with `maxDuration` 120 (`scene/cutout/inpaint/outpaint/recolor/regenerate/text-removal/translate`) or 180 (`enhance/upscale`). On Vercel **Hobby** the function is force-killed at 60s; a platform kill is **not** a catchable throw, so the refund never runs → the user is charged and gets no image. Video routes are immune (they return immediately via `queue.submit`). **Fix:** confirm Pro-plan deploy (so `maxDuration` is honored) or move ai-tool to `queue.submit`+poll, or charge-on-success. (Moot on the China ECS deploy.)

### D3 — OTP pepper is OPTIONAL — leaked `sms_codes` table is offline-brute-forceable when unset
**Severity:** 🟡 LOW/INFO (sharpens C4/C5). `otp.ts:22` computes `sha256(phone:code:pepper)` with `pepper = process.env.SMS_CODE_PEPPER || ""`. The "peppered hash" listed under confirmed defenses is only peppered **if `SMS_CODE_PEPPER` is set** — the file's own comment concedes this. With it unset, a DB-read attacker brute-forces the 6-digit space (phone is the known salt) in milliseconds. **Fix:** require `SMS_CODE_PEPPER` in production (hard-fail if missing) — pairs with the C5 `crypto.randomInt` fix.

> **Note on this file:** this report predates my pass (two prior converged audits); my third pass **verified its claims against source and appended D2/D3 rather than overwriting** — the prior findings (esp. A3/A4/C1, which a single quick pass misses) are accurate and worth preserving intact.
