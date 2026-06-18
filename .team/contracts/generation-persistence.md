# Contract: generation persistence (capture-on-submit)

Branch: `fix/generation-persist-on-submit` (off `origin/main`)
Fixes: "credits charged but result lost when the user leaves the page" — for BOTH image and video.

## Principle (product-owner directive)
Once a job is submitted to the provider (fal / Volcengine Ark), the result WILL be
obtainable. So we **capture it server-side and persist it to the user's assets**,
rather than refunding-and-discarding. Refund happens ONLY on a real provider
failure (no images / FAILED|cancelled). The interim `fix/generation-refund-on-leave`
branch is SUPERSEDED by this.

---

## Data model — `generated_assets`

Migration: `supabase/migrations/0010_generated_assets.sql` (idempotent; run via psql / SQL Editor).
Server data layer: `src/lib/generated-assets.ts` (`getPool()`; fail-soft; all params; jsonb via `::jsonb`).

| column | type | notes |
|---|---|---|
| `id` | uuid pk | |
| `user_id` | text | engintel_uid / szyqai_user_id; null only on the credit-guard degraded path |
| `kind` | text | `'image'` \| `'video'` |
| `provider` | text | `'fal'` \| `'ark'` (OpenAI image goes via fal → `'fal'`) |
| `status` | text | `'pending'` → `'done'` \| `'failed'` |
| `request_id` | text | fal request_id / Ark task id (`cgt-…`) — async video reconciliation |
| `model` | text | model id needed to poll the result |
| `cost` | int | credits charged (refunded on real failure) |
| `charge_ref` | text | charge idempotency key — lets the capture path refund by `request_id` alone |
| `charge_reason` | text | ledger reason, replayed verbatim on refund |
| `prompt_preview` | text | display label (client may pass a nicer one) |
| `urls` | jsonb | images: many; video: single `[url]` |
| `thumbnail_url` | text | |
| `context` | text | gallery grouping |
| `error` | text | failure message |
| `created_at`/`updated_at` | timestamptz | |

Indexes: `(user_id, created_at desc)` for the history list; `(status, provider, created_at)` for the sweeper.

`charge_ref` + `charge_reason` are **beyond the original task spec** — added so the
capture path (video-status / sweeper) can reconstruct & refund the exact charge
from the asset row alone, with idempotency key `refund:<charge_ref>` matching
credit-guard's own `refund()`.

### Helpers (`src/lib/generated-assets.ts`)
- `createPending(args)` → insert a `pending` row, returns it (with `id`).
- `markDone(id, urls, {thumbnailUrl?})` → status-guarded `pending`→`done` (race-safe).
- `markDoneForUser(id, userId, urls, …)` → same, **owner-scoped** (client PATCH).
- `markFailed(id, err)` → status-guarded `pending`→`failed`.
- `findPending(kind, olderThanSecs=20, limit=25)` → sweeper worklist.
- `findByRequestId(requestId)` → capture lookup.
- `listForUser(userId, limit=50)` → **user-scoped** history (replaces the leaky anon-key read), mapped to the legacy `Generation` shape.

---

## Flow — IMAGE (synchronous, `/api/generate-stream`)

1. Charge (`image-generate`, explicit `chargeRef`).
2. `createPending(kind:'image', provider:'fal', cost, chargeRef, chargeReason, promptPreview, context)` — body now carries `promptPreview` + `context` from the client.
3. fal returns → **`markDone(id, imageUrls)` BEFORE sending the SSE `result`** — so even if the client already left (the `send` lands on a closed stream and is swallowed), the image is already persisted.
4. No images / error → `markFailed` + `charge.refund()` (real failure only).
5. Client no longer calls `saveGeneration` for images (no double-save); it just displays + reads `/api/generations`.

## Flow — VIDEO (async submit + capture)

Submit routes: `/api/generate-ark` (Ark when `ARK_VIDEO_ENABLED=true`, else fal SeedDance
fallback), `/api/generate-veo3` (fal Veo3), `/api/generate-seeddance` (fal; legacy/standalone).
All now:
- charge with explicit `chargeRef` + admin-configurable `getModelCost(...)`,
- `createPending(kind:'video', provider, request_id, model, cost, chargeRef, chargeReason, promptPreview, context)`,
- **return `assetId`** alongside `{ requestId, model, provider }`.

Capture happens via whichever reaches the job first (both idempotent, status-guarded):

1. **Client poll** `/api/video-status` — when it sees a persisted `pending` row for the
   `requestId`, it runs the shared `captureVideoAsset()` (poll provider → `markDone` /
   `markFailed`+refund) and shapes the SAME `{ status, videoUrl?, error? }` response.
   Already-terminal rows are reflected without re-polling the provider.
2. **Client completion** — when the client stays through overlay, it
   `PATCH /api/generations { assetId, url:finalVideoUrl }` → `markDoneForUser` with the
   **final (subtitle-overlaid) url**. This wins the race for present users.
3. **Background sweeper** `src/instrumentation.ts` — `register()` starts a `setInterval`
   (~45s) on server boot (the app is a long-lived pm2 Node process on the ECS). Each pass:
   `findPending('video', 20s, 25)` → `captureVideoAsset()` each → `markDone` (raw clip) /
   `markFailed`+refund. This is the backstop for users who leave entirely.

One row per job: `status='pending'` guard means client and sweeper can't both complete it,
and the refund fires only when `markFailed` actually flips a row → never double-refunded.
Present users get the overlaid clip; absent users get the raw clip — both saved, neither lost.

Shared poll/capture lives in `src/lib/generation-capture.ts` so `/api/video-status` and the
sweeper never drift.

### Ark "fetch result by taskId" — NO BLOCKER
`src/lib/ark-video.ts` already exposes `getArkTask(taskId)` → `{ status:
'IN_PROGRESS'|'COMPLETED'|'FAILED', videoUrl?, error? }`, normalized to the same vocabulary
`video-status` emits. The sweeper/capture reuse it directly. (fal path uses
`fal.queue.status` + `fal.queue.result`.) Provider is taken from the row, or inferred:
Ark task ids start with `cgt-`, fal ids are uuids.

---

## "我的资产" / history — privacy leak fixed
`GET /api/generations` now resolves the user (`resolveUserId`) and returns
`listForUser(userId)` — only that user's `done` assets. The old path returned the 50 newest
across ALL users (no filter). The anon-key `src/lib/supabase-generations.ts` is no longer
imported by the route.

---

## Credit-fairness rules
- **Image**: charged at submit; saved on success → fair. Refunded only if fal returns zero images.
- **Video**: charged at submit; result captured server-side regardless of client presence → fair.
  Refunded only on provider FAILED/cancelled. Idempotent by `refund:<charge_ref>`.
- Degraded path (no DB / no user / cost 0): no charge, no persistence — unchanged.

## Endpoints touched
- `POST /api/generate-stream` — body gains `promptPreview?`, `context?`; persists image server-side.
- `POST /api/generate-ark` · `/api/generate-veo3` · `/api/generate-seeddance` — body gains
  `promptPreview?`, `context?`; response gains `assetId?`; `createPending` at submit.
- `GET /api/video-status` — unchanged response shape; now ALSO captures/persists.
- `GET /api/generations` — now user-scoped.
- `POST /api/generations` — user-scoped fallback (client no longer calls it for image/main-video).
- `PATCH /api/generations` — NEW: `{ assetId, url }` → owner-scoped `markDone` with final url.

All are already under `src/proxy.ts` `PROTECTED_PREFIXES` (`/api/generate*`, `/api/generations`,
`/api/video-status`) — no new prefix needed (PATCH is on the existing `/api/generations`).

## Cost notes
No new fal/OpenAI/Ark **generation** calls. The sweeper adds only **status-poll** calls
(`fal.queue.status`/`result`, Ark GET task) for abandoned jobs — non-generative, the same
calls the client poll already makes; the sweeper just guarantees they happen when the client left.

## Runtime caveat
The sweeper relies on a persistent Node process (pm2 on the ECS) — correct for this deployment.
On serverless (Vercel) a `setInterval` would not persist; the client poll + the on-demand
capture in `video-status` still cover present users there, but the abandoned-job backstop
needs a cron/queue instead. Documented here for whoever changes the deploy target.

## Verify
- `npx tsc --noEmit` → clean (exit 0).
- `npm run build` (webpack) → success; `instrumentation.js` compiled into `.next/server/`.
- Manual (needs DATABASE_URL + FAL_KEY/ARK on a Node host): generate an image, navigate away
  before the result paints → reload `/agent/asset` → the image is there. Submit a video,
  close the tab immediately → within ~1 min the sweeper captures it → it appears in 我的资产.
