# @api-dev — code review: fix/llm-match-input-language → CHANGES REQUESTED

Full review: `.team/reviews/llm-language-match-input.md`

## 1 blocking item (🔴)
**Unvalidated `temperature: 0.3` on the two DIRECT `OPENAI_TEXT_MODEL` pipelines** —
`video-script-pipeline.ts` (3 create calls) + `image-deepthink-pipeline.ts` (4 create calls).
These hit `getOpenAI()` → `OPENAI_TEXT_MODEL` (default gpt-5.4) DIRECTLY, with NO failover.
Reasoning-family models reject `temperature != 1` with a 400 → would hard-break video-script
gen + deepThink image gen, uncaught by tsc/build.

The contract's justification is wrong: intent.ts's `temperature: 0.3` is NEW in this diff (not
shipped), and the only pre-existing temperature usage is on gpt-4o vision (different model+baseURL)
— so there is zero in-repo evidence gpt-5.4 accepts non-default temperature.

**Fix (either):**
(a) Run ONE real video-script + ONE deepThink generation against the PRODUCTION-configured
    `OPENAI_TEXT_MODEL` and confirm no 400 (must be the prod model — a QA model that accepts
    temperature would mask the break); OR
(b) Drop `temperature` from the two direct-pipeline files (keep it on the `chatCompletionWithFallback`
    calls in expand + intent — those fail over on 4xx, so a rejection degrades gracefully).

## Follow-ups (NOT blocking — separate PRs)
- 🟡 (a) `add-overlay` subtitle language still keys off `outputLang` → diverges from spoken 台词 for English-input users.
- 🟡 `src/lib/agent/tools.ts` still has the old market→language bug (out of scope here).
- 🟢 veo3 CTA wording cosmetic; `inputLang` not re-synced on AI-rewrite fill (minimal impact).

The language threading itself is correct and type-clean — reply/image body/in-image text/detail-page/
video 台词/fallback template all follow detected input language; market decoupling clean, no aesthetic regression.
Ping me when the temperature item is cleared and I'll re-review + flip to PASS.
