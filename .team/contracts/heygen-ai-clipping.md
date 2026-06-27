# Contract: HeyGen AI Clipping (长视频自动切片)

Branch: `feat/heygen-ai-clipping`
Status: backend ready — frontend-dev can wire against this.

Takes ONE long source video → returns N short, caption-burned clips ranked by a
virality score. Async (submit → poll). Auth: every route below is under
`/api/heygen`, now registered in `src/proxy.ts` `PROTECTED_PREFIXES` (requires the
`szyqai_auth` cookie — unauth → redirect to `/login`).

Credit cost: **150 算力** flat per clip job (`HEYGEN_CLIP_COST` in
`src/lib/credit-costs.ts`). Charged once at submit; clip count is unknown at
submit so it does NOT scale with the number of clips produced.

---

## 1) Submit a clip job

- **Method:** POST
- **Path:** `/api/heygen/clip`
- **maxDuration:** 60s (submit is fast; the job itself runs async on HeyGen)

### Request body (JSON)
Provide **exactly one** source — `videoUrl` (public https) OR `assetId`.

```json
{
  "videoUrl": "https://....mp4",          // OR "assetId": "heygen-asset-id"
  "title": "string (optional, <=255)",
  "inputLanguage": "en",                    // optional ISO-639-1; omit = auto-detect
  "durationTypes": ["30", "60"],            // optional, 1-4 of "30"|"60"|"180"|"long"; default ["30","60"]
  "aspectRatio": "portrait",                // optional "portrait"|"landscape"|"square"; default "portrait"
  "captions": true,                          // optional, default true
  "captionStyle": "classic",                // optional "classic"|"bold"
  "prompt": "editorial guidance"            // optional, <=500 chars
}
```

`videoUrl` is validated: must be `https://` and not point at an internal /
loopback / link-local / RFC1918 host (basic SSRF guard). Vercel Blob urls
(`*.public.blob.vercel-storage.com`) and public CDNs pass.

### Response (200)
```json
{ "clipJobId": "ai_clipping_id", "chargeRef": "uuid" }
```
Poll `clipJobId` against route 2.

### Errors
| Status | Body | When |
|--------|------|------|
| 400 | `{ "error": "Provide a source video: videoUrl or assetId is required" }` | no source |
| 400 | `{ "error": "Provide only one source: videoUrl or assetId, not both" }` | both sources |
| 400 | `{ "error": "videoUrl must be a public https URL" }` | SSRF guard rejects |
| 401 | (redirect to `/login`) | not authenticated (middleware) |
| 402 | `{ "error": "insufficient_credits", "balance": n, "needed": 150 }` | not enough 算力 |
| 500 | `{ "error": "<message>" }` | HeyGen submit failed (charge auto-refunded) |

---

## 2) Poll clip-job status

- **Method:** GET
- **Path:** `/api/heygen/clip-status?id=<clipJobId>`
- **maxDuration:** 60s

### Response (200)
```json
{
  "status": "pending|running|completed|failed|cancelled",
  "progress": 0,                 // 0-100
  "clips": [
    {
      "id": "clip-id",
      "status": "pending|completed|failed",
      "durationSeconds": 30,
      "aspectRatio": "portrait",
      "title": "Clip title",
      "viralityScore": 87,        // 0-100
      "thumbnailUrl": "https://...",
      "videoUrl": "https://..."
    }
  ]
}
```

Poll until `status` is `completed`, `failed`, or `cancelled`. While running,
`clips` may be empty or partially filled; render the ones with
`status: "completed"`.

### Errors
| Status | Body | When |
|--------|------|------|
| 400 | `{ "error": "id is required" }` | missing `id` |
| 401 | (redirect to `/login`) | not authenticated |
| 500 | `{ "error": "<message>" }` | HeyGen status fetch failed |

### Persistence (server-side, automatic)
Submit (`/api/heygen/clip`) creates ONE job-tracking `generated_assets` row at
submit time (`kind: "video"`, `model: "heygen-clip"`, `context: "heygen-clip"`,
`request_id: <ai_clipping_id>`, carrying `cost` + `charge_ref`). This single row
doubles as the 我的资产 entry AND the refund anchor. On poll:
- `status === "completed"` → the row is `markDone`-d with **all** completed clip
  urls and the highest-virality clip's thumbnail → ONE "clip pack" row in 我的资产
  (v1 trade-off vs one-row-per-clip).
- `status === "failed" | "cancelled"` → the row is `markFailed`-d and the
  submit-time charge is refunded (see limitation note below).
- Status-guarded (`pending → done/failed`) + idempotent: re-polling never
  double-persists or double-refunds.
- Best-effort: a DB error never fails the status response.
- The background video sweeper short-circuits any `model === "heygen-clip"` row
  (it would otherwise mis-route to the wrong HeyGen endpoint), so this route is the
  sole capturer.

---

## 3) Video upload (source file → public url)

The "Upload from computer" path **reuses the existing `/api/upload` route** — no new
route, no extra dependency. That route already accepts audio/video and stores it in
fal.storage (cap: `MAX_VIDEO_BYTES = 100MB`), returning a public CDN url. The clip
wizard posts the file there and feeds the returned url straight into route 1.

```ts
// POST multipart to /api/upload (field name "file") — returns { url }
const fd = new FormData();
fd.append("file", file);            // a video/* file, ≤ 100MB
const r = await fetch("/api/upload", { method: "POST", body: fd });
const { url } = await r.json();     // public fal CDN https url
// then submit the clip job with that url:
await fetch("/api/heygen/clip", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ videoUrl: url, title: file.name }),
});
```

The wizard uses `XMLHttpRequest` for the upload so it can show real upload progress
(`fetch` has no upload-progress event), and on any upload failure auto-falls-back to
the **paste-a-link** input. Bytes pass through the app server — fine, because prod
runs as a long-lived **ECS/pm2 Node process** (see `src/instrumentation.ts`), not
Vercel serverless, so there is no ~4.5MB request-body cap. (Large files in the 100MB
range therefore upload fine in prod, not just locally.)

`/api/upload` is already registered in `proxy.ts` PROTECTED_PREFIXES.

---

## Env vars
- `HEYGEN_API_KEY` — already used by the existing HeyGen avatar/lipsync paths;
  the AI-clipping routes reuse it. (Must be valid + the HeyGen prepaid wallet funded.)
- No new env var is required — upload reuses `FAL_KEY` via `/api/upload`.

## Known limitations (flagged for code-review / Winston)
1. **RESOLVED — job-tracking row + status-poll refund.** Submit now persists one
   pending row (request_id = ai_clipping_id, with cost + charge_ref); clip-status
   refunds the 150 credits off that row when HeyGen fails/cancels the job
   (status-guarded `markFailed` + unique ledger ref → fires at most once across
   repeated polls). My-Assets now stores **one clip-pack row per job** (all
   completed clip urls + the highest-virality thumbnail), not one row per clip.
2. **RESOLVED — persistence is now owner-anchored, no longer poller-scoped.**
   clip-status keys persistence/refund off the submit-time `jobRow`
   (`findByRequestId(jobId)` → owned by the submitter) instead of
   `resolveUserId(req)`, so clips can no longer land in a poller's gallery. A
   stranger polling someone else's unguessable job id only (correctly) advances the
   rightful owner's row — benign.

## Files
- `src/lib/heygen.ts` — `HEYGEN_CLIP_MODEL`, `submitAiClipping`,
  `getAiClippingStatus`, `ClipResult` / `AiClippingStatus` types.
- `src/lib/credit-costs.ts` — `HEYGEN_CLIP_COST = 150`.
- `src/app/api/heygen/clip/route.ts` — submit (POST).
- `src/app/api/heygen/clip-status/route.ts` — poll + persist (GET).
- `src/app/api/heygen/upload-token/route.ts` — blob client-upload token (POST).
- `src/proxy.ts` — `/api/heygen` added to `PROTECTED_PREFIXES`.
