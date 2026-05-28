# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start dev server at http://localhost:3000
npm run build    # Production build
npm run lint     # ESLint
npx tsc --noEmit # Type-check without building
```

No test suite exists. Verify changes by running the dev server and testing in the browser.

## Architecture

### What this is
SZYQAI — a Chinese e-commerce AI image/video generation platform. Users describe a product, pick a platform and deliverable type, and the app generates commercial images/videos using OpenAI GPT Image 2 (via fal.ai) and video models (SeedDance, Veo3).

### Auth
`src/middleware.ts` guards all `/agent/*` and `/api/*` routes via a `szyqai_auth=valid` cookie. Unauthenticated requests redirect to `/login`. The auth API at `/api/auth/route.ts` sets this cookie on password match.

### Main page: `src/app/agent/inspiration/page.tsx`
This is the entire app — one large file (~2900 lines). It contains:
- All UI state (image/video mode, uploaded image, generation results, detail page sections, settings)
- Generation flow: user types prompt → `handleGenerate()` → `/api/expand-prompt` (LLM expands it) → shows 3 variant prompts → user picks one → `/api/generate-stream` (images) or `/api/generate-veo3` / `/api/generate-seeddance` (video)
- Detail page (详情图) flow: separate trigger → `/api/generate-detail-page` (SSE stream)
- `ecomType` state (`"domestic"` | `"international"`) drives both which platform pills are shown and which 详情图 format is used

### Workflow / Orchestration: `src/lib/workflow.ts` + `src/hooks/useWorkflow.ts`
`deriveOrchestration()` in `workflow.ts` is the routing brain — given engine/deliverable/platform/style/audience/mood/ratio/videoModel, it returns:
- `backendRoute`: which API endpoint to call
- `hiddenPromptTemplate`: layered commercial prompt (deliverable template + platform aesthetic + audience psychology + mood + style + ratio composition + quality baseline)
- `effectiveRatio`, `cost`, `isVideoMode`, `uploadLabel`

`useWorkflow.ts` is a hook that holds all UI state and exposes the orchestration config via `useMemo`. The page calls `orchestration.backendRoute` etc. directly.

### Prompt engineering: `src/lib/prompt-framework.ts`
`buildCOTSystemPrompt()` builds the system prompt for `/api/expand-prompt`. Uses Chain of Thought — market rules (China vs Western based on `ecomType`), platform visual rules, conversion goals, ratio composition. Separate `buildVideoCOTSystemPrompt()` for Veo3 and SeedDance.

### Knowledge base: `src/lib/knowledge-base.ts`
- `DETAIL_PAGE_FORMAT_CHINESE` / `DETAIL_PAGE_FORMAT_WESTERN` — injected into the 详情图 planner to enforce section structure
- `PLATFORM_EXAMPLES` — curated example prompts per platform, injected into expand-prompt
- `PLATFORM_RULES` — visual rules per platform
- `src/lib/knowledge-base-user.json` — user-saved prompts (written by `/api/knowledge-base/route.ts`)

### API routes

| Route | Purpose | Notes |
|-------|---------|-------|
| `/api/expand-prompt` | LLM expands user's brief into a full image/video prompt | Uses GPT-4o (with image) or GPT-4o-mini (text-only) |
| `/api/generate-stream` | Image generation via fal.ai GPT Image 2 | SSE stream, supports image-to-image edit |
| `/api/generate-detail-page` | 详情图 multi-section generation | SSE stream, 8 sections (Chinese) or 6 (Western), parallel generation |
| `/api/generate-veo3` | Google Veo 3 video generation via fal.ai | |
| `/api/generate-seeddance` | SeedDance video generation via fal.ai | |
| `/api/upload` | Upload image → convert to JPEG via sharp → upload to fal.ai storage | Returns a fal.ai CDN URL used as `imageUrl` in generation |
| `/api/add-overlay` | Add text/CTA overlay to generated image | |
| `/api/download` | Fetch image URL → convert format (JPEG/PNG/WebP) via sharp → return file | |

### Image generation pattern
All generation uses `fal.subscribe("openai/gpt-image-2", { input: { prompt, image_size, quality, num_images, output_format } })`. Image-to-image uses `"openai/gpt-image-2/edit"` with `image_urls`. Uploaded images are first sent to `/api/upload` which converts them to JPEG and uploads to fal.ai storage — the returned CDN URL is what gets passed to generation APIs.

### SSE streaming pattern
All generation routes return `new Response(ReadableStream, { headers: SSE_HEADERS })`. Each event is `data: {...}\n\n`. The page reads with `res.body.getReader()` and parses JSON from each `data:` line. The 详情图 route sends sections individually as they complete (`event: "section"` with `index`) so the UI can populate out-of-order.

### Styling conventions
- All inline styles — no CSS modules, minimal Tailwind utility classes
- Design tokens: background `#0d0d1a`, sidebar `#111118`, cards `#1a1a2e`, purple primary `#6B4EFF`
- Font: Noto Sans SC (loaded via Google Fonts in layout.tsx)
- No component library

### Environment variables required
```
OPENAI_API_KEY
FAL_KEY
SZYQAI_PASSWORD   # checked by /api/auth/route.ts
```
