# Design Spec — AI 工具箱 Tool Cards: "Techy / AI" Polish (CSS-only)

**Author:** graphic-designer agent
**Date:** 2026-06-11
**Target file:** `src/app/agent/aiTool/page.tsx` (the `<style>` block + the card JSX in `TOOLS.map`)
**Branch:** `fix/aitool-pills-one-row`
**Scope:** Additive CSS / animation only. No new photo assets. No brand-palette changes. No layout/height changes (cards stay `height: 130`).

---

## 0. Brand lock (do not violate)

Colors allowed — nothing else:
- background `#0d0d1a` · sidebar `#111118` · cards `#1a1a2e`
- primary purple `#6B4EFF` · lighter accent `#9B6BFF`
- existing per-card accents (refine, don't replace): cyan `#5FDFDF` · blue `#3B82F6` · gold `#FBBF24` · rainbow set already in `@keyframes rainbowRing`
- translucent whites/blacks for depth (`rgba(255,255,255,…)`, `rgba(0,0,0,…)`)

Font: Noto Sans SC only. No new fonts, no new hues.

---

## 1. Diagnosis — why the cards don't read "techy / AI"

The current card is **photo → flat dark tint (`rgba(13,13,26,0.45)`) → one thin moving purple line → text.** That vocabulary is "image with a loading bar," not "AI tool."

What makes a UI read as techy/AI is mostly **missing at rest**:

1. **No structured geometry.** Sci-fi/AI surfaces almost always carry a faint grid, mesh, or scanline texture. A blank photo + tint has none, so there's nothing "computational" on screen until you hover.
2. **No framing / HUD language.** No corner brackets, no reticle, no readout panel — the elements that say "a machine is looking at this."
3. **No depth / layered translucency.** The title sits as bare text directly on a photo. Premium AI tools float the label on a frosted "readout" plate, which instantly reads as instrument UI.
4. **Static until hover.** The *only* tech signal (the scan-bar) requires a hover. At rest every card is inert, so the page as a whole feels like a photo grid, not a toolbox.

Fix = add **structure (grid)**, **framing (HUD brackets)**, and **depth (glass plate)** in the locked palette, and let them be present (subtly) at rest. The existing scan-bar then reads as one part of a coherent instrument, not the only trick.

---

## 2. Shared prerequisite — per-card accent CSS variable (do this first)

Several ideas below reuse each card's accent color. Define it once as a CSS custom property per card class so brackets / bloom / grid tint can read `var(--accent)` instead of hard-coding. **Reuse over duplication.**

```css
/* Per-card accent as "R,G,B" so it composes into rgba(var(--accent), a) */
.tool-card-cutout  { --accent: 255,255,255; }  /* clean white   */
.tool-card-upscale { --accent: 59,130,246; }   /* blue  #3B82F6 */
.tool-card-enhance { --accent: 95,223,223; }   /* cyan  #5FDFDF */
.tool-card-scene   { --accent: 251,191,36; }   /* gold  #FBBF24 */
.tool-card-recolor { --accent: 155,107,255; }  /* purple #9B6BFF */
```

These values already match the per-card hover glows in the file — we're just naming them.

---

## 3. Z-index map (existing + new)

Existing layers inside each card:

| z | element |
|---|---------|
| 0 | card background photo |
| 1 | `.card-overlay` (dark tint) |
| 2 | `.enhance-blur-overlay` / `.scene-before-overlay`, badge, decorative circle |
| 3 | `.scan-bar` |
| 4 | text wrapper |

New layers slot in **without disturbing** the above:

| z | new element | DOM placement |
|---|-------------|---------------|
| 1 | `.tech-grid` (mesh) | render **immediately after** `.card-overlay` so it paints on top of the tint at the same z |
| 1 | `.tool-bloom` *(optional)* | after `.tech-grid` |
| 1 | `.tool-sheen` *(experimental)* | after `.tech-grid` |
| 3 | HUD corner brackets (`::before` / `::after` on the card) | pseudo-elements, no DOM change |
| 4 | glass plate = the **existing** text wrapper, restyled | no DOM change |

> `mix-blend-mode` (used by grid/sheen/bloom) creates its own stacking context. Harmless here because each is `position:absolute; pointer-events:none` inside the card, but noted so nobody is surprised when debugging.

---

## 4. RECOMMENDED SET (ship these first — highest impact, lowest risk)

Three additive pieces. No perpetual motion (battery-safe), each degrades gracefully, all reduced-motion handled in §6.

### R1 — Glass title plate (biggest premium uplift, zero motion)

Float the label on a frosted readout panel. The text wrapper already exists:

```jsx
<div style={{ position: "relative", zIndex: 4 }}>  // ← add className="tool-plate", drop the inline zIndex (moves to CSS)
```

Change it to `<div className="tool-plate">…</div>` and add:

```css
.tool-plate {
  position: relative;
  z-index: 4;
  margin: 0 -4px -4px;          /* bleed slightly so the panel hugs the card's lower corners */
  padding: 7px 9px 6px;
  border-radius: 9px;
  /* Solid gradient is the ALWAYS-ON fallback — keeps text legible with zero blur */
  background: linear-gradient(180deg, rgba(13,13,26,0) 0%, rgba(13,13,26,0.5) 55%, rgba(13,13,26,0.62) 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.10);   /* thin top edge-light = HUD readout feel */
}
/* Blur is progressive enhancement only */
@supports ((-webkit-backdrop-filter: blur(6px)) or (backdrop-filter: blur(6px))) {
  .tool-plate {
    -webkit-backdrop-filter: blur(6px) saturate(120%);
            backdrop-filter: blur(6px) saturate(120%);
  }
}
```

**Caveat (must read):** the card gets `transform` on hover (`translateY`/`scale`). WebKit/Safari has a long-standing bug where `backdrop-filter` on a **descendant of a transformed element** drops out — i.e. the blur can disappear mid-hover in Safari. That's why the **solid gradient above is load-bearing and always on** — text stays fully legible with or without the blur. Do not rely on the blur for contrast. The `@supports` wrapper means non-supporting browsers simply get the (already good) gradient panel.

### R2 — Tech-grid mesh overlay (adds "AI structure" at rest)

A faint purple mesh over the photo, masked to fade toward the edges so it never looks like a hard table. Present at rest, brightens slightly on hover.

```css
.tech-grid {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background-image:
    linear-gradient(rgba(155,107,255,0.10) 1px, transparent 1px),
    linear-gradient(90deg, rgba(155,107,255,0.10) 1px, transparent 1px);
  background-size: 20px 20px;
  mix-blend-mode: screen;
  -webkit-mask-image: radial-gradient(130% 95% at 72% 18%, #000 28%, transparent 100%);
          mask-image: radial-gradient(130% 95% at 72% 18%, #000 28%, transparent 100%);
  opacity: 0.45;
  transition: opacity 0.25s ease;
}
.tool-card-cutout:hover  .tech-grid,
.tool-card-upscale:hover .tech-grid,
.tool-card-enhance:hover .tech-grid,
.tool-card-scene:hover   .tech-grid,
.tool-card-recolor:hover .tech-grid { opacity: 0.75; }
```

Add `<div className="tech-grid" />` in the JSX **right after** `<div className="card-overlay" />`.

**Caveat (must read):** `mix-blend-mode: screen` lightens, so over the **bright** regions of a demo photo the grid can wash out or read as noise. The **radial mask + low opacity (≤0.45 at rest) is load-bearing** — keep it. Frontend-dev should eyeball each of the 5 photos in the browser and, if one card's photo is very bright, nudge that card's grid opacity down (e.g. a `.tool-card-scene .tech-grid { opacity: 0.38; }` override). The grid color stays `rgba(155,107,255,…)` (the `#9B6BFF` accent) for brand consistency across all cards.

### R3 — HUD corner brackets (sci-fi framing, draws in on hover)

Two diagonal corner brackets (top-left + bottom-right) that fade/scale in on hover, in the card's own accent color. Reads as a "targeting / scan frame" and composes naturally with the scan-bar. The card classes currently have **no** `::before`/`::after`, so these are free.

```css
@keyframes hudIn {
  from { opacity: 0; transform: scale(0.82); }
  to   { opacity: 1; transform: scale(1); }
}

.tool-card-cutout::before,  .tool-card-cutout::after,
.tool-card-upscale::before, .tool-card-upscale::after,
.tool-card-enhance::before, .tool-card-enhance::after,
.tool-card-scene::before,   .tool-card-scene::after,
.tool-card-recolor::before, .tool-card-recolor::after {
  content: "";
  position: absolute;
  width: 13px;
  height: 13px;
  z-index: 3;
  pointer-events: none;
  opacity: 0;
  border: 1.5px solid rgba(var(--accent), 0.85);
}
/* top-left corner */
.tool-card-cutout::before,
.tool-card-upscale::before,
.tool-card-enhance::before,
.tool-card-scene::before,
.tool-card-recolor::before {
  top: 8px; left: 8px;
  border-right: none; border-bottom: none;
  border-top-left-radius: 4px;
}
/* bottom-right corner */
.tool-card-cutout::after,
.tool-card-upscale::after,
.tool-card-enhance::after,
.tool-card-scene::after,
.tool-card-recolor::after {
  bottom: 8px; right: 8px;
  border-left: none; border-top: none;
  border-bottom-right-radius: 4px;
}
/* draw in on hover */
.tool-card-cutout:hover::before,  .tool-card-cutout:hover::after,
.tool-card-upscale:hover::before, .tool-card-upscale:hover::after,
.tool-card-enhance:hover::before, .tool-card-enhance:hover::after,
.tool-card-scene:hover::before,   .tool-card-scene:hover::after,
.tool-card-recolor:hover::before, .tool-card-recolor:hover::after {
  animation: hudIn 0.28s ease forwards;
}
```

Note: the `cutout` accent is white, so its brackets are crisp white — on-brand with that card's existing "clean white flash" hover. No DOM change needed (pseudo-elements).

**Composition:** brackets live at the corners (z3), the scan-bar sweeps the full width (z3), the text plate sits at the bottom (z4). They never overlap spatially, so no clash. On the `recolor` card the `rainbowRing` border animates the card's own `border-color` — independent of the pseudo-element brackets, no conflict.

### Recommended-set summary of what each fixes (maps to §1)

- Glass plate → adds **depth / readout language** (fixes #3).
- Tech-grid → adds **structured geometry at rest** (fixes #1 and #4).
- HUD brackets → adds **framing / "a machine is looking"** (fixes #2).

Together they turn "photo + tint + line" into a coherent instrument panel without touching the palette, fonts, layout, or height.

---

## 5. OPTIONAL / EXPERIMENTAL (only if R1–R3 land well)

### O1 — Purple bloom on hover (low risk, easy add)

A soft accent bloom rising from the bottom-left behind the title plate. Reinforces the existing per-card glow.

```css
.tool-bloom {
  position: absolute; left: 0; bottom: 0;
  width: 72%; height: 72%;
  z-index: 1; pointer-events: none;
  background: radial-gradient(circle at 18% 92%, rgba(var(--accent),0.32), transparent 62%);
  mix-blend-mode: screen;
  opacity: 0; transition: opacity 0.25s ease;
}
.tool-card-cutout:hover  .tool-bloom,
.tool-card-upscale:hover .tool-bloom,
.tool-card-enhance:hover .tool-bloom,
.tool-card-scene:hover   .tool-bloom,
.tool-card-recolor:hover .tool-bloom { opacity: 1; }
```
Add `<div className="tool-bloom" />` after `.tech-grid`. No motion → no reduced-motion concern.

### O2 — Iridescent sheen drift at rest (EXPERIMENTAL — perpetual motion)

A slow diagonal sheen that keeps the cards subtly "alive" even without hover.

```css
@keyframes sheenDrift {
  0%   { background-position: -30% 0; }
  100% { background-position: 130% 0; }
}
.tool-sheen {
  position: absolute; inset: 0;
  z-index: 1; pointer-events: none;
  background: linear-gradient(115deg, transparent 32%, rgba(155,107,255,0.12) 48%, rgba(95,223,223,0.10) 52%, transparent 70%);
  background-size: 200% 100%;
  mix-blend-mode: screen;
  animation: sheenDrift 9s linear infinite;
}
```
**Why experimental:** perpetual animation across 5 cards is a battery/attention cost, and the whole grid moving at once can feel busy. If used, consider disabling on mobile (see §7). MUST be in the reduced-motion block (§6).

### O3 — Data-particle shimmer (EXPERIMENTAL — perf)

A faint twinkling dot field (radial-gradient dot pattern + slow opacity pulse) for an extra "data" feel. Higher perf cost and easy to overdo — only if O1/O2 aren't enough. Spec on request; not detailed here to keep the brief focused.

### Future texture asset (only if a grain/noise pass is later wanted)

The tech-grid above is **pure CSS — no PNG is required**, which is the better path. If, after shipping, a softer film-grain/noise texture is desired on top, spec it as a future asset: `/public/tool-demos/tech-noise.png` — a small (e.g. 160×160) **tileable** dark noise tile, `background-repeat: repeat`, `mix-blend-mode: overlay`, opacity ≤0.06, generated later via fal.ai (FAL_KEY not available locally, so not generated now). Do not block R1–R3 on it.

---

## 6. Reduced-motion block (update the EXISTING `@media (prefers-reduced-motion: reduce)`)

Add the new animated pieces. Brackets should still appear on hover, just **statically** (no draw-in). Append inside the existing media query:

```css
@media (prefers-reduced-motion: reduce) {
  /* … existing rules stay … */

  /* HUD brackets: show on hover instantly, no scale-in animation */
  .tool-card-cutout:hover::before,  .tool-card-cutout:hover::after,
  .tool-card-upscale:hover::before, .tool-card-upscale:hover::after,
  .tool-card-enhance:hover::before, .tool-card-enhance:hover::after,
  .tool-card-scene:hover::before,   .tool-card-scene:hover::after,
  .tool-card-recolor:hover::before, .tool-card-recolor:hover::after {
    animation: none;
    opacity: 1;
    transform: none;
  }

  /* Tech-grid: keep it static, no opacity transition jump */
  .tech-grid { transition: none; }

  /* Experimental sheen (only if O2 shipped): kill the drift */
  .tool-sheen { animation: none; }
}
```

> Checklist of every NEW keyframe to neutralize under reduced-motion: `hudIn` (handled), `sheenDrift` (handled if O2 used). Glass plate, bloom, and grid have no motion so need no animation reset (grid only loses its transition). Do not forget `sheenDrift` if O2 ships.

---

## 7. Mobile note

- On mobile the grid goes to **2 columns** via `isMobile`; **card height stays 130**. All recommended pieces are size-relative and work unchanged.
- The 20px grid cell + 13px brackets read fine at the wider 2-col card width — no scaling needed.
- `backdrop-filter` cost is trivial here (≤6 cards on screen) — fine to keep on mobile.
- If experimental **O2 sheen** is used, prefer disabling it on mobile to save battery — gate the `<div className="tool-sheen" />` render behind `!isMobile` in the JSX (cleaner than a CSS media query since the element simply won't mount).

---

## 8. Implementation order for frontend-dev

1. Add the §2 per-card `--accent` variables (one small rule block).
2. R1 glass plate — add `className="tool-plate"` to the existing text wrapper (remove its inline `zIndex`, now in CSS) + the `.tool-plate` CSS with the `@supports` blur.
3. R2 tech-grid — `<div className="tech-grid" />` after `.card-overlay`, + CSS. Eyeball all 5 photos; add per-card opacity overrides only where a bright photo washes out.
4. R3 HUD brackets — pseudo-element CSS only, no JSX change.
5. Update the reduced-motion block (§6).
6. `npx tsc --noEmit`, then browser smoke (hover each of the 5 cards + a reduced-motion check via DevTools "Emulate prefers-reduced-motion") before QA handoff.
7. Optional O1 bloom / O2 sheen only after R1–R3 are signed off.

No API changes. No new assets. No palette/font/layout/height changes.
