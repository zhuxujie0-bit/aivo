# Contract: video-script pacing + multi-step reasoning pipeline

## Endpoint (UNCHANGED — no frontend rewiring needed)
- Method: POST
- Path: `/api/expand-prompt`

## Request body (unchanged)
```json
{
  "userInput": "香水，年轻女性对镜种草",
  "imageModel": "video",          // "video" (SeedDance CN) | "veo3" (Veo3 EN) | "gpt-image-2" (image)
  "deliverable": "种草视频",
  "platform": "小红书",
  "ecomType": "domestic",
  "videoDuration": 15,
  "outputLanguage": "中文"
}
```

## Response (unchanged)
```json
{ "expandedPrompt": "string", "suggestedCta": "string (veo3 only)" }
```

## What changed (backend only)
- **Pacing/语速 fix** in `src/lib/prompt-framework.ts`: new §1b speech-pacing rule
  (both Veo3 EN + SeedDance CN paths). Per-shot dialogue budget = **shot_seconds ×
  ~3.5 Chinese chars/sec** (≈2 English words/sec). 2s shot ≤ ~7字, 3s ≤ ~10字, 4s ≤ ~14字.
  Speech is natural + slightly slow with pauses/留白; long lines must be shortened or
  split across shots; silent action/product shots are encouraged. 语速 written
  偏慢/自然 in the Voice block, never 偏快.
- **Multi-step reasoning** in `src/app/api/expand-prompt/route.ts` (video path only):
  the single GPT call is replaced by `runVideoScriptPipeline()`
  (`src/lib/video-script-pipeline.ts`): Pass A PLAN (timed beat outline) → Pass B
  WRITE (final production prompt) → Pass C SELF-CRITIQUE (fixes any shot whose line
  exceeds its per-second budget / rushed-speech / AI-feel). 3 calls max, reuses
  `OPENAI_TEXT_MODEL`. IMAGE path is a single call, unchanged.

## Notes for Frontend
- Nothing to do. Same request + response shape. Output is now a tighter, reasoned,
  multi-beat script with short per-shot lines and explicit slow/natural pacing.

## Cost / latency
- Image: 1 LLM call (unchanged).
- Video: 3 LLM calls (PLAN ≤1400 tok, WRITE ≤3000 tok, CRITIQUE ≤3000 tok) on
  `OPENAI_TEXT_MODEL`. ~3x the old per-video text cost; no fal.ai cost change.
  Pass C degrades gracefully (keeps the WRITE draft if it blips).
