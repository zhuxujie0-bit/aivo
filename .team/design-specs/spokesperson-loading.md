# Polish Brief — 口播数字人 STEP-5 Generation Loading Screen

**Target:** `src/app/agent/spokesperson/page.tsx`, the `step === 5` block (currently lines ~880–906).
**Owner of implementation:** `@frontend-dev` (this is a brief — no code here).
**Type:** Additive motion + copy upgrade. Brand locked. No new colors, no new fonts.

---

## 0. Context the dev must keep in mind

### Current baseline (what's there today)
```
<div style={{ textAlign: "center", padding: "30px 0" }}>
  <SectionTitle n={5} title="生成口播视频" center />
  <div style={{ fontSize: 40, margin: "10px 0" }}>◐</div>          // STATIC glyph — does not move
  <p>正在合成数字人口播视频…</p>
  <p>状态：{renderStatus || "提交中"}（约 1–2 分钟）</p>            // prints RAW English: IN_QUEUE / IN_PROGRESS / COMPLETED
  <p>失败会自动退还算力。请勿关闭页面。</p>
  {trimNotice && (…)}                                              // KEEP as-is
  {renderStatus === "FAILED" && <GhostBtn>返回重试</GhostBtn>}      // KEEP
</div>
```
Three problems to fix: (a) the `◐` never animates, so during the 1–2 min wait the screen looks frozen; (b) raw English status codes are shown to Chinese users; (c) there is no sense of progress.

### Hard backend constraint
`/api/video-status` returns ONLY `{ status, videoUrl }`. `status` ∈ `IN_QUEUE | IN_PROGRESS | COMPLETED | FAILED`. There is **no progress %, no ETA, no sub-stages**. Therefore **every sense of progress is client-side simulated from elapsed time** — driven by a `startedAt` timestamp captured when step 5 mounts (or when `generate-video` is submitted), not by the poll. On `COMPLETED` the page already calls `goStep(6)`, so the loader unmounts; it should never sit on a stale state.

### Tokens already in the file (use these, do not hardcode new values)
> **Theming rule:** always reference the **token** (`C.primary` / `var(--et-accent)`), never the literal hex. The `#6B4EFF` shown below is the brand-canonical purple for reference only; the live token resolves per-theme (e.g. `#7c8bff` in dark) — hardcoding the hex would break theme parity.

| Token | Value | Use for |
|---|---|---|
| `C.primary` = `var(--et-accent)` | `#6B4EFF` (brand purple) | ring, active stage, bar fill |
| `var(--et-accent-soft)` | softer purple | secondary ring / orb |
| `var(--et-accent-glow)` | `rgba(--et-accent-rgb, ~0.18–0.30)` | glows, halos |
| `var(--et-accent-rgb)` | accent as `r,g,b` | any custom `rgba(…)` |
| `C.text` | primary white text | headline |
| `C.sub` | muted white | active stage label, body |
| `C.faint` | subtle white | pending stage, reassurance |
| `C.ok` | `#3ddc97` | done ✓ (existing shipped token — allowed) |
| `C.border` | hairline border | bar track, dividers |
| `FONT` | `'Noto Sans SC'` | everything |

### Existing motion convention
`globals.css` already defines `@keyframes shimmerRGB` (background-position sweep), `pixelPulse` (opacity 0.25↔1), `brandFadeUp` (fade + 8px rise), and a `@media (prefers-reduced-motion: reduce)` block. **New keyframes for this screen go in `globals.css`** (named `etLoad*` to match the `et*` prefix convention), and **every new animation must have a reduced-motion fallback** in that media block. Reuse `shimmerRGB` for the clip shimmer rather than inventing a new one.

### Layout envelope
Everything stays centered inside the existing step-5 card: `textAlign: "center"`, `padding: "30px 0"`. Keep it **calm and premium, not busy** — one focal loader, one quiet checklist, one thin bar, one rotating line. Generous vertical rhythm (16–22px gaps). Max content width ~420–460px, centered.

---

## 1. Animated loader (replaces the static `◐`)

**Concept:** concentric pulsing orbs inside a single slowly-rotating arc ring — a "synthesizing" feel, not a generic spinner.

- **Footprint:** 72×72px, centered, `margin: 14px auto 18px`.
- **Layer A — rotating arc ring (outer):**
  - 72px circle, `border: 2px solid transparent`, with a 270° visible arc in `C.primary` (`#6B4EFF`) fading to transparent on the trailing 90° (implement as `border-top`/`border-right` colored + `border-bottom`/`border-left` `var(--et-accent-glow)`, or a `conic-gradient` mask — dev's choice).
  - **Motion:** continuous rotation, `@keyframes etLoadSpin { to { transform: rotate(360deg) } }`, **1.4s linear infinite**.
- **Layer B — breathing core orb (center):**
  - 26px solid circle, `background: var(--et-accent-soft)`, `box-shadow: 0 0 24px var(--et-accent-glow)`.
  - **Motion:** `@keyframes etLoadBreathe { 0%,100% { transform: scale(0.82); opacity: 0.7 } 50% { transform: scale(1.0); opacity: 1 } }`, **1.8s ease-in-out infinite**.
- **Layer C — expanding halo (optional, subtle):**
  - one ring that scales 1→1.8 while fading 0.35→0, `border: 1px solid var(--et-accent-glow)`, **2.4s ease-out infinite**. Keep to a single halo so it stays calm.
- **Color discipline:** only `#6B4EFF` / `var(--et-accent-soft)` / `var(--et-accent-glow)`. No second hue.

---

## 2. Staged checklist (elapsed-time timer, no backend sub-stages)

A 4-row vertical checklist below the loader, left-aligned text inside a centered ~300px column (`margin: 0 auto`, rows `display:flex; align-items:center; gap:10px`, row height ~30px, `fontSize:13`).

**Exact stage labels (Chinese, in order):**
1. `配音就绪`
2. `口型对齐`
3. `渲染合成`
4. `输出成片`

**Advance schedule** — driven by `elapsed = now - startedAt` (seconds). Tuned to a ~90s typical render, "约 1–2 分钟" stated:

| Stage | Label | becomes **active** at | becomes **done** at |
|---|---|---|---|
| 1 | 配音就绪 | 0s (starts done) | **0s — already complete** (audio was made in step ③) |
| 2 | 口型对齐 | 0s | ~18s |
| 3 | 渲染合成 | ~18s | ~62s |
| 4 | 输出成片 | ~62s | only on `COMPLETED` |

If render runs past ~90s, stage 4 simply stays **active** (do NOT mark it done early, and do NOT let the bar hit 100% — see §3). The whole checklist resolves to all-✓ only when `COMPLETED` arrives, right before `goStep(6)`.

**Per-row visual states:**
- **done:** leading 16px `C.ok` (`#3ddc97`) checkmark `✓` (or a filled circle with white tick); label color `C.sub`; full opacity.
- **active:** leading 16px marker = a tiny pulsing dot in `C.primary` using existing `@keyframes pixelPulse` (opacity 0.25↔1, ~1.2s); label color `C.text`, `fontWeight:600`. Optional 1px `var(--et-accent-glow)` text-shadow for a faint glow.
- **pending:** leading marker = hollow 12px ring `1px solid C.border`; label color `C.faint`, `fontWeight:400`.
- **Transition:** when a row flips pending→active or active→done, fade/cross the marker over ~250ms ease; no layout shift (reserve the 16px marker slot in all states).

Only ever **one** row is `active` at a time (except the brief all-done moment). Keep markers in a fixed-width column so labels align.

---

## 3. Elapsed timer + progress bar

Sits below the checklist, ~18px gap.

**Timer line (above the bar):**
- Format: `已用时 0:08 · 预计 1–2 分钟`
- `m:ss`, zero-padded seconds, recomputed every second from `startedAt`.
- Style: `fontSize:12`, `C.faint`, `letter-spacing:0.3px`, `marginBottom:8`.

**Progress bar:**
- Track: width `min(100%, 360px)`, centered; height **4px**; `borderRadius:999px`; `background: C.border` (or `rgba(255,255,255,0.06)`).
- Fill: `background: var(--et-accent-gradient)` (locked accent gradient already in globals) **or** flat `C.primary`; `borderRadius:999px`; `height:100%`.
- **Fill easing toward ~90%:** simulated, asymptotic — fill approaches but never reaches 90% from elapsed time so it can't "complete" before the backend does. Use:
  `pct = 90 * (1 - exp(-elapsed / 22))` (≈88% at 90s, ≈90% asymptote — tune τ up to slow the approach, down to speed it). Never let the formula reach 100%; only `COMPLETED` does that.
  Recompute on the same 1s tick; apply via `transition: width 0.9s ease-out` so each step glides.
- **Snap to 100% on COMPLETED:** when `status === "COMPLETED" && videoUrl`, set width to `100%` with a faster `transition: width 0.35s ease-out`, hold ~300ms (let the eye register full), then the completion transition (§7) runs and `goStep(6)` fires.
- **FAILED:** freeze the bar at its current width, do not animate further (the FAILED block in §5 takes over).

---

## 4. Rotating reassurance copy

One line that cycles, placed below the bar (~14px gap), giving life + education during the wait. Replaces nothing critical — it sits *above* the permanent reassurance line in §5.

- **Lines (cycle in order, exact Chinese):**
  1. `正在为口型逐帧对齐，请稍候…`
  2. `高清渲染中，画面越清晰耗时越久。`
  3. `数字人表情正在精修，马上就好。`
  4. `生成期间可以离开，完成后结果会保留。`
  5. `正在合成自然语气与口型，确保不出戏。`
- **Cycle interval:** rotate every **4s**.
- **Transition:** cross-fade — old line fades out (opacity 1→0, ~300ms ease) then new line fades in (`@keyframes brandFadeUp` already exists: opacity + 8px rise, ~350ms). Reserve a fixed 2-line height (`minHeight: 36px`, `lineHeight:1.6`) so rotation never reflows the layout.
- **Style:** `fontSize:12.5`, `C.sub`, centered, `maxWidth:340px`, `margin:14px auto 0`.

---

## 5. Chinese status mapping (NEVER show English)

Replace the current `状态：{renderStatus || "提交中"}…` line. The raw status codes must be mapped through a small dictionary before display:

| `renderStatus` | Display (Chinese) |
|---|---|
| `""` / `"提交中"` (initial, pre-poll) | `提交中` |
| `IN_QUEUE` | `排队中` |
| `IN_PROGRESS` | `生成中` |
| `COMPLETED` (transient, before goStep 6) | `完成` |
| `FAILED` | `生成失败` |
| any unknown code | fall back to `生成中` (never echo the raw code) |

**Near-completion override:** when `elapsed` has pushed stage 4 (`输出成片`) active AND `status` is still `IN_PROGRESS`, show `即将完成` instead of `生成中`. (Threshold: `elapsed ≥ 62s`.) This is the elapsed-driven "almost there" cue, since the backend gives no real ETA.

**Where it appears:** a compact status pill or inline label near the loader, e.g. `状态：排队中`, `fontSize:12`, `C.faint`. The `（约 1–2 分钟）` parenthetical is now redundant with the timer line (§3) — drop it here to avoid repetition; the timer line owns the ETA.

**The fix to call out:** because `goStep(6)` fires the instant `COMPLETED + videoUrl` arrives, the loader should treat `COMPLETED` as a momentary "完成 ✓" flash during the §7 transition, and must **never** render a stale `IN_PROGRESS`/`COMPLETED` raw string.

**Keep unchanged:** the permanent line `失败会自动退还算力。请勿关闭页面。` (`C.faint`, `fontSize:12`) stays, placed under the rotating copy. The `trimNotice` block stays exactly as-is. The `renderStatus === "FAILED"` → `返回重试` `<GhostBtn>` (which calls `goStep(4)`) stays exactly as-is; on FAILED, hide the loader/checklist/bar and show the `生成失败` state + the existing 返回重试 button.

---

## 6. Clip preview (user's uploaded source)

Show the user their own uploaded clip thumbnail so the wait feels personal and concrete. Source: `clip.url` (the uploaded口播片段 — the digital-human source already on state). Place it **above the loader**, top of the step-5 card.

- **Size/shape:** 9:16 portrait thumbnail (matches the `ratio: "9:16"` render), width **96px** (height ~170px), `borderRadius:12px`, `border:1px solid C.border`, `background:#000`, centered, `margin:0 auto 16px`. Render as a `<video src={clip.url} muted>` poster frame or an `<img>` — first-frame still is enough; do NOT autoplay sound.
- **Shimmer overlay:** a diagonal light sweep across the thumbnail using the existing `@keyframes shimmerRGB` convention — a `linear-gradient(105deg, transparent 30%, rgba(var(--et-accent-rgb),0.18) 50%, transparent 70%)` layer with `background-size:200%` animated via shimmer, ~2.2s ease-in-out infinite. Keep it subtle (peak alpha ≤ 0.18) — a "processing" sheen, not a flash. Clip the overlay to the 12px radius.
- **Caption:** directly under the thumbnail, `你的视频正在生成`, `fontSize:12`, `C.sub`, centered, `marginTop:8`.
- **Fallback:** if `clip.url` is missing, omit the whole preview block (don't show a broken frame); the loader still stands on its own.

---

## 7. Completion transition into step 6

When `COMPLETED + videoUrl` arrives, don't hard-snap to step 6. Brief, premium handoff (~600ms total):

1. Bar snaps to 100% (§3) and the loader's core orb (Layer B) scales up slightly.
2. The rotating arc ring (§1) cross-fades into a **single success checkmark**: a 56px circle, `background: var(--et-accent-soft)` or `var(--et-accent-glow)` halo, with a white/`C.ok` tick drawn in (`@keyframes etLoadCheck` — scale 0.6→1 with a tiny overshoot to 1.05 then 1, ~300ms ease-out). All four checklist rows flip to ✓.
3. Brief hold (~250ms), then the card content fades out (opacity→0, ~200ms) as `goStep(6)` runs. Step 6 already mounts its own content; if feasible, have step 6's container use `brandFadeUp` on mount so the result video rises in rather than popping. (Step-6 entrance is optional polish — fine to leave step 6 untouched if it risks scope creep.)

No new color in the checkmark — purple halo + `C.ok` tick only.

---

## 8. Reduced-motion fallback (`prefers-reduced-motion: reduce`)

Add fallbacks in the existing `@media (prefers-reduced-motion: reduce)` block. Each animated element degrades to a calm static/low-motion state:

| Element | Full-motion | Reduced-motion fallback |
|---|---|---|
| §1 arc ring | rotating 1.4s | **no rotation**; show a static 270° arc ring in `C.primary` (still communicates "in progress") |
| §1 core orb | breathing scale/opacity | static orb at full size/opacity, no pulse; keep the soft glow |
| §1 halo | expanding pulse | **removed entirely** |
| §2 active marker | `pixelPulse` dot | static solid `C.primary` dot (no opacity pulse) |
| §2 row state change | 250ms cross-fade | instant swap, no transition |
| §3 bar fill | 0.9s eased width steps | width still updates from elapsed, but `transition: none` (jumps each tick) — progress meaning preserved, motion removed |
| §4 rotating copy | cross-fade + rise | still rotates text every 4s, but **instant swap**, no fade/rise |
| §6 clip shimmer | `shimmerRGB` sweep | **no sweep**; show the static thumbnail with a faint static accent border glow |
| §7 completion | scale/overshoot checkmark | instant checkmark + instant `goStep(6)`, no scale/fade |

Functional meaning (loader present, stages advancing, bar filling, status text) must survive in reduced-motion — only the decorative motion is stripped.

---

## 9. Build notes for the dev

- Capture `startedAt` once when step 5 first renders (a `useRef<number>` set on entry, or reuse the submission timestamp from `handleGenerate`/`startPolling`). Drive a single 1s `setInterval` for `elapsed`, timer text, stage states, and bar pct — one ticker, not four. Clear it on unmount / on `COMPLETED` / on `FAILED`.
- Status mapping (§5) is a tiny lookup object; keep it local to the component.
- All new `@keyframes` (`etLoadSpin`, `etLoadBreathe`, optional `etLoadHalo`, `etLoadCheck`) live in `globals.css` with matching reduced-motion entries. Reuse `shimmerRGB`, `pixelPulse`, `brandFadeUp` rather than duplicating.
- Do not touch: `trimNotice` block, the FAILED `返回重试` flow, the polling logic in `startPolling`, or step 6. This is purely the visual/copy layer of the step-5 `<div>`.
- Run `npx tsc --noEmit` before committing; smoke-test by manually walking to step 5 (or temporarily forcing `step=5` with a fake `startedAt`) to watch the stages advance, then simulate `COMPLETED` to confirm the §7 handoff.

---

## Mockup (text-only)

```
            ┌──────────────────────┐
            │      [clip 9:16]      │   ← user's clip, 96px, shimmer sheen
            │   你的视频正在生成     │
            └──────────────────────┘

                   ╭─────╮
                  (   ●   )            ← rotating purple arc + breathing core orb
                   ╰─────╯

            正在合成数字人口播视频…       ← C.text, 15/600

              状态：生成中               ← mapped Chinese, C.faint

            ✓ 配音就绪                   ← C.ok tick, C.sub label
            ✓ 口型对齐
            ● 渲染合成                   ← pulsing purple dot, C.text/600  (active)
            ○ 输出成片                   ← hollow ring, C.faint            (pending)

            已用时 0:41 · 预计 1–2 分钟    ← C.faint, 12
            ▓▓▓▓▓▓▓▓▓░░░░░░░░░░          ← 4px bar, accent gradient, ~58%

         高清渲染中，画面越清晰耗时越久。   ← rotating line, cross-fade 4s

          失败会自动退还算力。请勿关闭页面。 ← permanent, C.faint
```

All copy above is final Chinese — paste directly. All colors map to existing tokens. No new hue, no new font.
