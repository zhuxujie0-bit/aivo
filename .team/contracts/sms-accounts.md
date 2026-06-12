# Contract: phone-OTP login + real user accounts

Branch: `feat/engintel-rebrand`
Turns the shared access-code auth into real per-user accounts (Supabase + Aliyun SMS).
Phone login is an **additional** session path — the existing access-code login (`/api/auth`) keeps working unchanged and issues the **same** `szyqai_auth=valid` session cookie.

---

## Endpoints overview

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/api/sms/send` | **PUBLIC** | Send a 6-digit OTP to a Chinese mobile |
| POST | `/api/sms/verify` | **PUBLIC** | Verify OTP, find-or-create user, establish session |
| GET | `/api/account` | **PROTECTED** | Return the current logged-in user for the account modal |

PUBLIC = NOT in `proxy.ts` PROTECTED_PREFIXES (a user logging in is not yet authenticated). Abuse is bounded by the built-in rate-limit, hashed codes, and attempt cap.
PROTECTED = added to `proxy.ts` PROTECTED_PREFIXES (requires `szyqai_auth=valid`).

---

## POST /api/sms/send

Request:
```json
{ "phone": "13800138000" }
```

Validation: phone must match `/^1[3-9]\d{9}$/` (domestic China mobile only — Aliyun signature is a China-mainland 签名; international numbers are not supported yet).

Rate limits (per phone, enforced server-side via the `sms_codes` rows):
- ≤ 1 send per 60 seconds
- ≤ 5 sends per rolling hour

Responses:
| Status | Body | When |
|--------|------|------|
| 200 | `{ "ok": true }` | Code generated, hashed, stored, and accepted by Aliyun |
| 400 | `{ "error": "请输入正确的手机号" }` | Bad/malformed phone or JSON |
| 429 | `{ "error": "请求过于频繁，请稍后再试", "retryAfter": <seconds> }` | 60s cooldown or hourly cap hit |
| 500 | `{ "error": "验证码发送失败，请稍后再试" }` | SMS send failed / Supabase unavailable / table missing |

Notes: the code is never returned to the client. Errors are generic; the real Aliyun/Supabase reason is logged server-side only.

---

## POST /api/sms/verify

Request:
```json
{ "phone": "13800138000", "code": "123456" }
```

Logic: fetch the latest **unexpired** code row for the phone; compare the submitted code against the stored `code_hash` (constant-time). Wrong code → increment `attempts`; after 5 failed attempts the code is locked out. On success: find-or-create the `users` row, delete the used code row, and set session cookies.

Responses:
| Status | Body | When |
|--------|------|------|
| 200 | `{ "ok": true, "user": { "phone": "138...", "credits": 0, "createdAt": "<ISO>", "nickname": null } }` | Verified + session established |
| 400 | `{ "error": "请输入手机号和验证码" }` | Missing/malformed phone or code |
| 401 | `{ "error": "验证码错误或已过期" }` | No valid code / wrong code / expired / attempts exhausted |
| 500 | `{ "error": "登录失败，请稍后再试" }` | Supabase unavailable / table missing / user create failed |

### Cookies set on 200 (this is the session)
Mirrors the exact options the existing `/api/auth` route uses, so `proxy.ts` accepts the session identically:

- `szyqai_auth=valid` — `httpOnly: true, sameSite: "lax", path: "/", maxAge: 60*60*24*7` (7 days). This is the gate cookie.
- `engintel_uid=<user uuid>` — `httpOnly: true, sameSite: "lax", path: "/", maxAge: 60*60*24*7`. Identifies the user for `/api/account`. Server-read only (not exposed to JS).

`engintel_uid` is also added to the logout route's clear-list so it can't go stale across user switches.

---

## GET /api/account  (PROTECTED)

Reads the `engintel_uid` cookie and returns the current user.

Responses:
| Status | Body | When |
|--------|------|------|
| 200 | `{ "user": { "phone": "138...", "credits": 0, "createdAt": "<ISO>", "nickname": null } }` | Found |
| 401 | `{ "error": "未登录" }` | No `engintel_uid` cookie (e.g. an **access-code** session, which has `szyqai_auth` but no uid) or the user row no longer exists. Not a crash. |
| 500 | `{ "error": "获取账户信息失败" }` | Supabase unavailable / table missing |

Note for frontend: an access-code-only user passes the proxy gate but has no `engintel_uid` → `/api/account` returns 401. The AccountModal should treat 401 as "no real account / show access-code placeholder", not an error toast.

---

## Supabase SQL — run once in the SQL editor (same approach as the feedback table)

```sql
-- Users: one row per phone number.
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,
  nickname text,
  credits int not null default 0,
  created_at timestamptz not null default now()
);

-- One-time SMS codes (hashed, with attempt counter + expiry).
create table if not exists sms_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sms_codes_phone_created_idx on sms_codes (phone, created_at desc);

alter table users enable row level security;
alter table sms_codes enable row level security;
```

### RLS policies — depends on which key you deploy with

**Recommended (production): use the service-role key.** Set `SUPABASE_SERVICE_ROLE_KEY` (server-only) — `getSupabase()` already prefers it. Service-role bypasses RLS, so the public anon key can NOT read these tables. With this, you do **not** need to grant anon any policy; leave RLS enabled with no anon policy and the server still works.

**Fallback only (anon key, e.g. local dev):** if you deploy with just the public anon key, the routes need anon insert/select/update/delete on both tables — which means anyone holding the public key could read every phone number and code hash. Only use this in dev:
```sql
-- DEV-ONLY anon policies (do NOT use in production — exposes phone numbers + code hashes via the public key)
create policy "anon users rw" on users for all to anon using (true) with check (true);
create policy "anon sms rw" on sms_codes for all to anon using (true) with check (true);
```

---

## Environment variables

Already in `.env.local` (gitignored):
- `ALIYUN_SMS_ACCESS_KEY_ID`, `ALIYUN_SMS_ACCESS_KEY_SECRET`
- `ALIYUN_SMS_SIGN_NAME` (宁波引擎数智人工智能)
- `ALIYUN_SMS_TEMPLATE_CODE` (SMS_335255107)
- `ALIYUN_SMS_REGION` (cn-hangzhou)

New / recommended (announce to Winston):
- `SUPABASE_SERVICE_ROLE_KEY` — **required for production** so phone numbers / code hashes aren't world-readable through the public anon key.
- `SMS_CODE_PEPPER` — optional server-side secret mixed into the OTP hash. Strongly recommended: a 6-digit code is brute-forceable from a leaked hash; the pepper blocks that. If unset, hashing still works but is weaker against a DB-read attacker.

---

## Security notes (for @code-reviewer)

- OTP stored hashed (`sha256(phone:code:pepper)`), never plaintext; constant-time compare on verify.
- Rate-limit: ≤1/60s + ≤5/hour per phone (send), max 5 wrong attempts per code (verify). The two counters are independent (send = row count in window; verify = `attempts` column).
- `/api/sms/send` + `/api/sms/verify` are intentionally PUBLIC — abuse bounded by the above.
- `/api/account` PROTECTED + reads `engintel_uid`; returns clean 401 (not 500) for access-code sessions.
- All Aliyun/Supabase errors logged server-side; generic messages to client.
- Tables degrade gracefully if not yet created (clear error, no crash).

---

## Notes for @frontend-dev

- **Login page** needs a phone + 6-digit-code UI: phone input → "发送验证码" button calls `POST /api/sms/send`; show a 60s cooldown countdown (honour `retryAfter` on 429); code input + "登录" calls `POST /api/sms/verify`. On 200, redirect into `/agent/...` just like the access-code path (the same `szyqai_auth` cookie is now set).
- The existing access-code login form should stay as-is — phone login is an additional path on the same page.
- **AccountModal** should call `GET /api/account` and render the real `{ phone, credits, createdAt, nickname }`, replacing the "coming soon" placeholders. On 401, fall back to the existing placeholder (that's an access-code session with no real account).
- All cookies are httpOnly — the frontend can't read `engintel_uid`/`szyqai_auth` from JS; rely on `GET /api/account` for the current user.
