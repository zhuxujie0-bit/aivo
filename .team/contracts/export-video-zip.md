# Contract: /api/export — zip mode supports video + 火山 host

## Endpoint
- Method: POST
- Path: `/api/export`

## Two modes (unchanged shape, `items` now mixes image + video)

### `mode: "items"` (打包每张 / 下载全部)
Request body:
```json
{
  "mode": "items",
  "layers": [
    { "url": "https://...fal.media/...png", "kind": "image" },
    { "url": "https://...volces.com/....mp4", "kind": "video" }
  ],
  "format": "jpg",     // optional, image-only: jpg | png | webp (default jpg)
  "quality": 90        // optional, image-only: 1–100 (default 90)
}
```
- `kind` is optional and defaults to `"image"`.
- Image layers → converted to `format` at `quality`, named `图层-NN.ext` in the zip.
- Video layers → original bytes passed through untouched (no sharp), named `素材-NN.mp4` in the zip.
- For `items` mode only `url` (+ optional `kind`) are read; geometry (`x/y/w/h/rotation`) and `outW/outH` are ignored.

Response: `200`, `application/zip`, `Content-Disposition: attachment; filename="canvas.zip"`.

### `mode: "flatten"` (合成一张图) — unchanged
- Composites every layer at its geometry into ONE image (`canvas.ext`).
- **Images only.** If any layer has `kind === "video"` → `400 { "error": "视频无法合并为一张图,请用打包每张" }`.
- Frontend should disable/hide flatten when the canvas contains a video; backend enforces too.

## Host allowlist (SSRF)
- `items` mode validates each layer URL with the **media** allowlist: https-only, host suffix in `fal.media`/`fal.ai`/`fal.run`/`volces.com`. Anything else → `400 { "error": "layer host not allowed" }`.
- `flatten` mode keeps the stricter **image** allowlist (fal hosts only).

## Limits
- `MAX_LAYERS = 40` (was 24). `> 40` layers → `400 { "error": "too many layers (max 40)" }`.
- `< 1` layer → `400 { "error": "need at least 1 layer" }`.

## Errors (all JSON `{ error }`)
- `400` — too few/many layers, host not allowed, video in flatten, bad dims (flatten).
- `502` — a layer URL failed to fetch (`failed to fetch layer (<status>)`).
- `500` — unexpected.

## Notes for Frontend
- Same fetch-blob-download pattern as today; only `mode:"items"` now accepts `kind` per layer.
- No extra fal.ai/OpenAI calls; no added cost. Runtime ~= sum of fetch times (video can be large — `maxDuration` stays 120s).
