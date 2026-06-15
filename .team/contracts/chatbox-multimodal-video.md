# Contract: Chat-box Multi-modal Video

Backend for the chat-box multi-modal video generator. Frontend-dev builds the
chat box against this contract. Branch: `feat/alipay-payment`.

Two endpoints:
1. `POST /api/upload` — now multi-file + audio/video aware (backward compatible)
2. `POST /api/generate-video` — routes inputs to the right fal video model

Polling reuses the existing **`GET /api/video-status`** (unchanged).

All three routes are auth-protected (covered by `/api/generate*` / `/api/upload`
prefixes in `src/proxy.ts`).

---

## 1. POST /api/upload  (multi-file, backward compatible)

`multipart/form-data`.

### Request
- **New:** append one or more files under the field name **`files`** (repeatable):
  `files=<File>` × N. Images, audio, and video are all accepted.
- **Legacy (still works):** a single `file=<File>` field.

Per-kind validation (`src/lib/fal-media.ts`):
| kind  | accepted MIME      | max size |
|-------|--------------------|----------|
| image | `image/*`          | 25 MB    |
| audio | `audio/*`          | 25 MB    |
| video | `video/*`          | 100 MB   |

Images are re-encoded to JPEG (sharp, auto-rotate, q90) then uploaded to
fal.storage. Audio/video are validated and passed through to fal.storage
untouched.

### Response  `200`
```json
{
  "files": [
    { "url": "https://fal.media/...", "kind": "image", "mime": "image/jpeg", "name": "a.png" },
    { "url": "https://fal.media/...", "kind": "audio", "mime": "audio/mpeg",  "name": "v.mp3" }
  ]
}
```
- `kind` is one of `"image" | "audio" | "video"`.
- **Backward compat:** when the request used the legacy single `file` field
  (and no `files`), the response ALSO includes a top-level `url`:
  ```json
  { "url": "https://fal.media/...", "files": [ { ...one entry... } ] }
  ```
  Existing callers that read `data.url` keep working unchanged.

### Errors
- `400 { "error": "No file provided" }`
- `500 { "error": "<message>" }` (includes validation failures, e.g.
  `"audio too large: ... (max ...)"`, `"Unsupported media type: ..."`)

---

## 2. POST /api/generate-video

`application/json`. Submits to the fal queue **asynchronously** and returns a
`requestId` immediately (does NOT wait for the video). Frontend then polls
`/api/video-status`.

### Request body
```json
{
  "prompt": "string (optional)",
  "images": ["https://fal.media/...", "..."],   // optional, ordered fal CDN urls
  "audioUrl": "https://fal.media/...",            // optional
  "videoUrl": "https://fal.media/...",            // optional
  "model": "auto",                                  // 'auto' | '<fal id>' | 'kling-elements'
  "ratio": "9:16",                                  // optional; veo maps to 16:9 / 9:16
  "duration": 5                                      // optional seconds, default 5
}
```
- Every url in `images` / `audioUrl` / `videoUrl` MUST be a fal host
  (`fal.media` / `fal.ai` / `fal.run`, https) — others are rejected with `400`.
- At least one of `prompt | images | audioUrl | videoUrl` is required.
- All these urls come from `/api/upload` responses (use the `url` of each file).

### Response  `200`
```json
{
  "requestId": "fal-request-id",
  "model": "fal-ai/veo3.1/image-to-video",
  "kind": "imageToVideo",
  "cost": 40
}
```
- `kind` ∈ `lipsync | talkingAvatar | firstLastFrame | klingElements | imageToVideo | textToVideo`
- `cost` is the 算力 (compute-credit) charge for this path (see table below).

### Errors
- `400 { "error": "url host not allowed: <url>" }`
- `400 { "error": "At least one of prompt / images / audioUrl / videoUrl is required" }`
- `500 { "error": "<message>" }`

---

## Input → fal model routing (as implemented in `selectVideoModel`)

| Inputs                                   | fal model                                         | kind           | input keys |
|------------------------------------------|---------------------------------------------------|----------------|------------|
| videoUrl + audioUrl (re-voice/lipsync)   | `fal-ai/sync-lipsync/v2/pro`                       | `lipsync`      | `video_url`, `audio_url`, `sync_mode` |
| 1 image + audioUrl (口播 talking avatar)  | env `FAL_TALKING_AVATAR_MODEL` → `fal-ai/hedra/character-3` (fallback `fal-ai/hunyuan-avatar`) | `talkingAvatar` | `image_url`, `audio_url`, `prompt?` |
| ≥2 images, no audio (default)            | `fal-ai/veo3.1/fast/first-last-frame-to-video`     | `firstLastFrame` | `first_frame_url`=imgs[0], `last_frame_url`=imgs[-1], `prompt?`, `aspect_ratio`, `duration`, `resolution`, `generate_audio` |
| ≥2 images + `model:'kling-elements'`     | `fal-ai/kling-video/v1.6/standard/elements`        | `klingElements` | `input_image_urls` (≤4), `prompt?`, `aspect_ratio`, `duration` |
| 1 image, no audio                        | `fal-ai/veo3.1/image-to-video`                     | `imageToVideo` | `prompt`, `image_url`, `aspect_ratio`, `duration`, `resolution`, `generate_audio` |
| 0 images, prompt only                    | `fal-ai/veo3.1`                                    | `textToVideo`  | `prompt`, `aspect_ratio`, `duration`, `resolution`, `generate_audio` |

Routing precedence (top match wins): video+audio → image+audio → ≥2 img kling →
≥2 img first-last → 1 img → text. Talking-avatar id is env-configurable and the
route defensively retries the fallback model if the primary submit throws.

---

## 算力 (compute-credit) cost per path

| Path                              | kind            | 算力 cost |
|-----------------------------------|-----------------|-----------|
| video + audio lipsync             | `lipsync`       | **45**    |
| image + audio talking avatar (口播)| `talkingAvatar` | **55**    |
| first-last / multi-image          | `firstLastFrame` / `klingElements` | **50** |
| single-image / text-only          | `imageToVideo` / `textToVideo` | **40** |

Exposed in the `generate-video` response as `cost`, and exported from
`src/lib/fal-media.ts` as `COMPUTE_COST` for frontend display.

---

## fal $ cost notes (per generation, approximate)

- `veo3.1` / `veo3.1/image-to-video` / `veo3.1/fast/first-last-frame-to-video`:
  Veo 3 is fal's priciest tier — roughly **$0.30–0.75 per generation** at 5–8s /
  720p (audio on). The `fast` first-last variant is cheaper than full veo3.1.
- `kling-video/v1.6/standard/elements`: mid-tier, ~**$0.15–0.35** per clip.
- `sync-lipsync/v2/pro`: priced by output length, ~**$0.10–0.30** per clip.
- `hedra/character-3` (talking avatar): priced by output seconds,
  ~**$0.10–0.40** per clip; `hunyuan-avatar` fallback similar.

Exact fal pricing varies — confirm against current fal.ai dashboard before
launch. The 算力 numbers above are the user-facing charge, not the raw fal $.

---

## Notes for Frontend

1. Upload first: send each picked file to `/api/upload` (use `files` field),
   read `data.files[i].url` + `.kind` to bucket images / audio / video.
2. Call `/api/generate-video` with the fal urls. Show `cost` (算力) before/after.
3. Poll `GET /api/video-status?requestId=<id>&model=<model>` (URL-encode `model`)
   every ~3s until `status === "COMPLETED"` (`videoUrl`) or `"FAILED"` (`error`).
4. Default duration 5s / 720p → submit stays under Vercel's 60s cap. Generation
   itself runs on fal's queue, so total wall-clock can be 30–120s — that's fine,
   it's polled, not held open.
5. `model: 'kling-elements'` is the only special string the UI needs to send for
   the multi-image elements path; everything else routes on `'auto'`.
