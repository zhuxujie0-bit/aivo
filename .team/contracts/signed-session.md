# Contract: Signed session identity cookie (`engintel_uid` HMAC)

Branch: `fix/signed-session` (off `origin/main`). **PR only — do NOT deploy or merge.**

## The threat (verified)

- `resolveUserId(req)` in `src/lib/credit-guard.ts` read the billing/account identity
  straight from the **plaintext** `engintel_uid` cookie (and legacy `szyqai_user_id`) —
  an unsigned UUID with no verification.
- `src/proxy.ts` gates `/api/*` and `/agent/*` only on `szyqai_auth=valid` — a **shared
  constant** set on password match, carrying **no per-user identity**.
- Therefore any authenticated user could forge
  `Cookie: szyqai_auth=valid; engintel_uid=<victim's id>` and act as / spend the credits
  of that user. `httpOnly` does **not** prevent this (it only blocks browser-JS access,
  not a hand-crafted HTTP request). The DB row-lock in `consume_credits` only stops
  over-balance overspend, not charging the **wrong** user.

## The fix — HMAC-sign the identity cookie

New helper `src/lib/session-cookie.ts` (Node `crypto`, server-only):

- `signUid(userId): string` → `` `${userId}.${base64url(hmacSHA256(userId, SESSION_SECRET))}` ``
- `verifyUid(value): string | null` → recomputes the HMAC and does a **constant-time**
  compare (`crypto.timingSafeEqual`); returns the `userId` only when the signature matches,
  else `null` (missing / malformed / tampered / old-unsigned → `null`).
- `SESSION_COOKIE_OPTS` → shared cookie options `{ httpOnly:true, sameSite:'lax',
  secure: NODE_ENV==='production', path:'/', maxAge: 7d }` reused by all three set-sites.

The attacker has no `SESSION_SECRET`, so they cannot mint a valid signature for an
arbitrary `userId`. A forged or replayed plaintext id fails `verifyUid` → treated as
logged-out.

## ⚠️ Required env var — `SESSION_SECRET`

- Read via `process.env.SESSION_SECRET`. **Server-side only — never `NEXT_PUBLIC_`.**
- **Must be set in `/opt/engintel/.env` on the ECS** (and in any local `.env.local` used
  for auth testing) before this ships.
- **Fail-closed:** if `SESSION_SECRET` is unset, verification returns `null` for everyone
  (all users appear logged-out) and a single clear `console.error` is logged. There is **no**
  "accept unsigned in prod" fallback — that would leave the hole open.
- Suggested value: a long random string, e.g. `openssl rand -hex 32`.

## ⚠️ One-time re-login after deploy (backward-compat)

Existing logged-in users hold **old unsigned** `engintel_uid` cookies. After this deploys,
those cookies fail `verifyUid` → those users are treated as logged-out and must **log in
once** to receive a fresh signed cookie. This is the **correct secure behaviour** — the
unsigned cookies are precisely the vulnerability. No grace-period accept-unsigned path was
added (by design).

`/api/auth/logout` already clears `engintel_uid`, so a manual logout also resolves it.

## Files touched

**Created**
- `src/lib/session-cookie.ts` — `signUid` / `verifyUid` / `SESSION_COOKIE_OPTS`.

**Set-sites (now write the signed value via `signUid`, options via `SESSION_COOKIE_OPTS`)**
- `src/app/api/sms/verify/route.ts`
- `src/app/api/auth/wechat/status/route.ts`
- `src/app/api/auth/wechat/bind-phone/route.ts` (`setSession` helper)

**Read-sites (now call `verifyUid`; failed/missing signature → `null` = no identity)**
- `src/lib/credit-guard.ts` — `resolveUserId` (the core billing path)
- `src/app/api/payment/create/route.ts` — `getUserId`
- `src/app/api/payment/status/route.ts` — `getUserId`
- `src/app/api/user/me/route.ts` — `getUserId`
- `src/app/api/account/route.ts` — GET
- `src/app/api/credits/ledger/route.ts` — `getUserId`
- `src/app/api/auth/wechat/bind-phone/route.ts` — the **in-progress WeChat user** read in
  `POST` (line ~53) ALSO verifies (a forged id here would bind a phone to a victim).

**Intentionally unchanged**
- `src/proxy.ts` and the `szyqai_auth=valid` / `engintel_admin=valid` gates — these are
  identity-free **constants**, not the forgeable per-user identity. (`engintel_admin` was
  reviewed: it is a constant set by `/api/admin/auth` on the admin password, not a user id —
  no change needed.)
- `src/app/api/auth/logout/route.ts` — only clears cookies; correct as-is.

## Notes for Frontend

- **No request/response shape changes.** Endpoints, status codes, and JSON bodies are
  identical. `engintel_uid` stays `httpOnly` (browser JS never reads it), so no client code
  changes are needed.
- Only observable change: any user with a stale pre-deploy session is treated as logged-out
  until they re-login (see above).

## Validation

- `npx tsc --noEmit` clean (the 2 pre-existing `admin/users` + `agent/userCenter` errors are
  unrelated and ignored per task scope).
- `npm run build` (webpack) succeeds.

## Cost

No fal.ai / OpenAI calls. No new generation cost. No runtime/timeout impact (HMAC is µs-scale).
