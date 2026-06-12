# Contract: assets-menu-i18n — Per-user API key (show-once + rotation)

**Author:** @api-dev · **Date:** 2026-06-11 · **Branch:** `feat/assets-menu-i18n`
**Consumer:** @frontend-dev — API key modal (design spec §3 in `.team/design-specs/assets-menu-i18n.md`)

Both endpoints are cookie-protected (`szyqai_auth=valid`) — registered in `PROTECTED_PREFIXES` in `src/proxy.ts`. Call them with normal `fetch` from the logged-in app; no extra headers needed.

---

## 1. GET `/api/api-key`

Returns metadata about the current user's key. **Never returns the full key.**

### Request
No body, no params.

### Response `200`
```json
{
  "exists": true,
  "prefix": "ek_live_",
  "last4": "Ab3K",
  "createdAt": "2026-06-11T08:30:00.000Z"
}
```

When no key has been generated yet:
```json
{
  "exists": false,
  "prefix": null,
  "last4": null,
  "createdAt": null
}
```

### Errors
- `500` → `{ "error": "<message>" }`

---

## 2. POST `/api/api-key/rotate`

Generates a new key and **atomically invalidates the old one** (single store write — there is no window where both keys work, and no window where neither record exists). Also used for first-time generation (when `exists` is `false`).

### Request
No body required. (Empty POST.)

### Response `200` — **the only time the full key is ever visible**
```json
{
  "key": "ek_live_3J9xKpQvR2mTnW8sYcD4fGhB7LzMaEoU",
  "prefix": "ek_live_",
  "last4": "aEoU",
  "createdAt": "2026-06-11T08:30:00.000Z"
}
```

### Errors
- `500` → `{ "error": "<message>" }`

---

## Notes for Frontend (modal wiring)

- On modal open: `GET /api/api-key` → if `exists`, render masked key as `prefix + "••••••••••••" + last4` (real prefix + 12 bullets + real last4, per design spec §3.2).
- If `exists` is `false`: render the rotate button as the primary "生成密钥" action (same endpoint).
- **Show-once pattern:** the full `key` from rotate exists ONLY in that one response. Copy it to clipboard immediately on user action, then drop it from state. `GET` can never recover it. After rotate, the 复制 button should copy the in-memory full key until the modal closes; after that, only rotation produces a new copyable key — make the toast `新密钥已生成，请立即复制保存` count.
- `createdAt` is an ISO string — format as `创建于 2026-06-11` client-side.
- Key shape for display logic: `prefix` is always `ek_live_` (8 chars), random part is 32 URL-safe chars, total length 40.

## Server-side design (for reviewer + future use)

- **Storage:** JSON file `src/lib/api-keys.json` (gitignored), same pattern as `knowledge-base-user.json` / `/api/knowledge-base`. Chosen because it's the only write-storage the codebase supports today without a manual Supabase migration (no `api_keys` table exists; `generations`/`conversations` are the only tables in use).
- **Record shape** (multi-user-ready; the app currently has single shared-password auth, so everything uses `userId: "default"`):
  ```json
  { "userId": "default", "hash": "<sha256 hex of full key>", "prefix": "ek_live_", "last4": "aEoU", "createdAt": "<ISO>" }
  ```
  Only the SHA-256 hash is stored — the raw key is never persisted anywhere.
- **Verification helper:** `verifyApiKey(key)` exported from `src/lib/api-keys.ts` — hashes the presented key and compares with `crypto.timingSafeEqual`; returns the matching `userId` or `null`. For future programmatic-API auth (e.g. `Authorization: Bearer ek_live_...`).
- **Caveat (production):** on Vercel the filesystem is ephemeral, so file-stored keys reset on redeploy/cold start — fine for the current single-tenant demo stage. When real users land, migrate the store to a Supabase `api_keys` table (the helper module isolates storage behind `readStore`/`writeStore`, so it's a two-function swap).
