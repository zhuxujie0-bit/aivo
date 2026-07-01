# Contract: LLM output language ALWAYS matches user input language

Branch: `fix/llm-match-input-language` (off latest `origin/main`)
Decision (Winston): output language = the user's INPUT language. Chinese in → Chinese out; English in → English out. Language is NEVER driven by the market toggle (`ecomType`). `ecomType` drives ONLY aesthetic/market rules. Ambiguous/empty input → default 简体中文 (user base is Chinese sellers).

## New shared helper — `src/lib/lang.ts`

```ts
export type InputLang = "中文" | "English";
detectLang(text?: string | null): InputLang          // any CJK Han char → 中文; else ASCII letters → English; else 中文
promptLangLabel(lang: InputLang): string              // "Simplified Chinese (中文简体)" | "English"
detectPromptLangLabel(text?): string                  // = promptLangLabel(detectLang(text))
detectTemplateLang(text?): "zh" | "en"                // for workflow.ts fallback template (TemplateLang)
```

Detection regex `[一-鿿]` is the same one expand-prompt already used inline (`/[一-鿿]/`). Now centralized and reused everywhere.

## Server is authoritative on language

Every server entry point detects the language from the **actual user input it receives** and uses it for prompt body, chat reply, in-image text, and spoken video 台词. The client's market-derived `outputLanguage` is no longer trusted for language (it is now vestigial; left in payloads for minimal-diff, ignored by the listed routes).

| Path | Before | After |
|------|--------|-------|
| `/api/expand-prompt` (image body) | `promptLang` from input ✓ but weak directive, no temperature | input lang + STRONG top+closing directive, temperature 0.3 |
| `/api/expand-prompt` (in-image text) | client `outputLanguage` (market) | detected input lang (same as body) |
| `/api/expand-prompt` (video) | `outputLanguage` → pipeline | detected input lang → pipeline + `dialogueLang` into video COT |
| chat `routeIntent` (`/api/chat`) | reply in market `outputLanguage` | reply in language of user's latest message (detected), default 中文, temp 0.3 |
| video `buildVideoCOTSystemPrompt` | veo3 台词 hardcoded ENGLISH; seeddance hardcoded 中文 | new `dialogueLang` param; unconditional directive: structure may stay EN/ZH, every quoted 台词 in detected input lang |
| `video-script-pipeline` | `lang !== "中文"` → English台词 | fed detected input lang; temp 0.3 on all 3 passes |
| `/api/generate-detail-page` (in-image text) | client `outputLanguage` | `detectLang(productDesc)` (body stays English — intentional) |
| `workflow.ts` fallback template | market-derived `lang` | page passes `detectTemplateLang(input)` into `useWorkflow(ecomType, inputLang)` (reactive `inputLang` state kept in sync in the composer `onInput`/`onFocus`); `deriveOrchestration` + `useWorkflow` already accepted the optional `promptLang` param |

## Temperature pin
`chatCompletionWithFallback` already accepts `temperature` (its param type is `Omit<ChatCompletionCreateParamsNonStreaming,"model">`, and `sendParams` spreads it straight into `.create()`). So the "if it doesn't already accept temperature, add it" clause is already satisfied — **no `llm.ts` change**. We pass `temperature: 0.3` ONLY on language-sensitive calls: expand-prompt main call (`chatCompletionWithFallback`), intent/chat call (already shipped), the 3 `video-script-pipeline` `create` calls, and the 4 `image-deepthink-pipeline` `create` calls. Unrelated call sites unchanged.

**Runtime note:** the two pipeline files call `openai.chat.completions.create` DIRECTLY against `OPENAI_TEXT_MODEL` (not the provider-fallback chain). If that model ever rejects `temperature != 1`, this would be a runtime 400 (tsc/build won't catch it). intent.ts already ships `temperature: 0.3` through the same providers without issue, so the configured providers accept it — consistent and safe today.

## Frontend (`page.tsx`, `useWorkflow.ts`) — minimal coupling removal (DONE)
- `outputLang` default `"English"` → `"中文"`.
- `switchEcomType` no longer sets `outputLang` (ecomType drives aesthetics only).
- Project-restore no longer derives `outputLang` from `ecomType` (only an explicit composer `payload.language` restores it; no market fallback else-branch).
- Clear-pill fallback (`onChange(null)`) no longer market-derives — defaults `"中文"`.
- Fallback / direct-generate template language threaded via a reactive `inputLang: TemplateLang` state (default `'zh'`), passed to `useWorkflow(ecomType, inputLang)`. `inputLang` is synced with `detectTemplateLang(promptRef.textContent)` in the composer `onInput` **and** `onFocus` handlers — programmatic prompt sets (example-click / project-restore) call `.focus()`, which fires `onFocus`, so those paths are covered too. React fires `onInput` per keystroke, so by submit time `orchestration.hiddenPromptTemplate` (memoized on `promptLang`) is in the right language.
- Manual 语言 picker kept (vestigial for the image prompt now that the server ignores it; still feeds overlays / video CTA) — removing the UI is frontend-dev territory; out of scope here.

## Known behavior consequences (for review / QA / Winston — NOT fixed here, by scope)
1. **Overlay/subtitle language can now diverge from spoken dialogue.** `outputLang` still feeds `/api/add-overlay` → VEED subtitle transcription language (`add-overlay/route.ts` maps `outputLang → subtitleLang`). After G, `outputLang` defaults `中文` and no longer tracks input, while D makes spoken 台词 follow the detected input language. So an **English-input** user who never opens the 语言 picker gets English dialogue but a `中文`-defaulted subtitle language. Fixing this means routing the detected/spoken language into add-overlay — but that touches a route not in the D–G list and would contradict G's explicit "default 中文", so it's deliberately left for a follow-up. Flag for QA on English-input video + overlay.
2. **Video 语言 picker JP/KR no longer drives spoken 台词.** `detectLang` is binary (中文/English) and the server ignores `outputLanguage` for dialogue, so selecting 日文/韩文 can no longer produce JP/KR spoken lines. This is mandated by the task's explicit "use `detectLang`" instruction (not a regression bug) — surfaced here so Winston knows JP/KR dialogue is currently out of reach.
3. **Cosmetic:** `expand-prompt/route.ts` veo3 CTA instruction still says `<...in the output language...>`. Stale wording now that language = input; the CTA is LLM-generated so it already follows the prompt's language. Left as-is (cosmetic).

## Out of scope (known remaining gap)
`src/lib/agent/tools.ts` (autonomous Agent Mode) still builds `textLang` from `ctx.outputLanguage` (market) and hardcodes "Write this prompt in Simplified Chinese"; its `buildCOTSystemPrompt` / `buildVideoCOTSystemPrompt` calls omit `promptLang` (so they default to Chinese and compile fine against the new optional params). Same bug class, NOT in the D–G task list — editing this shipped file would expand the diff beyond scope. Flagged for a follow-up PR.

## How the 6 causes are addressed
1. Market→English coupling: removed in page.tsx; server ignores client `outputLanguage` for language.
2. Chat obeys market language: `routeIntent` now detects from the user's latest message + explicit "用与用户输入相同的语言回答(默认简体中文)" rule.
3. Weak image-prompt pin + no temperature: strengthened top-line + closing directive in `buildCOTSystemPrompt`; temperature 0.3 pinned.
4. Video dialogue hardcoded English: `dialogueLang` param + unconditional台词-language directive in both veo3 & seeddance branches; pipeline fed detected lang.
5. English error fallback: fallback template recomputed in detected input language at generate time.
6. No "match the user's language" rule: added to chat, image (closing reminder), and video directives.
