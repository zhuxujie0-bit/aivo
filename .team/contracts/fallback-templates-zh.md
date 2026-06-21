# Contract: Language-aware FALLBACK prompt templates (zh/en)

Branch: `fix/fallback-templates-zh` (off `origin/main`)
Owner: api-dev · Scope: `src/lib/**` (+ 1 tiny page hook). No API routes, no new endpoints, no fal.ai/OpenAI calls.

## What this fixes

The **fallback** prompt path — used when AI优化 (LLM expand) is **OFF or fails** — produced an
all-English prompt even for Chinese platforms + Chinese input (e.g. 拼多多 + 手串). The fallback
prompt is `buildCommercialPrompt(userText, orchestration.hiddenPromptTemplate)`, and
`hiddenPromptTemplate` was assembled from English-only data in `workflow.ts`.

Both consumers are fixed by a single change to `deriveOrchestration`:
- Image fallback: `page.tsx` `handleGenerate` direct path + the variant-fetch `fallback`.
- Video fallback: `page.tsx` image-to-video `buildCommercialPrompt(...)` before the LLM call.

The **LLM/COT path is untouched** (`buildCOTSystemPrompt` already honors `promptLang`; SeedDance
system prompt is already Chinese). Only the fallback gains a Chinese variant + language selection.

## New module — `src/lib/prompt-templates-i18n.ts`

Bilingual fallback fragments, structured as DATA so a future admin
(`feat/admin-backend-v2`) can read/override them. Shape:

```ts
export type TemplateLang = 'zh' | 'en'
export interface LangText { zh: string; en: string }
export function pickLang(t: LangText, lang: TemplateLang): string  // returns t[lang]

export const MARKET_RULES_I18N:            Record<'China' | 'Western', LangText>
export const PLATFORM_PROMPT_SUFFIX_I18N:  Record<Platform, LangText>     // all 20 platforms
export const DELIVERABLE_PROMPT_TEMPLATE_I18N: Record<Deliverable, LangText>
export const AUDIENCE_PROMPTS_I18N:        Record<Audience, LangText>
export const MOOD_PROMPTS_I18N:            Record<Mood, LangText>
export const STYLE_PROMPTS_I18N:           Record<StyleTag, LangText>
export const RATIO_COMPOSITIONS_I18N:      Record<string, LangText>
export const COMMERCIAL_BASE_I18N:         LangText
export const PHOTOGRAPHER_REFS_I18N:       Partial<Record<StyleTag | Mood, LangText>>
export const CAMERA_SPECS_I18N:            Partial<Record<StyleTag, LangText>>
export const VIDEO_DIRECTOR_REFS_I18N:     Partial<Record<Deliverable | StyleTag | Mood, LangText>>
```

The English side of every entry is byte-identical to the strings that currently ship in
`workflow.ts` / `prompt-framework.ts` (so the en path is a no-op regression). The zh side is the
new Chinese commercial-photography phrasing.

## `deriveOrchestration` (src/lib/workflow.ts)

New optional field on the input state:

```ts
promptLang?: TemplateLang   // explicit override; when omitted, derived from market
```

Language resolution (inside the function):
```
templateLang = promptLang ?? (market === 'China' ? 'zh' : 'en')
```
Every `parts.push(...)` now reads the i18n table for `templateLang` instead of the English const.
Join, layer order, and the `白底主图` ref-skip logic are unchanged → prompt SHAPE is stable.

`OrchestrationConfig`, `backendRoute`, `cost`, `effectiveRatio`, etc. are **unchanged**.

## Notes for Frontend

- No new endpoint, no request/response change. This is prompt-assembly only.
- The reported bug (拼多多 + 手串 → all-English fallback) is **already fully fixed** with NO page
  change: 拼多多 is a domestic platform → market=China → the fallback now emits Chinese.
- `useWorkflow(ecomType, promptLang?)` gains an optional 2nd arg. Omit it → market-driven
  default (unchanged behavior). This is backward-compatible; nothing in `page.tsx` must change.
- OPTIONAL enhancement to also cover "Chinese brief on a *Western* platform" (e.g. user types 中文
  but picked Amazon/international): pass a detected language into the hook. `detectPromptLang` is
  exported from `@/lib/prompt-templates-i18n` (CJK regex → 'zh' | 'en' | undefined). Because the
  hook arg is set once (not per-message), the simplest precise wiring is at the 3 fallback call
  sites in `src/app/agent/inspiration/page.tsx` — recompute the template for the actual brief:

  ```ts
  import { deriveOrchestration } from "@/lib/workflow";
  import { detectPromptLang } from "@/lib/prompt-templates-i18n";
  // …at each `buildCommercialPrompt(userText, orchestration.hiddenPromptTemplate)` site:
  const tmpl = deriveOrchestration({
    engine: wf.engine, deliverable: wf.deliverable, platform: wf.platform,
    style: wf.style, audience: wf.audience, mood: wf.mood,
    ratio: orchestration.effectiveRatio === orchestration.effectiveRatio ? wf.ratio : wf.ratio,
    videoModel: wf.videoModel, ecomType, promptLang: detectPromptLang(userText),
  }).hiddenPromptTemplate;
  const rawPrompt = buildCommercialPrompt(userText, tmpl);
  ```
  (3 sites: image direct path ~L2460, variant `fallback` ~L2534, image-to-video ~L2799.)
  This is a frontend-territory edit — I'm leaving it to `@frontend-dev`; it is NOT required to fix
  the reported bug.
- Cost: **0** (no model calls added). Runtime: unaffected.

## For the admin-backend agent (`feat/admin-backend-v2`)

All fallback fragments now live in ONE file (`src/lib/prompt-templates-i18n.ts`) as
`Record<Key, {zh,en}>` tables + `pickLang`. To build template management: read these exports,
let the admin edit zh/en per key, and (optionally) inject overrides ahead of `deriveOrchestration`.
Nothing is buried inline in `workflow.ts` anymore — `deriveOrchestration` only *selects* by language.
