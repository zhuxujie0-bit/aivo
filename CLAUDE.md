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

### Business & legal context
The product is operated by a **China-registered company** (中国公司, has 营业执照). This is the assumption to default to for any payments or auth/login architecture: WeChat Pay, Alipay, WeChat/Alipay login (OAuth), and Aliyun/Tencent Cloud SMS are all directly available to a China entity — no cross-border / Alipay+ / Antom workaround is needed. (Winston also has a separate Singapore company for his other brand, modaydaily — that one is NOT the SZYQAI operating entity.)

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
| `/api/expand-prompt` | LLM expands user's brief into a full image/video prompt | Uses `OPENAI_TEXT_MODEL` (defaults to GPT-5.4) |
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
OPENAI_TEXT_MODEL    # optional; defaults to gpt-5.4
FAL_KEY
SZYQAI_PASSWORD   # checked by /api/auth/route.ts
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
```

---

## Agent Team

This project uses Claude Code's Agent Teams feature for parallel multi-agent development. The build team is **5 agents** (`graphic-designer`, `frontend-dev`, `api-dev`, `code-reviewer`, `qa-tester`), plus a `flyelep-scraper` competitor-research agent. Each has a **primary territory**; cross-territory edits to existing files are allowed when a task genuinely needs them — **on a feature branch, behind the Code Reviewer gate, with `main` always protected** (see Hard rules).

### Roles + ownership

| Agent | Primary territory | Guardrails |
|-------|-------------------|------------|
| `graphic-designer` | NEW assets in `public/tool-demos/`, `public/gallery/`; `scripts/gen-*.mjs`; `.team/design-specs/*.md` | Writes briefs, not code. Never overwrites a shipped `public/` asset (save `v2-*` for A/B). Never changes brand palette/fonts. |
| `frontend-dev` | `src/app/**/page.tsx`, `src/components/**`, `src/app/globals.css` | May edit other `src/` files when a task needs it — branch + Code-Review only. Never new colors/fonts. Browser smoke self-check before QA handoff. |
| `api-dev` | `src/app/api/**`, `src/lib/**`, `src/middleware.ts` | May edit UI files when a task needs it — branch + Code-Review only. Registers every new auth-protected route in `middleware.ts`. |
| `code-reviewer` | `.team/reviews/*.md` | Never edits source — reports + **gates** the diff (`/code-review` + `/security-review`). Devs fix. |
| `qa-tester` | `.team/qa-reports/*.md`, `.team/messages/*.md` | Never edits source — reports only. |
| `flyelep-scraper` | `.team/research/*.md` (Flyelep.cn competitor research) | Research/browser only — no source edits. |

### Brand lock (CRITICAL)

The ENGINTEL visual brand is **locked**. Agents may never propose new colors, gradients, or fonts:

- Background `#0d0d1a` | sidebar `#111118` | cards `#1a1a2e` | primary purple `#6B4EFF`
- Typography: Noto Sans SC (loaded in `layout.tsx`)

All design work is **additive only** — propose new sections/features in the locked palette. Never redesign anything shipped. New demo assets always save as new filenames (e.g. `gallery/v2-*.jpg`), never overwrite existing.

External inspiration source for the graphic-designer: **www.infimind.com** — for layout/motion/composition cues only, never colors or fonts.

### Slash commands

- `/team-build <feature>` — full build (designer → frontend + api in parallel → **code review** → QA → PR)
- `/team-polish <area>` — polish run (designer + frontend → **code review** → QA → PR, no API)
- `/team-audit` — solo QA scan of the whole app, report only

### Shared scratchpad: `.team/`

- `contracts/` — API Dev publishes endpoint shape before Frontend Dev wires it up
- `design-specs/` — Graphic Designer publishes polish briefs before Frontend Dev implements
- `reviews/` — Code Reviewer publishes diff findings; devs read to fix (gate before QA)
- `qa-reports/` — QA Tester publishes findings; devs read to fix
- `research/` — Flyelep-scraper competitor-research reports
- `messages/` — Inter-agent direct messages (optional)

### Hard rules for every agent

- **BRANCH + REVIEW (top rule, updated 2026-06-10 — replaces the old additive-only rule):** Agents MAY modify existing files when a task genuinely needs it — but only on a **feature branch**, never on `main`. Every change to a shipped file must (a) pass the **Code Reviewer** gate (`/code-review` + `/security-review` on the diff), (b) pass `npx tsc --noEmit`, and (c) ship via PR for Winston to merge. The live ENGINTEL site is protected by the **PR boundary + review gate**, not by a no-edit rule. Prefer **reuse over duplication** now that editing shared `src/lib` helpers is allowed. (Shipped `public/` assets are still never overwritten — save `v2-*` variants for A/B.)
- Plan-approval mode is ON: for `[approve]` and `[plan]` tasks, agent posts plan and waits for approval before writing code
- Every commit preceded by `npx tsc --noEmit` (must pass)
- Never push directly to `main` for `[approve]` or `[plan]` tasks — always a feature branch
- Vercel Hobby silently caps function execution at 60s — new image-gen routes must default to `imageQuality: "medium"` until this is resolved (see TASKS.md P0)

### Task backlog

See `TASKS.md` at repo root for the full prioritized list.
