# Contract: avatar-render-persistence (HeyGen render persistence + no-refund policy)

Backend fix for the 口播数字人 / spokesperson avatar flow. No request/response **shape break** for the frontend — one additive response field (`assetId`).

## Affected endpoints

### `POST /api/generate-video` (HeyGen branch only)
The HeyGen branch (`talkingAvatar` → image-to-video, `lipsync` → lipsync) charged
~120 credits and returned `heygenId` but **never inserted a tracking row**, so the
completed render was never persisted/re-hosted into the user's asset library and the
raw HeyGen URL expired.

**Change:** after a successful `submitLipsync` / `submitImageToVideo`, the route now
calls `createPending(...)` from `src/lib/generated-assets.ts`:

| field         | value                                                |
|---------------|------------------------------------------------------|
| `userId`      | resolved `userId`                                     |
| `kind`        | `"video"`                                              |
| `provider`    | `null` (HeyGen is neither `"fal"` nor `"ark"`; the poller keys off the model)|
| `requestId`   | `heygenId`                                             |
| `model`       | `HEYGEN_MODEL[heygenKind]` → raw `"heygen-image"` / `"heygen-lipsync"` (NOT the sealed token)|
| `cost`        | `charge.charged ? cost : 0`                           |
| `chargeRef`   | `null` (see no-refund policy below)                   |
| `chargeReason`| `video-heygen-<kind>`                                 |

This makes `/api/video-status` → `findByRequestId(heygenId)` → `captureVideoAsset`
→ `markDone` persist + re-host the **COMPLETED** result into 我的资产, exactly like
the fal video routes. The background sweeper (`src/instrumentation.ts`) is the backstop.

**`createPending` is fail-soft:** if the DB is down it returns `null`; we do NOT
throw and do NOT refund — the flow simply degrades to the previous
no-persistence behavior.

#### Response (additive)
The HeyGen response now also includes `assetId`:
```json
{
  "requestId": "<heygenId>",
  "model": "<sealed video token>",
  "kind": "talkingAvatar | lipsync",
  "cost": 120,
  "assetId": "<generated_assets row id | undefined>",
  "trimmed": "audio | video | null"
}
```
- `assetId` is the pending-row id (or `undefined` when the DB is down). Optional for
  the frontend — mirrors the fal video routes. Everything else is unchanged.

## No-refund policy for HeyGen failures (CRITICAL — Winston's decision)

Refund **mirrors the provider**. HeyGen does NOT refund us on a failed render, so we
must NOT auto-refund the user on a FAILED HeyGen render.

- **Submit-time refund is kept** (`charge.refund()` on a throw *before* HeyGen accepts
  the job, in `/api/generate-video`) — unchanged.
- **Terminal-FAILED refund is suppressed for HeyGen.** The guard lives in the single
  chokepoint `refundForAsset(asset)` in `src/lib/generation-capture.ts`:
  ```ts
  if ((asset.model || "").startsWith("heygen-")) return; // mirror provider: no refund
  ```
  - Derived from the stored raw `model` prefix → **no DB schema change, no new column.**
  - `chargeRef: null` on the HeyGen row is a second backstop (`refundForAsset` also
    no-ops on `!charge_ref`).
- **fal / ark are untouched** — no fal/ark model starts with `"heygen-"`, so they still
  mark failed AND refund exactly as today (verified).

### Side effect to note (flag for review)
`refundForAsset` is the chokepoint for BOTH `captureVideoAsset` (avatar image/lipsync)
AND `/api/clip-status` (AI-clipping, model `"heygen-clip"`). Because the guard keys on
the `"heygen-"` prefix, **failed AI-clipping jobs also stop auto-refunding** the user.
This is consistent with the same mirror-the-provider policy (clipping is a HeyGen
render too), but it is a behavior change beyond the avatar route — surfaced here for
Code Review / Winston.

## Files changed
- `src/app/api/generate-video/route.ts` — `createPending` on HeyGen success + `assetId` in response
- `src/lib/generation-capture.ts` — `"heygen-"` no-refund guard in `refundForAsset`

## fal.ai / HeyGen cost
- No new provider calls. Same existing HeyGen charge: 120 credits per render
  (`HEYGEN_LIPSYNC_COST` / `HEYGEN_TALKING_AVATAR_COST`).
