# Design Brief — AI 数字人「Cinematic Studio」Upgrade

**Target page:** `src/app/agent/spokesperson/page.tsx` (6-step wizard: 来源 → 改写 → 配音 → 数字人 → 生成 → 出片)
**Owner to implement:** `@frontend-dev`
**Author:** graphic-designer · **Branch:** off latest `origin/main`
**Direction:** *Cinematic studio* — deep dark base, purple glow, glassy panels, purposeful motion, a phone-frame preview. Premium, not noisy.

This is a **polish + UX-intuitiveness** pass, not a redesign. The flow, state, API calls, and component structure stay exactly as they are on `main`. We are (1) porting a set of premium FX that existed in an earlier iteration (commit `2c11997`) onto the **current themed version**, and (2) making the workflow more obvious and honest for first-time users.

---

## 0. The non-negotiable: theme tokens, not hardcoded hex

The page already runs on the modern `--et-*` CSS-variable theme (`C = { bg: "var(--et-bg)", primary: "var(--et-accent)", … }`) so it **flips light/dark**. **This MUST be preserved.**

The premium iteration in `2c11997` looked great but **regressed to hardcoded `#6B4EFF` / `rgba(107,78,255,…)` / `#c4b5ff`** — those do not flip with the theme and are a *different hue* from the live accent. **That regression is exactly what this brief undoes.** Re-port every FX through the token system instead.

> **Why not `#6B4EFF`?** In dark mode `--et-accent` resolves to `rgb(124,139,255)` and in light mode to `#6366f1`. `#6B4EFF` is the brand purple *name*; the `--et-*` tokens are the *mechanism* that keeps it theme-correct. The cleanest themed component in the repo, `src/components/GenerationProgress.tsx`, already does this exactly — copy its conventions. In dark mode the glows render as `rgb(124,139,255)`, a deliberate theme-sibling of `#6B4EFF`. This is by design, not a brand violation.

### Token mapping table — apply to every FX ported from `2c11997`

| Premium hardcoded value | Token replacement |
|---|---|
| `rgba(107,78,255, α)` — any glow / shadow / border tint | `rgba(var(--et-accent-rgb), α)` |
| `#6B4EFF` — solid fill / border (the old `C.primary`) | `var(--et-accent)` |
| `#c4b5ff` — lavender accent text | `var(--et-accent-soft)` |
| `rgba(255,255,255, α)` — HAIRLINE inset, pill borders, hover bg | `rgba(var(--et-ink-rgb), α)` |
| loading-bar / progress gradient fill | `var(--et-accent-gradient)` |
| `var(--et-accent-glow)` (a ready-made soft glow rgba) | use directly where a single soft glow is wanted |
| `#3ddc97` (ok), `#ff5470` (danger), `#fff`-on-accent text, `rgba(0,0,0,α)` depth shadows | **keep as literals** — these already match `main` + GenerationProgress |

The current `C` map already exposes the right tokens (`primary: var(--et-accent)`, `sub: var(--et-text-muted)`, `faint: var(--et-text-subtle)`, `border: var(--et-border)`). Add the FX constants below as **token-expressed** values.

```ts
// ── premium FX (brand-locked: all glows via --et-accent-rgb so they theme-flip) ──
const GLOW = {
  soft:     "0 0 40px rgba(var(--et-accent-rgb),0.18)",
  ring:     "0 0 0 1px rgba(var(--et-accent-rgb),0.5), 0 0 28px rgba(var(--et-accent-rgb),0.35)",
  panel:    "0 24px 70px rgba(0,0,0,0.45), 0 0 60px rgba(var(--et-accent-rgb),0.08)",
  btn:      "0 8px 24px rgba(var(--et-accent-rgb),0.35)",
  btnHover: "0 12px 34px rgba(var(--et-accent-rgb),0.55)",
};
const HAIRLINE = "inset 0 1px 0 rgba(var(--et-ink-rgb),0.06)";
```

---

## 1. StudioFX stylesheet (motion layer)

Port the injected `<StudioFX />` `<style>` block from `2c11997` (the page already uses this inject pattern in `BusyOverlay`). Keep the keyframes; they touch only `transform` / `opacity` / `box-shadow` so they are tokenizable and theme-safe.

```
@keyframes spk-spin  { to { transform: rotate(360deg) } }
@keyframes spk-fade  { from { opacity:0; transform:translateY(6px) } to { opacity:1; transform:none } }
@keyframes spk-pulse { 0%,100%{ box-shadow:0 0 0 0 rgba(var(--et-accent-rgb),0.45) } 50%{ box-shadow:0 0 0 6px rgba(var(--et-accent-rgb),0) } }
@keyframes spk-skel  { 0%,100%{ background:rgba(var(--et-ink-rgb),0.04) } 50%{ background:rgba(var(--et-ink-rgb),0.09) } }
.spk-fade   { animation: spk-fade .35s ease both }
.spk-lift   { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease }
.spk-lift:hover { transform: translateY(-2px) }
.spk-focus  { transition: border-color .18s ease, box-shadow .18s ease }
.spk-focus:focus { border-color: var(--et-accent) !important; box-shadow: 0 0 40px rgba(var(--et-accent-rgb),0.18) !important }
.spk-shimmer{ animation: spk-skel 1.6s ease-in-out infinite }
```

- **`prefers-reduced-motion`:** wrap the animating classes in a `@media (prefers-reduced-motion: reduce)` that nulls `animation`/`transition` (GenerationProgress does this for its `.et-load-*` classes — follow that precedent so this page is consistent and accessible).
- Mount `<StudioFX />` once at the top of the returned tree (it already lives inside the page; keep `BusyOverlay`'s local `spk-spin` or fold it into StudioFX — don't duplicate).

**Each step's content `<div>` gets `className="spk-fade"` with a `key={`s${step}`}`** so steps cross-fade in on advance (already in the `2c11997` version — preserve).

---

## 2. Component-by-component spec

### 2.1 Page header — add a studio eyebrow + one-line orientation
Baseline (main): a bare `<h1>口播数字人 · 一键复刻</h1>`, no subtitle.

Additive:
- **Eyebrow pill** above the H1: small uppercase `AVATAR STUDIO · AI 数字人工作室`, with a 6px glowing dot.
  - bg `rgba(var(--et-accent-rgb),0.12)`, border `1px solid rgba(var(--et-accent-rgb),0.35)`, text `var(--et-accent-soft)`, dot `var(--et-accent)` + `box-shadow: var(--et-accent-glow)`.
- **One-line "what you'll make"** subtitle under the H1 (this is the **upfront orientation** the task asks for):
  - Copy (zh): `上传一段 5–15 秒口播片段，AI 帮你改写文案、配音、对口型，生成你自己产品的竖版口播视频。`
  - Copy (en): `Upload a 5–15s talking clip — AI rewrites your script, dubs it, and lip-syncs a vertical spokesperson video for your own product.`
  - `color: var(--et-text-muted)`, `fontSize: 13.5`, `maxWidth: 560`, `lineHeight: 1.6`.
- **Demo/example output:** a small **9:16 PhoneFrame thumbnail** (see §2.7) inline to the right of the header on desktop, captioned `示例成片`. Use an existing demo asset if one is available under `public/`; if none exists, a static poster frame is acceptable. (Graphic-designer can supply a `v2-*` demo clip later if Winston approves — do **not** block on it.) Keep all `t()` bilingual wrappers consistent with the rest of the page.

### 2.2 Stepper — animated checkmarks, pulsing active node, lit connector rails
Baseline (main): static circles, plain 1px connector that turns solid `C.primary` when `s.n < maxStep`.

Port from `2c11997`, tokenized:
- **Completed step** (`s.n < step`): show `✓` instead of the number.
- **Active node:** `background: var(--et-accent)`, `box-shadow: GLOW.ring`, `animation: spk-pulse 2s ease-in-out infinite`. White (`#fff`) glyph.
- **Reached-but-not-active:** `background: rgba(var(--et-accent-rgb),0.18)`, text `var(--et-accent-soft)`, border `var(--et-accent)`.
- **Connector rail:** 2px, `borderRadius: 2`, base `var(--et-border)`; an inner fill div animates `width 0% → 100%` (`transition: width .4s ease`) with `box-shadow: 0 0 10px rgba(var(--et-accent-rgb),0.6)` when `s.n < maxStep`. This gives the "rail lights up as you progress" feel.
- Transitions on `background`/`color`/`border-color` `.25s ease`.

### 2.3 Main work-area panel — glassy, lifted
Baseline (main): `background: C.panel`, `1px solid C.border`, `borderRadius: 16`, flat.

Additive:
- `background: rgba(var(--et-ink-rgb)…)`? **No** — keep `var(--et-surface)` as the base but soften to a glass panel: `background: color-mix(in srgb, var(--et-surface) 92%, transparent)` *or* simply keep `var(--et-surface)` and layer `boxShadow: ${GLOW.panel}, ${HAIRLINE}` + `backdropFilter: blur(8px)` + `borderRadius: 20`. (Prefer the simple version; avoid `color-mix` if it complicates the theme flip — `var(--et-surface)` + shadow + hairline already reads as a lifted glass card.)
- Keep `position: relative` for `BusyOverlay`.

### 2.4 Step 1 source — ScriptBox, lead with paste/upload, de-emphasize the link tab
Baseline (main): three equal tabs in a flat `TabRow` — `✎ 直接粘贴文案` / `⬆ 从视频/音频识别` / `🔗 粘贴链接 (beta)`; a plain `<textarea>` for the pasted script.

Changes:
- **Port the premium `TabRow`** (segmented "pill group" look): inline-flex container with `padding:4`, `borderRadius:12`, `background: var(--et-surface-3)`, `border: 1px solid var(--et-border)`; active tab = `rgba(var(--et-accent-rgb),0.18)` bg, `var(--et-accent)` border, `GLOW.soft`, white text, weight 700.
- **De-emphasize the link tab** (it is beta/stubbed `/api/extract-video` → 501): 
  - Order the tabs **paste → transcribe → link** (paste already leads — keep it the default `sourceTab`).
  - Render the `🔗 粘贴链接 (beta)` tab **visually subordinate**: move it last, give it `var(--et-text-subtle)` label color and no active-glow weight, OR tuck it behind a muted `更多来源 ▾ / More sources` disclosure. Keep the existing `(beta)` label and the existing "coming soon" helper copy under it.
- **Port `ScriptBox`** for the paste textarea (replaces the bare `<textarea>`): relative wrapper with
  - a **language pill** top-right (`🌐 支持任意语言 / Any language`) — bg `rgba(var(--et-accent-rgb),0.12)`, border `rgba(var(--et-accent-rgb),0.32)`, text `var(--et-accent-soft)`, `pointerEvents:none`.
  - a **live char counter** bottom-right; turns `var(--et-accent-soft)` past 90% of max, else `var(--et-text-subtle)`.
  - the textarea gets `className="spk-focus"` (purple focus ring via token glow). Add top/bottom padding so text never collides with the pill/counter.
- **Make the mandatory clip obvious from step 1** (see §3) — the clip upload moves to the top with the AvatarRow treatment and a persistent "需要" chip.

### 2.5 Step 3 voice — VoiceCards
Baseline (main): preset voices are plain rounded pills; speed is 3 preset pills (慢/正常/快); language is pills.

Changes:
- **Port `VoiceCard`** for the preset voice grid: a `spk-lift` card (`minWidth:150`, `borderRadius:12`) with a round speaker avatar (`🎙`/`🎤` by `v.gender`) + label. Selected = `border: var(--et-accent)`, `background: rgba(var(--et-accent-rgb),0.14)`, `boxShadow: GLOW.ring`, white text; avatar bg `var(--et-accent)`. Unselected = `var(--et-surface-3)` bg, `var(--et-text-muted)` text. **Keep the existing `TTS_VOICES.map` + `v.gender` data** — the live page already has `gender` on the voice objects.
- **Keep** the current **speed preset pills** and **language pills** as-is (they already use `var(--et-accent-soft)` / `rgba(107,78,255,0.18)` — while here, swap those two stray `rgba(107,78,255,…)` literals to `rgba(var(--et-accent-rgb),…)` for consistency). Do **not** revert to the premium version's raw `<input type=range>` speed slider — the preset pills on `main` are the newer, better UX.
- Audio `<audio controls>` preview unchanged.

### 2.6 Step 4 数字人 — honest "your clip IS the avatar" (DO NOT imply a chooser)
Baseline (main): a single card showing the uploaded clip thumbnail (`clipThumb`) + "你上传的口播片段 · 将用第③步的配音对口型生成" + "✓ 已选", plus a "preset library coming soon" footnote. This is **already honest** — preserve that honesty.

Port the premium *visual* treatment **but drop the dishonest part:**
- **Keep** the single confirmation card and upgrade it: `background: rgba(var(--et-accent-rgb),0.08)`, `border: 1px solid var(--et-accent)`, `borderRadius:14`, `boxShadow: GLOW.soft`; the thumbnail tile gets `boxShadow: GLOW.ring`. Keep showing `clipThumb` (the captured first frame) when present, `🎬` fallback otherwise.
- **Lead message (make it explicit):** headline `你上传的片段就是你的数字人形象 / Your uploaded clip is your avatar`, sub `将用第③步的配音对口型生成最自然的成片 / Lip-synced with your step-③ voice for the most natural result`.
- **DO NOT port the `2c11997` `AvatarRow` "即将上线" shimmer placeholder tiles into step 4.** Those fake selectable slots imply a chooser that does not exist — the exact thing this task removes. 
  - The **upload-tile + active-clip-tile** treatment from `AvatarRow` *may* be reused **in step 1** as the clip uploader (see §3), where it's truthful (one real upload action + the one real clip).
  - In step 4, replace any "coming soon grid" with **at most one non-interactive muted line**: `更多预置形象即将上线 / More preset avatars coming soon` (`var(--et-text-subtle)`, no shimmer, no tile that looks clickable).
- If the clip is somehow missing at step 4, this card must show the **missing state** (see §3) rather than a fake "✓ 已选".

### 2.7 PhoneFrame — 9:16 device frame for the result (step 6) + header demo
Baseline (main): step 6 shows a bare `<video>` capped at 320px wide.

Port `PhoneFrame` (tokenized): outer `padding:8`, `borderRadius:28`, `background: var(--et-surface-3)`, `border: 1px solid var(--et-border)`, `boxShadow: ${GLOW.soft}, ${HAIRLINE}`; inner `borderRadius:22`, `overflow:hidden`, `background:#000`, width `min(78vw,280px)` mobile / `280` desktop. Wrap the step-6 result `<video>` in it. Reuse the same frame for the header demo thumbnail (§2.1).

### 2.8 Step 5 生成 — KEEP `GenerationProgress`, do NOT port the premium manual bar
Baseline (main): step 5 renders `<GenerationProgress status startedAt previewUrl={clip?.url} />` — a polished, theme-correct, reduced-motion-aware loader with staged checklist, elapsed timer, asymptotic bar, rotating copy, and a clip thumbnail with a light-sweep.

- **Do NOT** replace it with the `2c11997` inline spinner + `spk-bar` shimmer bar — `GenerationProgress` is strictly better and already token-correct (`var(--et-accent-rgb)`, `var(--et-accent-glow)`, `var(--et-accent-gradient)`).
- Keep the existing `trimNotice` panel and the `返回重试` button. Optionally wrap the `previewUrl` clip preview region so it visually rhymes with PhoneFrame, but no functional change.

### 2.9 Buttons — PrimaryBtn / GhostBtn hover lift
Port the premium hover behavior, tokenized: PrimaryBtn `boxShadow: GLOW.btn` → on hover `translateY(-2px)` + `GLOW.btnHover`; disabled = `background: rgba(var(--et-accent-rgb),0.30)`, no shadow, `cursor:not-allowed`. GhostBtn hover = `border-color: var(--et-accent)` + `background: rgba(var(--et-accent-rgb),0.10)`. (The page's current buttons already use `rgba(124,139,255,…)` literals in a couple shadows — route those through `rgba(var(--et-accent-rgb),…)` too.)

---

## 3. UX / intuitiveness improvements (half the task — implement all five)

### 3.1 Upfront orientation + demo
Covered in §2.1: eyebrow + one-line "what you'll make" + an example 9:16 PhoneFrame thumbnail captioned `示例成片`.

### 3.2 GuidedTour spotlight for first-time users — wire it honestly
The existing `src/components/GuidedTour.tsx` provides the spotlight (mask + cut-out hole + bubble), driven by `data-tour="<key>"` anchors and the globals.css keyframe `tourSpotPulse`. It is **not** a drop-in here:

- **Its `MAIN_STEPS` are hardcoded for the inspiration page** (`composer` / `ecomtype` / `pills` / `generate` anchors). Those anchors don't exist on this page → empty spotlight. **Generalize the component** to accept an optional `steps` prop (and an optional `seenKey`); keep the current inspiration steps as the default so nothing else breaks. *(GuidedTour is `@frontend-dev`'s own component — editing it is in-territory, on the branch, behind review.)*
- **Use a separate localStorage key** `szyqai_tour_spokesperson_seen` (NOT the shared `szyqai_tour_seen`) — otherwise an inspiration-tour veteran never sees this tour and a newcomer to spokesperson triggers the wrong flow.
- **Add `data-tour` anchors** on this page for the spokesperson step set:
  - `data-tour="spk-clip"` → the step-1 clip upload tile
  - `data-tour="spk-source"` → the step-1 script-source tabs
  - `data-tour="spk-credit"` → the credit total chip near the render button (§3.4)
  - `data-tour="spk-render"` → the 生成视频 button
- **Spokesperson step copy** (plain, beginner-friendly, bilingual via `t()`):
  1. (centered, no target) `👋 3 步做一条口播数字人视频` / `Make a spokesperson video in 3 steps`
  2. `spk-clip` → `先上传一段你出镜说话的视频（5–15 秒）。这段就是你的数字人形象。` / `Upload a 5–15s clip of you talking — this becomes your avatar.`
  3. `spk-source` → `贴上你的文案，或让 AI 从视频里识别。AI 会改写成原创口播。` / `Paste a script, or let AI transcribe it from the clip — then it gets rewritten.`
  4. `spk-render` → `挑好音色就点生成。大约 1–2 分钟出片，会消耗算力（见按钮旁估算）。` / `Pick a voice and hit generate. ~1–2 min, costs credits (see the estimate by the button).`
  5. (centered) `🎉 完成后能下载或一键再做一条。` / `Download when done, or make another in one click.`
- Mount `<GuidedTour engine="spokesperson" steps={SPK_STEPS} seenKey="szyqai_tour_spokesperson_seen" isMobile={isMobile} />` on the page. Reuse the existing right-bottom "第一次用?" hint affordance it already provides.

### 3.3 Make the mandatory clip obvious + precise disabled states
The uploaded clip is **silently required** for the final render (`canRender = !!ttsAudioUrl && !!clip`), but nothing tells the user that until step 4/5. Fix:

- **Step 1:** present the clip uploader **first** and prominently using the `AvatarRow` upload-tile + active-clip-tile treatment (truthful here — one real upload, one real clip). Add a **persistent "需要" / "Required" chip** on the clip control until a clip exists:
  - missing: amber-styled chip `● 必填：口播片段 / Required: talking clip` using `var(--et-text)` on `rgba(255,84,112,0.12)` border `#ff5470` *(reuse the existing danger literal — it's already in the palette as `C.danger`)*, OR a calmer accent chip if amber reads too alarming — frontend-dev's call, but it must be visible from step 1.
  - present: `✓ 已上传 {name} · {clipDurationSec}s` in `C.ok`.
- **Disabled buttons must say exactly what's missing** (today they're silently greyed). Add a small sub-label under (or a tooltip/title on) each disabled primary CTA enumerating the unmet prereq(s):
  - Step 1 next (paste tab): if no script → `请先粘贴文案 / Paste a script first`.
  - Step 3 → 4 (`下一步：数字人`): disabled until `ttsAudioUrl` → `请先生成配音 / Generate the voice first`.
  - Step 4 render (`生成视频`, `disabled={!canRender}`): build the message from the actual gaps —
    - no clip → `请先上传口播片段 / Upload your talking clip first`
    - no tts → `请先生成配音 / Generate the voice first`
    - both missing → join with `、` / `, `.
  - Keep the message in `var(--et-text-subtle)`, 12px, directly beneath the button.

### 3.4 Cost transparency — running credit total + confirm-before-spend
- **Running credit estimate chip** near the render button (step 4) and ideally echoed in the header (`data-tour="spk-credit"`):
  - Shows the estimated render cost (`≈ 120 算力` placeholder), plus `+15` if `voiceMode === "clone"` is selected, so the user sees the total *before* committing.
  - **Do NOT hardcode a number that drifts from code.** Wire the displayed estimate to the real cost source: the `/api/generate-video` response returns `cost` (already captured as `j.cost` → `persist({ creditsDelta })`); voice clone is the `+15` already shown on the step-3 tab. **Confirm the authoritative figures with `@api-dev`** (render cost constant + clone constant). Label it an **estimate** — copy: `本次约 {n} 算力（实际以生成结果为准） / ~{n} credits (actual billed on completion)`. The premium header once said "约75算力/条"; the task says ~120 — treat ~120 as the placeholder and let api-dev confirm the live constant so the brief never asserts a stale number.
- **Confirm-before-spend** at the ~120-credit render step: clicking 生成视频 opens a small **confirm dialog** (reuse the page's existing overlay/inline-panel style; no new component library) before calling `handleRender`:
  - Title: `确认生成？ / Generate now?`
  - Body: `将消耗约 {n} 算力生成一条 9:16 口播视频。失败会自动退还。 / This will use ~{n} credits for one 9:16 video. Auto-refunded on failure.`
  - Buttons: `确认生成 / Confirm` (PrimaryBtn → runs `handleRender`) + `取消 / Cancel` (GhostBtn).
  - This is the only spend gate — TTS/clone already have their own buttons and are cheap; don't over-confirm those.

### 3.5 De-emphasize the 抖音/小红书 link tab
Covered in §2.4: paste leads, link tab moves last + visually subordinate (muted label, no glow, or behind a `更多来源 ▾` disclosure), `(beta)` label and the existing "coming soon" helper text retained. The platform `<SelectPill>` (抖音/小红书/快手/视频号) is **unrelated** — it just tags the rewrite; leave it.

---

## 4. Motion timings (summary)
- Step cross-fade: `spk-fade .35s ease both` on each step container.
- Hover lift: `transform/box-shadow .18s ease` (`spk-lift`, buttons).
- Focus ring: `.18s ease` (`spk-focus`).
- Active stepper node: `spk-pulse 2s ease-in-out infinite`; connector fill `width .4s ease`.
- Coming-soon line (if any): no motion (we removed the shimmer placeholders).
- All of the above must be disabled under `@media (prefers-reduced-motion: reduce)`.

## 5. Mockup description (text-only)
Dark, glassy single-column wizard, max-width 960, centered. Top: a glowing-dot eyebrow pill, a bold H1, a one-line description, and (desktop) a small phone-frame "示例成片" thumbnail floated right. Below: a horizontal stepper whose rails light up purple left-to-right as you advance, the active node softly pulsing, completed nodes showing checks. The work area is a lifted glass panel with a faint purple ambient glow and a 1px top hairline. Step 1 leads with a prominent clip-upload tile carrying a persistent "必填" chip, then a segmented tab group (paste selected, link tucked away/muted), then a script box with a floating "🌐 支持任意语言" pill and a live char counter. Step 3 shows voice options as lift-on-hover cards with speaker avatars. Step 4 shows a single purple-bordered, softly-glowing card: the user's own clip with the honest line "你上传的片段就是你的数字人形象" — no fake avatar grid. Near the render button sits a credit-estimate chip ("本次约 120 算力"); pressing generate raises a small confirm-to-spend dialog. Step 5 keeps the existing GenerationProgress staged loader; step 6 presents the result inside a glossy 9:16 phone frame with download / make-another / tweak-script actions. The whole thing flips cleanly to the light theme because every glow is `rgba(var(--et-accent-rgb), α)`, never a baked hex.

---

## 6. frontend-dev implementation checklist
- [ ] Branch off latest `origin/main`. Do **not** touch `main`.
- [ ] Add `GLOW` + `HAIRLINE` constants expressed **only** via `rgba(var(--et-accent-rgb), α)` / `var(--et-accent)` / `var(--et-accent-soft)` / `rgba(var(--et-ink-rgb), α)`. No `#6B4EFF`, no `rgba(107,78,255,…)`.
- [ ] Port `<StudioFX/>` keyframes (`spk-fade/pulse/skel/spin` + `.spk-lift/.spk-focus/.spk-shimmer`); add `prefers-reduced-motion` guard (mirror GenerationProgress).
- [ ] Add `className="spk-fade"` + `key={`s${step}`}` to each step container.
- [ ] Header: eyebrow pill + one-line orientation + example PhoneFrame thumbnail (use existing/`v2-*` asset or static poster; don't block).
- [ ] Port animated `Stepper` (checkmarks, pulsing active, lit rails) — tokenized.
- [ ] Glass-lift the main panel (`GLOW.panel` + `HAIRLINE` + blur, radius 20).
- [ ] Step 1: clip uploader first (AvatarRow upload+active tiles) with persistent **"必填" chip**; segmented `TabRow`; **link tab moved last + muted/disclosed**; port `ScriptBox` (language pill + char counter + focus glow).
- [ ] Step 3: port `VoiceCard` grid (keep `TTS_VOICES`+`gender`); **keep** speed/lang preset pills; convert their stray `rgba(107,78,255,…)` to `rgba(var(--et-accent-rgb),…)`.
- [ ] Step 4: keep single honest confirmation card, upgrade visuals; lead copy "你上传的片段就是你的数字人形象"; **do NOT add the fake "即将上线" avatar grid** — at most one muted non-interactive line.
- [ ] Step 5: **keep `GenerationProgress`** — do not port the old manual bar.
- [ ] Step 6: wrap result `<video>` in `PhoneFrame`.
- [ ] Buttons: hover-lift + token glows; disabled = `rgba(var(--et-accent-rgb),0.30)`.
- [ ] **Disabled-state messaging:** sub-labels that enumerate exactly what's missing (script / clip / voice), built from the real `canRewrite`/`canTTS`/`canRender` gaps.
- [ ] **Cost:** credit-estimate chip (`data-tour="spk-credit"`) wired to the real `j.cost` from `/api/generate-video` (+15 for clone); **confirm the live constants with `@api-dev`**, label it an estimate, ~120 as placeholder.
- [ ] **Confirm-before-spend** dialog gating `handleRender` at step 4 (reuse existing overlay style).
- [ ] **GuidedTour:** generalize to accept `steps` + `seenKey`; add `data-tour` anchors (`spk-clip`/`spk-source`/`spk-credit`/`spk-render`); spokesperson step set + key `szyqai_tour_spokesperson_seen`; mount on page.
- [ ] Verify the **light/dark theme flip** still works end-to-end (toggle theme, confirm every glow/border/text follows — no baked purple).
- [ ] Keep every `t()` bilingual wrapper; no English-only or Chinese-only literals in user-facing copy.
- [ ] `npx tsc --noEmit` clean, browser smoke-check all 6 steps, then hand to Code Review (`/code-review` + `/security-review`) → QA.

---
*Brand LOCKED — no new colors or fonts. Palette: `#0d0d1a` / `#111118` / `#1a1a2e`, purple `#6B4EFF` (via `--et-accent*` tokens at runtime), `accentSoft #c4b5ff` → `var(--et-accent-soft)`, Noto Sans SC. External inspiration (layout/motion only): infimind.com. All work is additive polish on the shipped flow — no logic, API, or state changes beyond the credit-confirm gate and the tour wiring.*
