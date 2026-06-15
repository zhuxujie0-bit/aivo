# Contract: Alipay 当面付 + 算力(credits)充值

> Backend: api-dev · Branch `feat/alipay-payment` · 2026-06-12
> Scope: **支付宝当面付 only** (alipay.trade.precreate). WeChat is out of scope.
> Prefix: `/api/payment/*` (NOT `/api/pay/*`). Middleware: `src/proxy.ts` (allow-list).

Frontend-dev: this is everything you need to wire the 充值 (top-up) UI. Render `qrContent`
into a QR image with the `qrcode` npm package (already installed), then poll `status`.

---

## Credit packages (seeded by migration `0002_alipay_credits.sql`)

| title  | price_fen | ¥ (yuan) | credits |
|--------|-----------|----------|---------|
| 体验包 | 990       | 9.90     | 100     |
| 标准包 | 4900      | 49.00    | 600     |
| 专业包 | 9900      | 99.00    | 1300    |

`id` is a server-generated UUID — the frontend fetches packages from the DB / a future
`GET /api/payment/packages` (or hard-codes IDs from the seeded rows). **The client only ever
sends `packageId`** — amount and credits are read server-side from `credit_packages` and never
trusted from the client.

---

## 1) POST `/api/payment/create` — create order + Alipay QR  (PROTECTED — login required)

Identifies the buyer from the `szyqai_user_id` cookie, or `DEV_USER_ID` env fallback (for
pre-login testing). Reads the package server-side, creates a `pending` Supabase order
(`expires_at = now + 10min`), calls `alipay.trade.precreate`, returns the QR content string.

### Request body
```json
{ "packageId": "<credit_packages.id uuid>" }
```

### Response 200
```json
{
  "ok": true,
  "orderId": "<orders.id uuid>",
  "outTradeNo": "EG20260612153012A1B2C3",
  "qrContent": "https://qr.alipay.com/xxxxx",
  "amountFen": 990,
  "credits": 100,
  "expiresAt": "2026-06-12T07:40:12.000Z"
}
```
- `qrContent` is a **string**, not an image. Render it to a QR code client-side
  (`qrcode` lib → `<canvas>`/`<img>`). Label: "请用支付宝扫码".
- When `PAY_MOCK=true`, `qrContent` is a placeholder like
  `mock://alipay/<outTradeNo>` (still renderable as a QR for UI testing).

### Errors
| status | body | when |
|--------|------|------|
| 401 | `{ "error": "unauthorized" }` | no `szyqai_user_id` cookie and no `DEV_USER_ID` |
| 400 | `{ "error": "packageId required" }` | missing body field |
| 404 | `{ "error": "package not found" }` | inactive / unknown package |
| 502 | `{ "error": "..." }` | Alipay precreate failed (order marked `failed`) |
| 500 | `{ "error": "..." }` | unexpected |

---

## 2) GET `/api/payment/status?orderId=<uuid>` — poll  (PROTECTED — login required)

Own-order only (`order.user_id` must equal the cookie/DEV user → else 403/404). Returns local
status. If still `pending` and not expired, actively queries Alipay (`alipay.trade.query`) as a
fallback for a missed notify; on `TRADE_SUCCESS` it calls the idempotent `credit_order` RPC and
returns the new balance. Expired pending orders flip to `expired`.

When `PAY_MOCK=true`, the order is credited on the **2nd poll** so the UI flow completes
without a real scan.

### Request
`GET /api/payment/status?orderId=<orders.id>`

### Response 200
```json
{ "status": "pending",  "balance": null }
{ "status": "paid",     "balance": 1300 }
{ "status": "expired",  "balance": null }
{ "status": "failed",   "balance": null }
```
- `status` ∈ `pending | paid | failed | expired`.
- `balance` is the user's new 算力 total — **non-null only when `status==="paid"`**.

### Errors
| status | body | when |
|--------|------|------|
| 400 | `{ "error": "orderId required" }` | missing query param |
| 401 | `{ "error": "unauthorized" }` | no user identity |
| 404 | `{ "error": "order not found" }` | unknown order, or not owned by this user |

Frontend polls every ~2s, up to ~5min (matches the 10-min order expiry).

---

## 3) POST `/api/payment/notify/alipay` — Alipay async callback  (PUBLIC — no cookie)

**Not** in `PROTECTED_PREFIXES` (Alipay sends no cookie; protected by RSA2 signature verify).
Reads the **raw** form body (`application/x-www-form-urlencoded`), verifies the RSA2 signature,
checks `app_id` and amount against the order snapshot, then calls the idempotent `credit_order`
RPC. **Must return the literal plain-text string `success`** (lowercase, no JSON) so Alipay
stops retrying. Bad signature → `fail`.

- Frontend does NOT call this — it's server-to-server. Listed here for completeness.
- `ALIPAY_NOTIFY_URL` must be a public HTTPS URL pointing at this route.

---

## 4) POST `/api/payment/fulfill` — DEV-ONLY manual credit  (guarded by secret)

Retained as a test/manual-credit hook, **not** the real notify. Requires
`{ outTradeNo, secret }` where `secret === PAYMENT_WEBHOOK_SECRET`. Calls the same idempotent
`credit_order` RPC. Use only for local/manual reconciliation; real money flows through notify +
status. Returns `{ ok: true, credited, balance }`.

---

## Idempotency / correctness guarantees (server-side)

- 算力 is credited **exactly once** per order: RPC row-lock + `credit_ledger` `UNIQUE(order_id, reason)`
  + `orders.provider_txn_id` unique index. Notify and status polling race safely.
- Amount is verified inside the RPC (`p_amount_fen` must equal the order snapshot).
- Order expiry (10 min) — expired orders are non-payable.
- Client never supplies amount/credits — only `packageId`.

---

## Environment variables (user must provide for REAL payments)

| Var | Required | Notes |
|-----|----------|-------|
| `ALIPAY_APP_ID` | yes (real) | 开放平台应用 APP_ID |
| `ALIPAY_PRIVATE_KEY` | yes (real) | 应用私钥, PKCS8, `\n`-escaped single line |
| `ALIPAY_PUBLIC_KEY` | 公钥模式 | 支付宝公钥串, `\n`-escaped. **Either this** … |
| `ALIPAY_APP_CERT_PATH` | 证书模式 | …**or** these three cert file paths (证书模式) |
| `ALIPAY_PUBLIC_CERT_PATH` | 证书模式 | alipayCertPublicKey_RSA2.crt |
| `ALIPAY_ROOT_CERT_PATH` | 证书模式 | alipayRootCert.crt |
| `ALIPAY_GATEWAY` | optional | prod `https://openapi.alipay.com` (default); sandbox `https://openapi-sandbox.dl.alipaydev.com/gateway.do` |
| `ALIPAY_NOTIFY_URL` | yes (real) | public HTTPS, e.g. `https://engintel.ai/api/payment/notify/alipay` |
| `PAY_MOCK` | optional | `true` → skip Alipay, mock the full flow (credit on 2nd status poll) |
| `DEV_USER_ID` | optional | seeded `users.id` used as buyer when no `szyqai_user_id` cookie (pre-login testing) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | service-role key for server writes (already used by `src/lib/supabase.ts`) |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | already present |
| `PAYMENT_WEBHOOK_SECRET` | optional | guards the dev-only `/api/payment/fulfill` manual-credit hook |

Mode selection: 证书模式 is used when all three of
`ALIPAY_APP_CERT_PATH` / `ALIPAY_PUBLIC_CERT_PATH` / `ALIPAY_ROOT_CERT_PATH` are set;
otherwise 公钥模式 (`ALIPAY_PUBLIC_KEY`) is used.

DB migration: run `supabase/migrations/0002_alipay_credits.sql` in the Supabase SQL Editor.
