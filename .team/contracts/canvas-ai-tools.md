# Contract: Canvas AI Tools (6 routes)

All routes live under `src/app/api/ai-tool/` and are covered by the existing
`/api/ai-tool` entry in `middleware.ts` `PROTECTED_PREFIXES` (login required — no
middleware change needed). Every route is `POST`, returns JSON, and on failure
returns `{ error: string }` with status 400 (bad input) or 500 (runtime).

**Boundary guarantee (user's explicit ask):** every generative tool is prompted/
parameterized to PRESERVE the original product — output must not become a
different/altered product. See per-route notes.

---

## 1. AI超清 (clarity upscale) — `POST /api/ai-tool/enhance`
- Model: `fal-ai/clarity-upscaler` · maxDuration 180
- Request:
```json
{ "imageUrl": "https://...fal.media/..." }
```
- Response: `{ "url": "https://...fal.media/..." }`
- Boundary: `creativity: 0.25` (LOW) + `resemblance: 1` (HIGH) + `num_inference_steps: 18`
  → adds clarity/detail without changing the product.
- fal cost: ~$0.012/run (clarity-upscaler). Runtime 20–60s.

## 2. 图文分离 (text removal) — `POST /api/ai-tool/text-removal`
- Model: `fal-ai/image-editing/text-removal` · maxDuration 120
- Request:
```json
{ "imageUrl": "https://...fal.media/..." }
```
- Response: `{ "url": "https://...fal.media/..." }`
- Boundary: model removes on-image text and keeps the background/product intact.
- fal cost: ~$0.04/run. Runtime 10–30s.

## 3. 图片翻译 (image translate) — `POST /api/ai-tool/translate`
- Model: `openai/gpt-image-2/edit` · maxDuration 120
- Request:
```json
{ "imageUrl": "https://...fal.media/...", "targetLang": "英文" }
```
  - `targetLang` optional, default `"英文"` (e.g. 英文 / 日文 / 中文 / 西班牙文 …)
- Response: `{ "url": "https://...fal.media/..." }`
- Boundary: STRICT prompt — "Keep the product/object EXACTLY as-is — pixel-identical
  product, background, layout, composition, colors, lighting. ONLY translate every
  piece of visible text into ${targetLang}…". Params: `image_size:"auto"`,
  `quality:"medium"` (per Vercel-60s rule), `num_images:1`, `output_format:"png"`.
- fal cost: gpt-image-2 medium edit ~$0.04/image. Runtime 20–50s.

## 4. 智能延展 (directional outpaint) — `POST /api/ai-tool/outpaint`
- Model: `fal-ai/image-apps-v2/outpaint` · maxDuration 120
- Request:
```json
{ "imageUrl": "https://...fal.media/...", "direction": "all", "amount": 256 }
```
  - `direction` ∈ `up | down | left | right | all` (default `all`)
  - `amount` px, default 256, clamped 64..700
  - direction → `expand_top/bottom/left/right`; non-selected sides = 0; `all` = all four = amount
- Response: `{ "url": "https://...fal.media/..." }`
- Boundary: prompt keeps the existing product, position, composition, style and
  lighting unchanged — only newly added margins are filled. Output is LARGER than
  source — frontend should place by new dimensions.
- fal cost: ~$0.04/run. Runtime 20–60s.

## 5. 局部重绘 (inpaint) — `POST /api/ai-tool/inpaint`
- Model: `fal-ai/flux-pro/v1/fill` (FLUX Fill) · maxDuration 120
- Request:
```json
{ "imageUrl": "https://...fal.media/...", "maskUrl": "https://...fal.media/...", "prompt": "..." }
```
  - `imageUrl` AND `maskUrl` required (400 if missing). Both must be fal CDN URLs
    (`isAllowedImageHost` enforced — 400 otherwise). White mask = repaint, black = keep.
  - `prompt` optional (describes what to paint into the masked area).
- Response: `{ "url": "https://...fal.media/..." }`
- Boundary: the mask inherently protects unmasked product pixels; prompt is suffixed
  with "blend seamlessly… keep everything outside the masked area untouched."
- Frontend: build the mask in-canvas → upload via `/api/upload` to get `maskUrl` first.
- fal cost: FLUX Pro Fill ~$0.05/run. Runtime 15–40s.

## 6. 裁剪 (crop) — `POST /api/ai-tool/crop`  (no AI, server-side sharp)
- maxDuration 60
- Request (all coordinates are FRACTIONS 0..1 of the source image):
```json
{ "imageUrl": "https://...fal.media/...", "left": 0.1, "top": 0.1, "width": 0.5, "height": 0.5 }
```
  - `imageUrl` must be a fal CDN URL (`isAllowedImageHost` — 400 otherwise).
  - `left/top/width/height` must be finite numbers (400 otherwise); converted to
    pixels via image metadata, clamped within bounds, width/height ≥ 1.
- Response: `{ "url": "https://...fal.media/..." }` (cropped PNG uploaded to fal storage)
- fal cost: $0 generation (sharp crop) + fal storage upload only. Runtime <5s.

---

## Notes for Frontend
- All responses are plain JSON (`{ url }`), NOT SSE — read with `await res.json()`.
- Always check for `{ error }` in the body and on non-200 status.
- enhance / outpaint return images that may differ in size from the source
  (upscale enlarges; outpaint enlarges) — place by the returned image's natural size.
- inpaint + crop require a prior fal CDN URL: run source/mask through `/api/upload`
  before calling these routes.
