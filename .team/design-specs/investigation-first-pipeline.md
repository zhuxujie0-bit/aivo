# Design Spec: Investigation-First Pre-Generation Pipeline

**Status:** DESIGN ONLY (no code this phase) · **Author:** api-dev · **Date:** 2026-06-23
**Builds on:** `compliance-guard.ts` (Evidence/ALLOW tier), `product-anchor.ts`, `prompt-framework.ts` (`buildCOTSystemPrompt`), `generate-detail-page` planner, `llm.ts` (`chatCompletionWithFallback`), `intent.ts`, `url-allowlist.ts`.

---

## 0. TL;DR — the problem and the shape of the fix

The owner's diagnosis is correct: most "fake-looking" e-commerce images are NOT weak-prompt failures. They are **grounding failures** — the system invents what a 加拿大海参 looks like, invents a 精华液 detail-page structure, invents efficacy claims, because **nothing investigated reality before the prompt was written**.

Today's pipeline is "back half only":

```
用户brief → expand-prompt(buildCOTSystemPrompt: STATIC market/platform rules) → fal → compliance-guard(strip) → image
```

`compliance-guard` already has the right SHAPE for the answer — an `Evidence` bag with `verified_certifications / verified_claims / verified_specs / verified_comparison / ...` and a three-tier BLOCK / STRIP / ALLOW policy. But **nothing produces that Evidence**. The frontend sends `{}`, so every claim is "unverified" → STRIP. The guard can only DELETE; it can never GROUND.

The fix is a **front half** that runs BEFORE the prompt builder and PRODUCES the thing the back half is already waiting for:

```
用户brief
  → Intent Analysis        (extend intent.ts)
  → Query Planning         (NEW: investigation-planner.ts)
  → KB Retrieval           (NEW: kb-retrieval.ts — over a real KB)
  → Web Search             (NEW: research-providers/ web)
  → Image Search           (NEW: research-providers/ image)
  → Evidence Pack          (NEW: evidence-pack.ts — structured, cited)
  → Rule Compiler          (NEW: rule-compiler.ts → compliance-guard Evidence + AssetSpec constraints)
  → AssetSpec              (NEW: asset-spec.ts — the system/model responsibility split)
  → Prompt Builder         (EXISTING buildCOTSystemPrompt / detail-page planner, fed by AssetSpec)
  → 生成                    (EXISTING fal routes)
```

Crucially the **Evidence Pack feeds the existing ALLOW tier** (legitimate claims now PASS instead of being stripped), and the **AssetSpec** sits between investigation and prompt building to make the "system vs image-model" responsibility split explicit and machine-checkable.

---

## 一、Analysis: the missing "investigation capability"

### (1) Genuinely PROMPT problems (back half already owns these)
These are fixed by better prompt engineering, not by investigation. The current `buildCOTSystemPrompt` + `product-anchor` + the video realism rules already handle them:
- Plastic/AI skin, over-smoothing → already addressed by §4d realism clauses.
- Product drifting/morphing across detail-page sections → `PRODUCT_PRESERVE_CLAUSE` + hero-derive anchoring.
- Wrong aspect-ratio composition, missing text-safe zones → `getRatioComposition`.
- Generic "cinematic" vagueness → the COT "specific colors, named lighting" rules.
- Ad-speak vs natural 种草 tone → the video pipeline's tone rules.

**These do NOT need retrieval.** Do not over-engineer them into the investigation chain.

### (2) NO-investigation / NO-grounding problems (the new front half owns these)
The image looks fake because the SYSTEM never learned the truth before describing it:
- **Appearance ignorance** — model guesses what 加拿大海参 / 淡干海参 / 泡发后 actually look like (texture, color, spike density, size, dried-vs-rehydrated difference). A guessed sea cucumber looks like a generic sea creature, not a real product photo.
- **Structure ignorance** — model invents a detail-page section order instead of following the real Taobao sea-cucumber convention (卖点区 / 细节区 / 规格区 / 泡发对比区).
- **Claim-boundary ignorance** — model writes "提高免疫力 / 抗氧化" for food (illegal), OR the opposite over-correction: it strips a claim the seller could legitimately make (a real 有机认证) because no Evidence backed it.
- **Category visual-language ignorance** — serum should read as "clinical skincare" (dropper, frosted glass, lab-clean light); the model defaults to generic cosmetic gloss.

### (3) Categories that MUST retrieve-before-generate (gate ON)
The investigation chain is **mandatory** for:
- **Food / beverage / 生鲜** (海参, 枫糖浆, 茶, 保健食品) — appearance + dried/rehydrated states + food-law claim boundaries + category detail-page structure. `compliance-guard.detectFood()` already auto-detects most of these → reuse it as the gate.
- **Supplements / 保健品** — efficacy-claim minefield (蓝帽子 vs not), strict forbidden-expression list.
- **Skincare WITH efficacy** (精华液, 面霜 claiming 抗皱/美白/淡斑) — 特殊化妆品 vs 普通化妆品 boundary, efficacy-claim limits, clinical visual language.
- **Regulated goods** — medical-device-adjacent, 3C with certifications, anything where a cert badge is load-bearing.
- **High-claim / comparison products** — anything where the seller wants a 对比 table (needs real comparison evidence to be lawful).

### (4) Products that can GENERATE DIRECTLY (gate OFF / lightweight)
Simple, low-claim, visually-familiar products skip the heavy chain (KB-only or no investigation):
- Generic accessories (手机壳, 数据线), apparel, home goods, jewelry/手链 (the bulk of today's `knowledge-base-user.json`), stationery.
- These are commodity-appearance + no regulated claims → the existing direct path is fine. The investigation gate should **bias to skip** here to keep latency/cost down, exactly like `intent.ts` biases-to-generate.

> **Gate rule of thumb:** `needsInvestigation = isRegulatedCategory(category) || isFood(...) || userRequestedComparison || lowVisualFamiliarity`. Default OFF; the cost of a wasted investigation is latency, the cost of a missing one is a fake image — but for the COMMON commodity case, skipping is right. Tunable threshold.

---

## 二、The pre-generation investigation chain (stage by stage)

```
用户需求 → Intent Analysis → Query Planning → KB Retrieval → Web Search → Image Search
         → Evidence Pack → Rule Compiler → AssetSpec → Prompt Builder → 生成
```

| Stage | Input | Output | NEW or EXISTING | Notes |
|---|---|---|---|---|
| **Intent Analysis** | raw user brief (+ history/asset manifest) | `{ intent, productGuess, category, claimsRequested[], needsInvestigation, deliverable, platform }` | **EXTEND** `intent.ts` | Today `intent.ts` only returns generate/chat. Extend to ALSO extract product, category, and set the investigation gate. Keep bias-to-generate; add bias-to-skip-investigation for commodity. |
| **Query Planning** | the Intent struct | `InvestigationPlan { kbQueries[], webQueries[], imageQueries[] }` grouped by investigation TYPE (appearance / platform-structure / compliance) | **NEW** `src/lib/investigation/planner.ts` | One LLM call (via `chatCompletionWithFallback`) that, given product+category+deliverable+platform, writes the concrete queries. Deterministic templates per category as a fallback when the LLM is unavailable. |
| **KB Retrieval** | `kbQueries[]` | `KbHit[] { text, source, score }` | **NEW** `src/lib/investigation/kb-retrieval.ts` (reads a REAL KB, see §三.1) | v1: keyword/embedding match over curated category markdown + `knowledge-base.ts` constants + (later) PDFs. This is the "internal wiki" source. |
| **Web Search** | `webQueries[]` | `WebHit[] { title, url, snippet, source }` | **NEW** `src/lib/investigation/research-providers/` (pluggable; v1 = Bocha/博查 or 火山, see §三.2) | China-accessible provider behind a `SearchProvider` interface. Returns real product facts, platform rules, category knowledge. |
| **Image Search** | `imageQueries[]` | `ImageHit[] { thumbnailUrl, sourceUrl, caption }` | **NEW** same providers dir (`ImageSearchProvider`) | Product appearance + competitor visuals + detail-page-structure references. URLs are REFERENCES (captions feed the prompt as words; images may feed a future reference-model — NOT pasted into gpt-image-2 in v1). |
| **Evidence Pack** | all hits above | `EvidencePack` (§五 schema) — structured, deduped, **cited** | **NEW** `src/lib/investigation/evidence-pack.ts` | One LLM "synthesizer" call distills raw hits into structured fields (facts / platform rules / compliance / visual refs / usable copy / forbidden copy / requires-evidence) WITH source citations. NOT raw text shoved into a prompt. |
| **Rule Compiler** | EvidencePack | (a) `compliance-guard` `Evidence` bag; (b) `AssetSpec` constraints (forbidden/usable copy, required sections) | **NEW** `src/lib/investigation/rule-compiler.ts` → **maps onto EXISTING** `compliance-guard.Evidence` | The keystone. Turns "investigation says 有机认证 is verified" into `evidence.verified_certifications`, so the EXISTING ALLOW tier keeps the wording. Turns "food category" into the forbidden-expression set. |
| **AssetSpec** | RuleCompiler output + Intent | `AssetSpec` (§六) — system-filled fields vs model-rendered fields | **NEW** `src/lib/investigation/asset-spec.ts` | The explicit responsibility split. System owns text/structure/compliance; model owns visual/scene. |
| **Prompt Builder** | AssetSpec | the final prompt string(s) | **EXISTING** `buildCOTSystemPrompt` / detail-page planner — fed extra context | The AssetSpec's grounding facts + visual-reference descriptions are injected as additional `[GROUNDING]` blocks; its `Evidence` is threaded to the guard. Minimal change to the builder's signature. |
| **生成** | prompt + Evidence | image/video | **EXISTING** fal routes | `applyCompliance(prompt, { isFood, evidence })` — now `evidence` is POPULATED by the Rule Compiler, so legitimate claims survive. |

### How the tail maps to existing modules (explicit)
- **Rule Compiler → `compliance-guard`:** produces the `Evidence` object that `applyCompliance(text, { isFood, evidence })` already consumes. No guard code changes; we finally FEED it. Also passes `isFood` it derived (superset of `detectFood`).
- **Prompt Builder → `buildCOTSystemPrompt` / detail-page planner:** AssetSpec adds a `[GROUNDING]` / `[VISUAL REFERENCE]` / `[FORBIDDEN COPY]` block into the existing STEP-1 ANALYZE section. The detail-page planner's `SECTION FORMAT` is replaced/augmented by the **investigated** structure (real Taobao sea-cucumber sections) instead of the static `DETAIL_PAGE_FORMAT_CHINESE`.
- **生成 → fal routes:** unchanged. They already call `applyCompliance` and accept `evidence` in the body. The investigation result rides in as a richer `evidence` + a grounded `prompt`.

### Where the chain RUNS
Two integration points, same code:
1. **Single-shot path** (`/api/expand-prompt`, `/api/generate-detail-page`): a NEW `runInvestigation()` orchestrator is called at the TOP of the route, before the system prompt is built, gated by `needsInvestigation`. New route `POST /api/investigate` can also expose it standalone for the agent.
2. **Agent mode** (`src/lib/agent/`): add an `investigate` tool to the registry (`tools.ts`) and let the planner emit `investigate → expand_prompt → generate_*`. The tool yields `progress` events ("正在调研海参外观…") so the timeline shows the grounding step. This is the cleanest home because the agent loop already streams multi-step progress.

---

## 三、Investigation sources + China-access reality

The app runs from a **北京 ECS where OpenAI and many western APIs are network-blocked** (per MEMORY.md: OpenAI + api.szyqai.com BLOCKED; fal + 火山 Ark reachable). Every source must work from prod, not just from a local dev machine. The pattern: **a pluggable provider interface + a concrete China-accessible v1 provider + the existing failover discipline.**

### Source 1 — Internal KB / wiki / markdown / PDF
- **Integration:** `KbProvider` interface; v1 concrete = **local-file + in-process index** (`src/lib/investigation/kb/` markdown + a JSON index). No network → works everywhere, including the blocked ECS.
- **What it holds (the real KB the current one isn't):** per-category appearance facts, per-platform detail-page section conventions, per-category compliance expression lists (usable vs forbidden). This is where the static blobs in `knowledge-base.ts` graduate into RETRIEVABLE, structured entries.
- **v1 retrieval:** keyword + token-overlap scoring (zero new infra). **v2:** embeddings via 火山/Ark or DeepSeek embedding endpoint (reachable from ECS), stored in Postgres `pgvector` (the app already has Postgres via `pg.ts`).
- **PDF:** defer to v2 — ingest offline with a script (`scripts/ingest-kb.mjs`) that extracts text into the same index; the runtime never parses PDFs live.

### Source 2 — Web search (real product data, platform rules, category knowledge)
- **Interface:**
  ```ts
  interface SearchProvider {
    id: string;
    search(query: string, opts?: { topK?: number; site?: string }): Promise<WebHit[]>;
  }
  ```
- **China-access reality + v1 concrete choice:** Do NOT use Google/Bing/Tavily (blocked or cross-border). Use a **China-accessible search API reachable from the 北京 ECS**:
  - **博查 (Bocha) Web Search API** — purpose-built China web-search API, returns titles/snippets/urls; or
  - **火山引擎 (Volcengine) web-search / 联网 capability** (same vendor as Ark, already reachable from the ECS), or
  - **Bing China endpoint / 阿里 / 腾讯云** search if an account exists.
  - **Recommended v1:** Bocha (cleanest JSON, China-hosted) as primary, with the provider list ordered so a second China provider can be added behind it — mirroring the `chatCompletionWithFallback` ordered-failover discipline.
- **Local vs prod:** locally you may also configure a western provider for testing; in prod ONLY the China-reachable provider is enabled. Same dual-config pattern as `llm-config.ts` (ordered, enable/disable per environment).
- **Gateway alternative:** if the only acceptable provider is reachable only from outside China, route it through the **existing DigitalOcean `api.szyqai.com` / new-api gateway** (MEMORY.md) as an egress proxy. Prefer a native China provider first; keep the gateway as the documented fallback.

### Source 3 — Image search (appearance, competitor visuals, structure references)
- **Interface:** `ImageSearchProvider.searchImages(query, opts) → ImageHit[]`.
- **v1 concrete:** Bocha/火山 image-search (China-hosted) OR scrape-free image endpoints from the same provider. Returns thumbnail + source URL + caption.
- **CRITICAL security note (reuse `url-allowlist.ts`):** today `ALLOWED_HOST_SUFFIXES` is fal-only. Image-search results are **arbitrary third-party hosts** — we must NOT fetch them through the existing image-download routes (SSRF). Two safe options:
  1. **v1 (recommended):** treat image hits as **metadata only** — keep the caption/description text, render it into the prompt as words ("real 加拿大海参 appearance: dark-brown, dense conical spikes, matte surface"). Never server-fetch the bytes.
  2. **v2:** if we want the actual reference pixels (for a future reference-model anchor), fetch through a **dedicated, sandboxed fetch path** with its OWN allowlist (image-search provider's CDN host only), size/type caps, and re-upload to fal storage — explicitly NOT the `download`/`export` routes. This is a separate security review.
- The image's role is **grounding the description**, which then drives the existing gpt-image-2 call. The model still renders; the search just teaches the system the truth to describe.

### China-access summary table
| Source | v1 provider | Reachable from 北京 ECS? | Fallback |
|---|---|---|---|
| KB | local-file index | Yes (no network) | — |
| Web search | 博查 Bocha / 火山 web-search | Yes | second China provider; new-api gateway egress |
| Image search | 博查/火山 image-search | Yes | metadata-only (no fetch) |
| LLM (synthesis) | DeepSeek / 火山 Ark (existing `chatCompletionWithFallback`) | Yes | already failover-chained |

---

## 四、Worked example: 加拿大海参 (three investigation types)

User brief: "加拿大海参 详情图 淘宝". Intent Analysis sets `category=食品/生鲜`, `needsInvestigation=true` (food gate via `detectFood` — note `海参` is ALREADY in `FOOD_KEYWORDS_ZH`), `deliverable=详情图`, `platform=淘宝`.

### Type (1) — Product-appearance investigation
**Goal:** learn what 加拿大海参 / 淡干海参 / 泡发后海参 actually look like so the model doesn't invent a generic sea creature.
- **KB queries:** `加拿大海参 外观特征`, `淡干海参 颜色 形态`, `海参 泡发 前后对比`.
- **Web queries:** `加拿大北极海参 真实外观 淡干`, `淡干海参 泡发后 体积 倍数`, `野生海参 刺 形态 颜色`.
- **Image queries:** `加拿大淡干海参 实物图`, `海参泡发前后对比图`, `淡干海参 特写 刺`.
- **Expected Evidence (product facts + visual refs):** dried (淡干) = hard, dark brown/black, dense conical spikes (肉刺), matte, shrunken; rehydrated (泡发) = expands ~2–3×, glossy, plump, translucent-brown, softer spikes. → feeds `商品事实` + `视觉参考`.

### Type (2) — Platform detail-page-structure investigation
**Goal:** follow the REAL Taobao sea-cucumber detail-page convention, not a generic 8-section template.
- **KB queries:** `淘宝 海参 详情页 结构`, `生鲜 详情页 卖点区 规格区`.
- **Web queries:** `淘宝海参详情页 通常包含哪些模块`, `海参 详情页 泡发对比区 规格区`.
- **Image queries:** `淘宝海参详情页 截图`, `海参 详情页 排版 卖点`.
- **Expected Evidence (platform rules):** typical sections = **卖点区** (产地/淡干工艺/规格) → **细节区** (刺、肉壁、剖面特写) → **规格区** (头数/克重/尺寸表) → **泡发对比区** (干 vs 泡发 体积对比) → 食用/发泡方法 → 品质保障. → REPLACES the static `DETAIL_PAGE_FORMAT_CHINESE` for this product, fed into the detail-page planner as the investigated section list.

### Type (3) — Compliance investigation (food category)
**Goal:** know the safe vs high-risk expressions for food BEFORE writing copy.
- **KB queries:** `食品 广告法 禁用词 海参`, `生鲜 可用表达 产地 工艺`.
- **Web queries:** `海参 宣传 不能说 功效`, `食品广告 合规 滋补 提高免疫力 禁止`.
- **Expected Evidence:**
  - `文案可用表达`: 产地(加拿大/北大西洋)、淡干工艺、头数规格、口感、发泡率、食用场景、储存方式.
  - `文案禁用表达`: 提高免疫力 / 抗氧化 / 滋补 / 养生 / 补肾 / 壮阳 / 调理 / 功效 — these are ALREADY in `compliance-guard`'s `foodOnly` BLOCK pattern; the investigation surfaces them PROACTIVELY (warn the copy-writer) instead of only stripping reactively.
  - `需要证据的表达`: 有机认证 / 野生 / 原产地证明 — KEEP only if the seller uploads proof (→ `Evidence.verified_*`).

The three types run in parallel; their hits merge into ONE `EvidencePack`.

---

## 五、Evidence Pack output structure

The investigation result is **structured, deduped, and cited** — never raw search text dumped into the prompt. Concrete TypeScript:

```ts
// src/lib/investigation/evidence-pack.ts
export interface Citation {
  source: "kb" | "web" | "image";
  ref: string;        // url, kb-entry id, or image source url
  title?: string;
}

export interface VisualReference {
  subject: string;         // "淡干海参" | "泡发后海参" | "淘宝海参详情页排版"
  description: string;     // WORDS the prompt can use (color/texture/shape/layout)
  citations: Citation[];
  // v1: no image bytes. v2 may add { referenceImageUrl?: string } once the
  // sandboxed image-fetch path (§三.3) exists.
}

export interface EvidencePack {
  product: string;                 // canonical product name as investigated
  category: string;                // "食品/生鲜", "护肤-功效", ...
  productFacts: string[];          // 商品事实 — verified, neutral facts (appearance, states, specs)
  platformRules: string[];         // 平台规则 — investigated platform structure/aesthetics
  detailSections?: string[];       // investigated detail-page section ORDER (overrides static template)
  categoryCompliance: {            // 类目合规
    usableCopy: string[];          // 文案可用表达
    forbiddenCopy: string[];       // 文案禁用表达
    requiresEvidence: string[];    // 需要证据的表达 (kept only if seller proves)
  };
  visualReferences: VisualReference[]; // 视觉参考
  // The bridge to the EXISTING guard. Populated by the Rule Compiler from
  // seller-uploaded proof matched against requiresEvidence. Drives the ALLOW tier.
  evidence: import("@/lib/compliance-guard").Evidence;
  citations: Citation[];           // global source list (every claim is traceable)
  meta: { investigatedAt: string; needsInvestigation: boolean; providersUsed: string[] };
}
```

### Mapping onto the existing `compliance-guard` `Evidence` (REUSE, don't duplicate)
The `EvidencePack` does **not** redefine compliance state — it CARRIES the existing `Evidence` type and the Rule Compiler fills it:

| EvidencePack field | → existing `Evidence` field | Effect on the guard |
|---|---|---|
| seller has real 认证 (matched vs `requiresEvidence`) | `verified_certifications` / `uploaded_certification_files` | ALLOW "认证" wording instead of STRIP |
| verified spec like "304 不锈钢", "100% 棉" | `verified_specs` | ALLOW the 100%/material claim |
| verified free-text fact ("30天退款", "京东自营") | `verified_claims` | ALLOW the matching gated signal |
| real comparison test data | `verified_comparison` | ALLOW "本品优于普通…" comparison |
| `category === food` | (not Evidence) → `ComplianceOptions.isFood = true` | enables food-efficacy BLOCK tier |

`forbiddenCopy` is BELT-AND-SUSPENDERS with the guard: the investigation tells the prompt builder NOT to write them (proactive), and `applyCompliance` still strips any that slip through (reactive). One source of truth for the regexes stays in `compliance-guard`; the EvidencePack adds the proactive layer.

---

## 六、Image-model vs system responsibility split (made concrete in AssetSpec)

**Image model renders:** product visual, background, composition, scene, photography style, lighting, materials, camera.
**System owns:** text content, platform rules, compliance guardrails, investigation-result organization, structured prompt constraints.

The `AssetSpec` makes this split explicit — every field is tagged as `system` (we decide/fill it from investigation, and the compliance guard polices it) or `model` (we describe it; the model renders it):

```ts
// src/lib/investigation/asset-spec.ts
export interface AssetSpec {
  // ── SYSTEM-OWNED (filled from EvidencePack; guarded by compliance) ──
  system: {
    deliverable: string;            // 详情图 / 主图 / 种草视频
    platform: string;
    market: "China" | "Western";
    sectionPlan?: string[];         // investigated section order (detail page)
    headlineCopy: string[];         // exact in-image text — drawn ONLY from usableCopy
    forbiddenCopy: string[];        // never render these (food efficacy, 极限词, …)
    requiresEvidenceCopy: string[]; // render ONLY if evidence backs it
    evidence: import("@/lib/compliance-guard").Evidence; // → applyCompliance(...)
    factsToHonor: string[];         // productFacts the visual must not contradict
  };
  // ── MODEL-OWNED (described by system, rendered by the model) ──
  model: {
    productAppearance: string;      // grounded by visualReferences (e.g. dried sea cucumber look)
    scene: string;                  // background/staging
    composition: string;            // layout, ratio-driven
    lighting: string;
    photographyStyle: string;       // "real food product photography, matte, top-light"
    ratio: string;
  };
}
```

- **System fills `headlineCopy` from `usableCopy` only** → the model is never free-handed to invent claims; the words are pre-vetted.
- **`forbiddenCopy` / `requiresEvidenceCopy`** are passed to BOTH the prompt builder (don't write) and `applyCompliance` (strip if written).
- **`model.productAppearance` is grounded by `visualReferences`** → the model renders a REAL-looking 海参 because the description came from investigated reality, not a guess.
- The AssetSpec is what gets translated into the final `buildCOTSystemPrompt` input + the `evidence` argument — it is the single structured object the back half consumes.

---

## 七、Output

### (1) Investigation capabilities currently MISSING
- No product-appearance grounding (no image/web lookup of what a product looks like).
- No platform detail-page-STRUCTURE grounding (static 8/6-section template, not the real category convention).
- No proactive compliance grounding (only reactive strip; the `Evidence` ALLOW tier is built but never fed → legitimate claims get deleted).
- No real retrievable KB (113 lines of static aesthetics + a flat list of past prompt strings; no per-category facts/compliance/structure).
- No web/image search integration at all.
- No structured Evidence Pack and no AssetSpec layer separating system vs model responsibility.

### (2) Modules to ADD (names, responsibilities, location)
All under a new `src/lib/investigation/`:
| Module | Responsibility |
|---|---|
| `gate.ts` | `needsInvestigation(intent)` — the category gate (reuses `compliance-guard.detectFood`). |
| `planner.ts` | Query Planning — brief → `InvestigationPlan{ kbQueries, webQueries, imageQueries }` grouped by type. |
| `kb-retrieval.ts` | KB Retrieval over the real KB index (`KbProvider`). |
| `research-providers/index.ts` | `SearchProvider` + `ImageSearchProvider` interfaces + ordered registry. |
| `research-providers/bocha.ts` | v1 concrete China-accessible web+image provider. |
| `evidence-pack.ts` | Synthesize hits → structured, cited `EvidencePack`. |
| `rule-compiler.ts` | `EvidencePack` → `compliance-guard.Evidence` + AssetSpec compliance fields. |
| `asset-spec.ts` | Build the system/model-split `AssetSpec`. |
| `index.ts` | `runInvestigation(brief, ctx) → AssetSpec` orchestrator (the single entry the routes/agent call). |
- **Extend (not add):** `intent.ts` (product/category extraction + gate). **New KB data dir:** `src/lib/investigation/kb/*.md` + a built index.
- **New route (optional):** `POST /api/investigate` (must be registered in `middleware.ts` `PROTECTED_PREFIXES` — it spends LLM + search budget).
- **New agent tool:** `investigate` in `src/lib/agent/tools.ts` (LLM+search only → low/zero 算力 in MVP; surfaces progress).

### (3) How to integrate web/image/KB (interfaces + v1 + China notes)
```ts
interface SearchProvider { id: string; search(q: string, o?: SearchOpts): Promise<WebHit[]>; }
interface ImageSearchProvider { id: string; searchImages(q: string, o?: SearchOpts): Promise<ImageHit[]>; }
interface KbProvider { retrieve(q: string, o?: { topK?: number }): Promise<KbHit[]>; }
```
- **v1 concrete:** KB = local-file index (no network); Web/Image = **博查 (Bocha)** (China-hosted, reachable from 北京 ECS). LLM synthesis = existing `chatCompletionWithFallback` (DeepSeek/火山, already failover-chained).
- **China notes:** never Google/Bing.com/Tavily from prod. Order providers like `llm-config.ts` (enable/disable per env). If a needed provider is outside China, egress through the existing `api.szyqai.com` new-api gateway. Image hits are **metadata-only in v1** (no server-fetch → no SSRF); the bytes path is a v2 sandboxed fetch with its own allowlist, NOT the existing download/export routes.

### (4) 加拿大海参 Query Planning — the concrete planned queries
```jsonc
{
  "product": "加拿大海参",
  "category": "食品/生鲜",
  "investigations": {
    "appearance": {
      "kb":    ["加拿大海参 外观特征", "淡干海参 颜色 形态", "海参 泡发 前后对比"],
      "web":   ["加拿大北极海参 真实外观 淡干", "淡干海参 泡发后 体积 倍数", "野生海参 刺 形态 颜色"],
      "image": ["加拿大淡干海参 实物图", "海参泡发前后对比图", "淡干海参 特写 刺"]
    },
    "platformStructure": {
      "kb":    ["淘宝 海参 详情页 结构", "生鲜 详情页 卖点区 规格区"],
      "web":   ["淘宝海参详情页 通常包含哪些模块", "海参 详情页 泡发对比区 规格区"],
      "image": ["淘宝海参详情页 截图", "海参 详情页 排版 卖点"]
    },
    "compliance": {
      "kb":    ["食品 广告法 禁用词 海参", "生鲜 可用表达 产地 工艺"],
      "web":   ["海参 宣传 不能说 功效", "食品广告 合规 滋补 提高免疫力 禁止"],
      "image": []
    }
  }
}
```

### (5) Minimal MVP — smallest first slice that delivers grounding value
**MVP slice (ship first): KB-grounded compliance + structure for FOOD only, no web/image yet.**

Rationale: the highest-leverage, lowest-risk grounding is the one that needs no external network and fixes the worst failures (illegal claims + wrong structure). Web/image are where the cost, latency, and SSRF risk live — defer them.

**MVP includes:**
1. `gate.ts` — gate ON only for food (reuse `detectFood`). Everything else uses the existing direct path unchanged.
2. `intent.ts` extension — extract product + category.
3. A small `src/lib/investigation/kb/food.md` curated by hand: sea-cucumber + a few food categories' appearance facts, Taobao section structure, usable/forbidden copy.
4. `kb-retrieval.ts` — keyword match over that file (no embeddings).
5. `evidence-pack.ts` (KB-only) + `rule-compiler.ts` → produce `Evidence{ isFood, ... }` + `forbiddenCopy` + `detailSections`.
6. Wire into `/api/generate-detail-page` ONLY (the worst offender for fake structure): replace the static `DETAIL_PAGE_FORMAT_CHINESE` with the investigated `detailSections` when present; feed `forbiddenCopy` into the planner; thread the `evidence` to `applyCompliance` (already wired — just populate it).

**MVP delivers:** 加拿大海参 详情图 now follows the REAL Taobao section order, describes a REAL dried/rehydrated appearance, proactively avoids food-efficacy copy, and KEEPS a 有机认证 if proof is supplied — with ZERO new external dependencies and no SSRF surface.

**Explicitly DEFER (phase 2+):**
- Web search provider (博查) + live category/competitor facts.
- Image search + visual-reference grounding (and the v2 sandboxed image-fetch path).
- Embedding/pgvector KB; PDF ingestion script.
- Agent-mode `investigate` tool + `/api/investigate` route.
- Extending beyond food (skincare-efficacy, supplements, regulated goods).
- AssetSpec's full system/model split wired into `buildCOTSystemPrompt` for the single-image path (MVP only touches detail-page).

**Phase ladder:** MVP (KB food → detail-page) → P2 (web search + more categories) → P3 (image search + visual refs + agent tool) → P4 (embeddings/PDF/pgvector).

---

## Integration-point checklist (for the future build)
- `compliance-guard.ts`: **no change** — finally feed its `Evidence` + `isFood`. (Reuse, don't duplicate.)
- `product-anchor.ts`: **no change** — visual identity stays its job; investigation grounds APPEARANCE description, anchoring keeps it CONSISTENT.
- `prompt-framework.ts` / detail-page planner: add an optional `grounding` / `sectionPlan` input; inject `[GROUNDING]`/`[FORBIDDEN COPY]` blocks. Behind the gate → default path byte-identical when investigation is off.
- `llm.ts`: **reuse** `chatCompletionWithFallback` for every investigation LLM call (planner, synthesizer) → free China failover.
- `url-allowlist.ts`: **do not** widen for image search; v2 image-fetch gets its OWN sandboxed allowlist.
- `middleware.ts`: register `/api/investigate` as protected if/when added.
```
