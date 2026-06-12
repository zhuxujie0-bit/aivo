# Design Spec: AI Tool Card Interaction Animations

**Target file:** `src/app/agent/aiTool/page.tsx`
**Spec type:** Additive polish — no existing visual removed
**Author:** graphic-designer
**Date:** 2026-06-10

---

## Baseline state (read from source)

- Five cards rendered from `TOOLS[]` in a 4-column grid (2-column on mobile)
- Each card: `height: 130`, `borderRadius: 12`, `overflow: hidden`, `position: relative`
- `backgroundImage` is a `linear-gradient(to top right, rgba(13,13,26,0.82) 0%, transparent 58%)` composited with `url(image)` — single CSS property, not a separate element
- Existing hover handled entirely inline via `onMouseEnter`/`onMouseLeave`: `translateY(-2px)` + `borderColor: rgba(107,78,255,0.4)` — uniform across all cards

---

## Implementation overview

Three additive layers go on top of the existing structure:

1. A `<style>` tag injected into the JSX for `@keyframes` declarations and per-card CSS classes
2. A `cardClass` field added to each `TOOLS` entry for per-card targeting
3. Two new child `<div>` elements inside each card: a scan bar and an overlay fade layer

---

## Step 1 — Extend the TOOLS array

Add a `cardClass` string to each entry:

```js
const TOOLS = [
  { label: "AI抠图",   cardClass: "tool-card-cutout",  ... },
  { label: "无损放大", cardClass: "tool-card-upscale",  ... },
  { label: "AI超清",   cardClass: "tool-card-enhance",  ... },
  { label: "场景替换", cardClass: "tool-card-scene",    ... },
  { label: "商品换色", cardClass: "tool-card-recolor",  ... },
];
```

---

## Step 2 — Inject a `<style>` tag

Place this `<style>` tag once inside the component return, before the grid. This is the pattern for injecting keyframes when the project has no CSS modules.

```jsx
<style>{`
  /* ─── Scan bar sweep ─── */
  @keyframes scanSweep {
    0%   { top: -4px; opacity: 1; }
    85%  { top: 100%;  opacity: 1; }
    100% { top: 100%;  opacity: 0; }
  }

  .scan-bar {
    position: absolute;
    left: 0;
    width: 100%;
    height: 3px;
    background: rgba(107, 78, 255, 0.6);
    box-shadow: 0 0 8px 3px rgba(107, 78, 255, 0.5), 0 0 2px 1px rgba(255, 255, 255, 0.4);
    pointer-events: none;
    opacity: 0;
    top: -4px;
    border-radius: 2px;
    z-index: 3;
  }

  /* Card wraps — base transition (transform + border-color) */
  .tool-card-cutout,
  .tool-card-upscale,
  .tool-card-enhance,
  .tool-card-scene,
  .tool-card-recolor {
    transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
  }

  /* ─── Trigger scan bar on card hover ─── */
  .tool-card-cutout:hover .scan-bar,
  .tool-card-upscale:hover .scan-bar,
  .tool-card-enhance:hover .scan-bar,
  .tool-card-scene:hover .scan-bar,
  .tool-card-recolor:hover .scan-bar {
    animation: scanSweep 1.2s linear infinite;
  }

  /* ─── Overlay fade layer (lightens on hover) ─── */
  .card-overlay {
    position: absolute;
    inset: 0;
    background: rgba(13, 13, 26, 0.82);
    pointer-events: none;
    transition: background 0.25s ease;
    z-index: 1;
  }
  .tool-card-cutout:hover .card-overlay,
  .tool-card-upscale:hover .card-overlay,
  .tool-card-enhance:hover .card-overlay,
  .tool-card-scene:hover .card-overlay,
  .tool-card-recolor:hover .card-overlay {
    background: rgba(13, 13, 26, 0.55);
  }

  /* ─── Per-card border + glow on hover ─── */

  /* AI抠图 — sharp clean white flash */
  .tool-card-cutout:hover {
    transform: translateY(-2px);
    border-color: rgba(255, 255, 255, 0.5) !important;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
  }

  /* 无损放大 — zoom + blue glow */
  .tool-card-upscale:hover {
    transform: scale(1.03) translateY(-2px);
    border-color: rgba(59, 130, 246, 0.5) !important;
    box-shadow: 0 4px 20px rgba(59, 130, 246, 0.2);
  }

  /* AI超清 — cyan clarity glow */
  .tool-card-enhance:hover {
    transform: translateY(-2px);
    border-color: rgba(95, 223, 223, 0.5) !important;
    box-shadow: 0 4px 20px rgba(95, 223, 223, 0.18);
  }

  /* 场景替换 — warm golden glow */
  .tool-card-scene:hover {
    transform: translateY(-2px);
    border-color: rgba(251, 191, 36, 0.4) !important;
    box-shadow: 0 4px 20px rgba(251, 191, 36, 0.15);
  }

  /* 商品换色 — rainbow shimmer border via animated pseudo-element ring */
  @keyframes rainbowRing {
    0%   { border-color: rgba(107, 78, 255, 0.7); }
    16%  { border-color: rgba(59, 130, 246, 0.7);  }
    33%  { border-color: rgba(95, 223, 223, 0.7);  }
    50%  { border-color: rgba(52, 211, 153, 0.7);  }
    66%  { border-color: rgba(251, 191, 36, 0.7);  }
    83%  { border-color: rgba(239, 68, 68, 0.7);   }
    100% { border-color: rgba(107, 78, 255, 0.7);  }
  }

  .tool-card-recolor:hover {
    transform: translateY(-2px);
    animation: rainbowRing 2s linear infinite;
    box-shadow: 0 4px 20px rgba(107, 78, 255, 0.2);
  }

  /* Accessibility: disable animations for users who prefer reduced motion */
  @media (prefers-reduced-motion: reduce) {
    .scan-bar,
    .tool-card-cutout:hover .scan-bar,
    .tool-card-upscale:hover .scan-bar,
    .tool-card-enhance:hover .scan-bar,
    .tool-card-scene:hover .scan-bar,
    .tool-card-recolor:hover .scan-bar {
      animation: none;
      opacity: 0;
    }
    .tool-card-recolor:hover {
      animation: none;
    }
    .tool-card-cutout,
    .tool-card-upscale,
    .tool-card-enhance,
    .tool-card-scene,
    .tool-card-recolor {
      transition: none;
    }
  }
`}</style>
```

---

## Step 3 — Update card JSX

### 3a. Replace inline `borderColor` setter in `onMouseEnter`/`onMouseLeave`

The existing handlers set `borderColor` uniformly. Since CSS classes now own per-card border colors (and use `!important` to win), the inline setter must be removed — otherwise `borderColor: rgba(107,78,255,0.4)` inline will override all five CSS `:hover` rules.

Remove `borderColor` from both handlers. Keep only the `transform` reset in `onMouseLeave` (for the non-upscale cards where CSS class also sets it, both agree — no conflict). The safest approach is to remove both `transform` and `borderColor` from the inline handlers entirely and let CSS classes own everything.

Updated handlers become:

```jsx
onMouseEnter={(e) => { /* CSS handles it */ }}
onMouseLeave={(e) => { /* CSS handles it */ }}
```

Or remove the handlers altogether, since CSS `:hover` fully owns the state.

### 3b. Add `className={tool.cardClass}` to the card `<div>`

The card `<div>` currently has no className. Add it:

```jsx
<div
  className={tool.cardClass}
  style={{
    height: 130,
    borderRadius: 12,
    backgroundImage: tool.image
      ? `url('${tool.image}')`                    /* SEE NOTE below */
      : undefined,
    background: tool.image ? undefined : tool.grad,
    backgroundSize: "cover",
    backgroundPosition: "center",
    border: "1px solid rgba(255,255,255,0.06)",
    position: "relative",
    cursor: "pointer",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-end",
    padding: 14,
  }}
>
```

**NOTE on backgroundImage change:** The current `backgroundImage` composites the gradient and the photo in a single CSS property (`linear-gradient(...), url(...)`). Because CSS cannot transition a gradient value, the dark overlay is being moved to a separate `<div class="card-overlay">` child (Step 3c). Once that happens, the `backgroundImage` should be just `url(...)` — no gradient in the string. The `transition` prop is also removed from inline styles since CSS classes own transitions now.

### 3c. Add two child `<div>`s immediately after the opening card `<div>` tag

```jsx
{/* Overlay fade — transitions on hover via .card-overlay CSS class */}
<div className="card-overlay" />

{/* Scan bar — animated via .scan-bar CSS class on parent hover */}
<div className="scan-bar" />
```

These must be the first two children inside the card `<div>`, before the badge, decorative circle, and text. Both have `pointer-events: none` and `z-index` set in CSS so they do not intercept clicks on the `<Link>`.

The card text content (`label`, `sub`) sits above both at natural stacking order. If needed, wrap the text block in a `<div style={{ position: "relative", zIndex: 2 }}>` to ensure it renders above the overlay layer.

---

## Step 4 — Full wiring summary (checklist for frontend-dev)

- [ ] Add `cardClass` field to each entry in `TOOLS[]`
- [ ] Add `<style>{...}</style>` block inside the return, before the grid div
- [ ] Change card `backgroundImage` from `linear-gradient(...), url(...)` to just `url(...)` (gradient moves to `.card-overlay` div)
- [ ] Add `className={tool.cardClass}` to card `<div>`
- [ ] Remove `transition` from card inline styles (CSS class owns it)
- [ ] Remove `onMouseEnter`/`onMouseLeave` handlers entirely (CSS `:hover` owns all effects)
- [ ] Add `<div className="card-overlay" />` as first child inside card `<div>`
- [ ] Add `<div className="scan-bar" />` as second child inside card `<div>`
- [ ] Optionally wrap text block in `<div style={{ position: "relative", zIndex: 2 }}>` if text appears below overlay in z-stack

---

## Visual intent summary

| Card | Border on hover | Glow color | Extra transform |
|---|---|---|---|
| AI抠图 | white `rgba(255,255,255,0.5)` | white faint | translateY(-2px) |
| 无损放大 | blue `rgba(59,130,246,0.5)` | blue | scale(1.03) translateY(-2px) |
| AI超清 | cyan `rgba(95,223,223,0.5)` | cyan | translateY(-2px) |
| 场景替换 | gold `rgba(251,191,36,0.4)` | gold | translateY(-2px) |
| 商品换色 | rainbow cycling | purple base | translateY(-2px) |

Scan bar: 3px high, purple glow `rgba(107,78,255,0.6)` + white highlight, sweeps top-to-bottom in 1.2s, loops while hovered. Disabled under `prefers-reduced-motion`.

Overlay: `rgba(13,13,26,0.82)` at rest → `rgba(13,13,26,0.55)` on hover, 0.25s ease transition. Reveals background photo detail.

All hex values are from the locked ENGINTEL palette. No new colors or fonts introduced.
