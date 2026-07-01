# Code Review: LLM output language ALWAYS matches user INPUT language

Date: 2026-07-01
Branch: fix/llm-match-input-language (off origin/main, uncommitted working tree)
Diff: origin/main...working tree — 7 tracked files modified + 1 new file (`src/lib/lang.ts`) + contract
(Note: task brief listed `workflow.ts` and `useWorkflow.ts` as changed — they are NOT modified;
they already accepted the optional `promptLang`/`TemplateLang` param, so no edit was needed. Diff verified via `git status`.)

## Verdict
**CHANGES REQUESTED** — the language threading itself is correct and type-clean, but the `temperature: 0.3` pins on the two DIRECT-to-`OPENAI_TEXT_MODEL` pipelines are unvalidated and can hard-400 two core paid features with no failover. Clear this one item (verify against the prod model, or drop temperature from the direct calls) and it flips to PASS.

## Skills run
- **/security-review** (scoped to the diff): no findings. No `middleware.ts`/auth/new-route/secret/env/file-I/O changes. Both touched routes (`/api/expand-prompt`, `/api/generate-detail-page`) already sit behind the `/api/*` cookie guard in `src/middleware.ts` — no new prefix to register. The change makes the server AUTHORITATIVE on language and stops trusting the client-supplied `outputLanguage` for language (defense-in-depth positive). `detectLang` uses trivial single-char classes (`/[一-鿿]/`, `/[A-Za-z]/`) — no ReDoS, no injection surface.
- **/code-review** (dimensional pass + `npx tsc --noEmit`): changed files are type-clean (0 errors in any changed file). Correctness of language threading verified end-to-end (see below). One runtime risk found (temperature pins on the no-failover direct calls).

## Findings

### 🔴 Blocking (must fix / verify before QA)

1. **`temperature: 0.3` on the two DIRECT `OPENAI_TEXT_MODEL` pipelines is unvalidated and has no failover** — `src/lib/video-script-pipeline.ts:92,126,159` (3 calls) and `src/lib/image-deepthink-pipeline.ts:81,117,145,177` (4 calls).
   - These call `openai.chat.completions.create({ model: OPENAI_TEXT_MODEL, temperature: 0.3, ... })` where `openai = getOpenAI()` (`expand-prompt/route.ts:26`, `new OpenAI({ apiKey: OPENAI_API_KEY, baseURL: OPENAI_BASE_URL })`) and `OPENAI_TEXT_MODEL` defaults to **`gpt-5.4`** (`src/lib/openai-model.ts:1`). Reasoning-family models (o1/o3/gpt-5) historically reject `temperature != 1` with a **400**. These calls have **NO failover** — a single 400 is fatal and breaks **video-script generation** (all video 台词) and **deepThink image generation** — both paid, both uncaught by `tsc`/`build`.
   - **The contract's safety argument is factually wrong.** It claims "intent.ts already ships `temperature: 0.3` through the same providers without issue." But `git show origin/main:src/lib/intent.ts | grep temperature` → **nothing**: intent.ts's `temperature` is a NEW `+` line in THIS diff, never run in prod. The ONLY pre-existing shipped `temperature` usage is `src/app/api/hotel-promo/classify/route.ts:56` — and that's on **`VISION_MODEL` (gpt-4o)** via a **different client + baseURL** (`OPENAI_IMAGE_BASE_URL`), which proves nothing about `gpt-5.4` on the text endpoint. So there is **zero in-repo evidence** the configured text model accepts non-default temperature.
   - **Resolution (either is fine):**
     (a) Run ONE real video-script generation AND ONE deepThink image generation against the **production-configured** `OPENAI_TEXT_MODEL` and confirm no 400 (a local/QA model that accepts temperature would MASK a prod break — must be the prod model); OR
     (b) Drop `temperature` from the two direct-pipeline files (keep it on the `chatCompletionWithFallback` calls in expand + intent, which fail over on 4xx per `llm.ts`, so a rejection there degrades gracefully rather than 500ing).
   - Owner: @api-dev

### 🟡 Should fix (follow-up, non-blocking)

1. **Overlay/subtitle language can now diverge from spoken dialogue (trade-off (a))** — `page.tsx` still feeds `outputLang` (now defaulting `中文`, decoupled from input) to `/api/add-overlay` → VEED subtitle language. An **English-input** user who never opens the 语言 picker gets English spoken 台词 (server-detected) but a `中文`-defaulted subtitle track. Real mismatch, but: (i) `add-overlay/route.ts` is out of this task's scope, (ii) fixing it would contradict decision G's "default 中文", (iii) manual 语言 picker is a workaround. **Recommend follow-up PR, do NOT block.** QA should specifically exercise English-input video + overlay.
   - Owner: @api-dev (follow-up)

2. **`src/lib/agent/tools.ts` (Agent Mode) still has the old bug** — it builds `textLang` from `ctx.outputLanguage` (market) and hardcodes "Write this prompt in Simplified Chinese", omitting `promptLang`. Same bug class, out of the D–G scope (compiles fine against the new optional params → defaults to Chinese). **Recommend follow-up PR.**
   - Owner: @api-dev (follow-up)

### 🟢 Nice to have / nits

1. **`inputLang` not synced on the AI-rewrite fill (`page.tsx:6515`)** — the AI优化 rewrite writes `d.expandedPrompt` into the composer but does not call `setInputLang`/`.focus()`. Impact is minimal: `inputLang` only feeds the AI优化-**OFF** fallback template, and by that point `inputLang` already agrees with the input's language (synced per-keystroke via `onInput`). Optional: add `setInputLang(detectTemplateLang(d.expandedPrompt))` for defense-in-depth.
   - Caveat on the sync mechanism: example-click (`4845-4846`) and project-restore (`1399-1402`) rely on programmatic `.focus()` firing `onFocus` to sync `inputLang`. If the composer is **already focused**, browsers do NOT re-fire `focus`, so the sync would depend on the click first blurring the composer. Non-blocking (again, only affects the AI优化-off fallback template), but worth naming.

2. **Stale veo3 CTA wording (trade-off (c))** — `expand-prompt/route.ts:319` still says "call-to-action in the output language". Cosmetic: the CTA is LLM-generated inside a prompt now hard-pinned to the input language, so it follows correctly. Leave as-is or tidy in a follow-up.

3. **Correction to the implementer's trade-off (b) description** — the note says Korean detects "as English". It does not: Hangul (U+AC00–U+D7AF) is neither Han nor an ASCII letter, so `detectLang(Korean)` → **中文** (the empty/ambiguous default), not English. Japanese kanji → 中文; pure-kana Japanese → 中文. Net: all non-Latin, non-Han scripts fall to the `中文` default. This is consistent with the "always match input (中/EN), default 中文" decision — **acceptable, not a regression**, just correcting the description.

## Correctness of language threading (verified)
- **Chat reply** (`intent.ts`): `replyLang = detectLang(userInput)` + hard "用与用户输入相同的语言回答" rule. Old market-derived `lang` removed. ✓
- **Image prompt body** (`prompt-framework.ts` `buildCOTSystemPrompt`): `lang = promptLang || 中文`; `promptLang` fed from `detectLang(effectiveInput)` label in `expand-prompt/route.ts`. New HARD top-of-prompt + closing directive subordinates English scaffolding to the input language. ✓
- **In-image text** (`expand-prompt/route.ts:~150`): `textLang = promptLang` (was `outputLanguage`). Now follows input, not market. ✓
- **In-image text, detail page** (`generate-detail-page/route.ts:~143`): `outputLanguage = detectLang(productDesc)` (was `body.outputLanguage`). Body stays English by design. ✓
- **Video 台词** (`prompt-framework.ts` `buildVideoCOTSystemPrompt` + `video-script-pipeline.ts`): new `promptLang`/`dialogueLang` param + unconditional 台词-language directive on both veo3 & seeddance branches; pipeline `dialogueLangOf()` uses detected input lang. ✓
- **Error/fallback template** (`workflow.ts` `deriveOrchestration` — unchanged file): `lang = promptLang ?? (market==='China'?'zh':'en')`; page now passes `detectTemplateLang(input)` via `useWorkflow(ecomType, inputLang)`. ✓
- **Market decoupling**: `ecomType` still drives `market`/`MARKET_RULES`/aesthetic + platform pills everywhere; ONLY language was decoupled (`switchEcomType` no longer touches `outputLang`; project-restore no longer market-derives it). No aesthetic regression. ✓
- No path still keyed off the old market-derived `outputLanguage` for language within the changed files (client still sends it; server deliberately ignores it — `expand-prompt` no longer destructures it, `intent`/`video-script` keep it only as a deprecated param). ✓

## Checks
- [x] `tsc --noEmit` passes on all CHANGED files (0 errors). The 2 reported errors are stale `.next/types/` artifacts for `admin/users/page` + `agent/userCenter/page` — not in this diff, last touched in an unrelated commit (`ba254e3`). Pre-existing, not caused by this change.
- [x] No new protected routes (no `middleware.ts` change; both touched routes already guarded).
- [x] No new colors/fonts (no `.css`/style/token changes; brand lock intact).
- [x] No needless duplication — detection centralized in `src/lib/lang.ts`, reused by every entry point (removes the inline `/[一-鿿]/`). Good reuse.
- [x] Edits to shipped files don't break existing callers — `intent`/`video-script` keep deprecated params for caller compat; `useWorkflow`/`deriveOrchestration` params were already optional.
- [ ] **Runtime: temperature accepted by prod `OPENAI_TEXT_MODEL`** — UNVERIFIED (🔴 #1).

## Trade-off recommendations for Winston
- **(a) overlay/subtitle divergence** → FOLLOW-UP, do not block. Route out of scope; manual picker is a workaround; QA should test English-input video + overlay.
- **(b) binary detectLang (no JP/KR 台词)** → ACCEPTABLE, do not block. Mandated by the "use detectLang" decision. (Note: Korean → 中文, not English, per the correction above.)
- **(c) stale veo3 CTA wording** → COSMETIC follow-up, do not block.
- **The one thing that must clear before merge** is 🔴 #1 (temperature on the no-failover direct pipeline calls). Cheap to verify or revert.
