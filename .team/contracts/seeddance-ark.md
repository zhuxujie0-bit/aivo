# Contract: SeedDance → Volcengine Ark (direct), flag-gated

Backend swaps the **SeedDance** video engine to call Volcengine Ark directly
(`doubao-seedance-2-0-260128`), behind a single server-side flag. Veo3 and all
other fal video models are untouched. With the flag off, SeedDance still
produces a video via fal exactly as today.

Branch: `feat/seeddance-ark`

---

## Endpoint — submit

- **Method:** POST
- **Path:** `/api/generate-ark`
- **Auth:** protected (covered by the existing `/api/generate` prefix in `src/proxy.ts` — no edit needed; see "Auth" below)

### Request body (unified multimodal — superset of today's SeedDance body)
```json
{
  "prompt": "string (required)",
  "images": ["https://...fal.media/...", "..."],   // optional, N reference images
  "imageUrl": "https://...fal.media/...",            // legacy single image (still accepted)
  "imageUrls": ["https://...fal.media/..."],         // legacy array (still accepted)
  "audioUrl": "https://...fal.media/...",            // optional, 1 reference audio
  "videoUrl": "https://...fal.media/...",            // optional, 1 reference video
  "ratio": "16:9",                                   // optional, default 9:16
  "duration": 5,                                     // optional seconds, default 5
  "resolution": "720p"                               // optional, default 720p (fal-fallback only)
}
```
- Image inputs are normalized: `images[]` is preferred; falls back to `imageUrls[]` then `imageUrl`. So the **current** frontend (sends `imageUrl`) works unchanged, and the **future** multimodal frontend (`images[]` + `audioUrl` + `videoUrl`) works too.
- **SSRF:** every reference URL (images + audio + video) must be an https fal host (`fal.media` / `fal.ai` / `fal.run`). Non-fal hosts → `400`. Uploads already live on fal, so this is transparent — do NOT migrate uploads.

### Response (JSON)
```json
{ "requestId": "cgt-...", "model": "doubao-seedance-2-0-260128", "provider": "ark" }
```
- Flag **on** → `provider: "ark"`, `model` = `ARK_MODEL_ID`, `requestId` = Ark task id (`cgt-...`).
- Flag **off** → `provider: "fal"`, `model` = `bytedance/seedance-2.0/reference-to-video`, `requestId` = fal request id (today's exact behavior).
- Errors: `400` missing prompt / bad reference host; `402` `{error:"insufficient_credits", balance, needed}`; `500` `{error}`.

---

## Endpoint — poll (extended, backward compatible)

- **Method:** GET
- **Path:** `/api/video-status?requestId=<id>&model=<model>&provider=<provider>`
- **New optional param:** `provider`.
  - `provider=ark` → polls Ark (`getArkTask`).
  - If `provider` is absent, it is **inferred from `model`**: a model id with no `/` (the Ark id `doubao-seedance-2-0-260128`) → Ark; a model id containing `/` (fal ids) → fal. So the **current** poll URL (`?requestId=&model=`) routes correctly with zero frontend changes.
  - fal path is **unchanged, byte-for-byte**.
- **Response (unchanged shape):**
  - in progress → `{ "status": "IN_PROGRESS" }` (or `IN_QUEUE` on the fal path)
  - done → `{ "status": "COMPLETED", "videoUrl": "<signed mp4 url>" }`
  - failed → `{ "status": "FAILED", "error": "..." }`

> Ark status mapping: `running` → `IN_PROGRESS`; `succeeded` → `COMPLETED` (`videoUrl = content.video_url`); `failed`/`cancelled` → `FAILED`.

---

## Flag behavior (the revert switch)

| `ARK_VIDEO_ENABLED` | `ARK_API_KEY` | `/api/generate-ark` behavior | Poll path |
|---|---|---|---|
| `"true"` | set | Submit to Volcengine Ark | Ark (`provider:"ark"` / model has no `/`) |
| unset / not `"true"` | — | **Fall back to fal SeedDance** (today's flow, unchanged) | fal (model has `/`) |
| `"true"` | missing | Treated as disabled → fal fallback | fal |

- **Single server-side flag**, read inside the route (`isArkEnabled()` in `src/lib/ark-video.ts`). Flipping it is a pure env change — **no rebuild** (unlike a `NEXT_PUBLIC_*` flag, which is inlined at build time). Revert = set it back to off.
- Routing in `deriveOrchestration()` (`src/lib/workflow.ts`) is now `seeddance → /api/generate-ark` in **both** states; the route itself picks Ark vs fal. This keeps `deriveOrchestration` pure/client-safe and avoids a two-flag drift gap.

---

## Env vars Winston must set (announce)

| Var | Required | Default | Purpose |
|---|---|---|---|
| `ARK_API_KEY` | yes (to enable Ark) | — | Volcengine Ark bearer token. **Rotate the leaked key first.** Read only from env. |
| `ARK_VIDEO_ENABLED` | yes (to enable Ark) | off | `"true"` turns Ark on; anything else = fal fallback. The revert switch. |
| `ARK_MODEL_ID` | no | `doubao-seedance-2-0-260128` | Ark model id. |
| `ARK_BASE_URL` | no | `https://ark.cn-beijing.volces.com/api/v3` | Ark API base. |

> Reachability caveat (from the plan): confirm the Vercel function region can reach `ark.cn-beijing.volces.com`. If the fetch fails from the deploy region, a China-region proxy/edge is needed — surface immediately, don't paper over.

---

## Cost

- `/api/generate-ark` charges `SEEDANCE_COST = 50` (`src/lib/credit-costs.ts`), **once**, before branching ark/fal; refunded if submit fails. Unchanged from today's SeedDance. Ark billing is token-based (`usage.total_tokens`) — repricing is Winston's call, not a code default.

---

## Notes for Frontend Dev (wiring next)

1. **Main generate flow** (`page.tsx` ~line 1953) already POSTs to `orchestration.backendRoute` and echoes the returned `model` into the poll (line ~1977). Because the route normalizes `imageUrl` and the poll infers provider from `model`, **this path already works end-to-end with no change** under both flag states. To use the full multimodal capability, send the unified body (`images[]`, `audioUrl`, `videoUrl`) when `videoModel === 'seeddance'`, and pass `provider` through to the poll URL (`&provider=${encodeURIComponent(provider)}`) for an explicit, robust discriminator.
2. **Image→Video upgrade flow** (`page.tsx` ~line 2130, `handleMakeVideo`) **hardcodes `/api/generate-seeddance`** — it is NOT routed through `orchestration.backendRoute`. If this path should also go through Ark, point it at `/api/generate-ark`; otherwise it stays on fal. Frontend Dev decision.
3. The video display + polling loop need no structural change — same `{status, videoUrl}` shape.

---

## fal-CDN compatibility (open item — NOT verified in this build)

- Test (c) from the plan (does Ark accept a real `fal.media` reference image URL?) **could not be run** here — no `ARK_API_KEY` in the local env. Recommend running it on the Vercel preview with the flag on (generate a real upload URL via `/api/upload`, submit a tiny create task, confirm Ark fetches the fal host). The plan already lists this as an open item.
- Decision unaffected for now: **do NOT migrate uploads off fal** (per task). If the preview test shows Ark rejects fal hosts, uploads → Volcengine TOS becomes a separate follow-up.

---

## Files

- New: `src/lib/ark-video.ts`, `src/app/api/generate-ark/route.ts`
- Edit: `src/app/api/video-status/route.ts` (provider discriminator), `src/lib/workflow.ts` (seeddance → /api/generate-ark)
- Reuse (unchanged): `src/lib/credit-guard.ts`, `src/lib/credit-costs.ts`, `isAllowedImageHost` (`src/lib/fal-media.ts` → `src/lib/url-allowlist.ts`), `src/app/api/generate-seeddance/route.ts` (kept as the fal safety anchor)
- Auth: `src/proxy.ts` unchanged — `/api/generate-ark` is already protected by the `/api/generate` prefix (`startsWith`).
