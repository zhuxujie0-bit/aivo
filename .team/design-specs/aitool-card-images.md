# AI Tool Card Images — Design Spec

**Date:** 2026-06-10
**Target page:** `src/app/agent/aiTool/page.tsx`
**Target component:** TOOLS array → each card `<div style={{ background: tool.grad, ... }}>`

---

## Baseline State

Each tool card is currently rendered as a 130px-tall div with an inline gradient (`tool.grad`), a decorative semi-transparent circle top-right, and bottom-left text (label 14px bold white + subtitle 11px white-40% opacity). The current gradients are:

- AI抠图: `linear-gradient(135deg, #1a0a2a, #3a1a5a)`
- 无损放大: `linear-gradient(135deg, #0a2a3a, #1a5a7a)`
- AI超清: `linear-gradient(135deg, #0a1a2a, #1a3a5a)`
- 场景替换: `linear-gradient(135deg, #2a1a00, #5a3a00)`
- 商品换色: `linear-gradient(135deg, #2a0a2a, #5a1a5a)`

---

## New Image Assets

All files in `public/tool-demos/`:

| Tool | Filename |
|------|----------|
| AI抠图 (Background Removal) | `tool-cutout.jpg` |
| 无损放大 (4x Upscale) | `tool-upscale.jpg` |
| AI超清 (Blur→Sharp) | `tool-enhance.jpg` |
| 场景替换 (Scene Replace) | `tool-scene.jpg` |
| 商品换色 (Recolor) | `tool-recolor.jpg` |

Source dimensions: 1024×576 (16:9). Cards are ~350×130 — images will be cropped center via `backgroundSize: cover`.

---

## Implementation Instructions

### 1. Update the TOOLS array

Replace the `grad` field with an `image` field for each tool. Keep `grad` as fallback:

```tsx
const TOOLS = [
  {
    label: "AI抠图",
    sub: "自动识别前景，精准智能抠图",
    badge: null,
    image: "/tool-demos/tool-cutout.jpg",
    grad: "linear-gradient(135deg, #1a0a2a, #3a1a5a)",
    href: "/agent/aiTool/cutout",
  },
  {
    label: "无损放大",
    sub: "4× 无损放大，保持原图清晰度",
    badge: null,
    image: "/tool-demos/tool-upscale.jpg",
    grad: "linear-gradient(135deg, #0a2a3a, #1a5a7a)",
    href: "/agent/aiTool/upscale",
  },
  {
    label: "AI超清",
    sub: "智能提升画质，让模糊变清晰",
    badge: null,
    image: "/tool-demos/tool-enhance.jpg",
    grad: "linear-gradient(135deg, #0a1a2a, #1a3a5a)",
    href: "/agent/aiTool/upscale?mode=enhance",
  },
  {
    label: "场景替换",
    sub: "AI智能替换产品背景场景",
    badge: null,
    image: "/tool-demos/tool-scene.jpg",
    grad: "linear-gradient(135deg, #2a1a00, #5a3a00)",
    href: "/agent/aiTool/scene",
  },
  {
    label: "商品换色",
    sub: "智能改变产品颜色，保持材质光泽",
    badge: null,
    image: "/tool-demos/tool-recolor.jpg",
    grad: "linear-gradient(135deg, #2a0a2a, #5a1a5a)",
    href: "/agent/aiTool/recolor",
  },
];
```

### 2. Card background style

Replace the card's `background: tool.grad` with a layered backgroundImage that stacks:
1. Dark text-legibility gradient (bottom-left → transparent, covers the text zone)
2. The photo

```tsx
background: tool.image
  ? undefined
  : tool.grad,
backgroundImage: tool.image
  ? `linear-gradient(to top right, rgba(13,13,26,0.82) 0%, transparent 58%), url('${tool.image}')`
  : undefined,
backgroundSize: "cover",
backgroundPosition: "center",
```

Full card style example:

```tsx
<div
  style={{
    height: 130,
    borderRadius: 12,
    background: tool.image ? undefined : tool.grad,
    backgroundImage: tool.image
      ? `linear-gradient(to top right, rgba(13,13,26,0.82) 0%, transparent 58%), url('${tool.image}')`
      : undefined,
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
    transition: "transform 0.15s, border-color 0.15s",
  }}
>
```

### 3. Exact gradient overlay values (locked palette)

- Overlay color: `rgba(13,13,26,0.82)` — this is `#0d0d1a` at 82% opacity, the exact ENGINTEL background color
- Overlay direction: `to top right` — dark lower-left covers the text block; image detail shows upper-right
- Overlay stop: `0%` to `transparent 58%` — leaves top 42% of card as full photo

### 4. No other changes required

The decorative circle, hover states, badge system, and text styles are unchanged. The image + overlay combination is purely additive on top of existing card markup.

---

## Text Legibility Guarantee

The bottom-left text zone (roughly bottom 40px of the 130px card) will always sit on `rgba(13,13,26,0.82)` — equivalent to solid ENGINTEL background at high opacity. White text and white-55%-opacity subtitle will remain fully readable on all 5 generated images.

---

## Fallback Behavior

If `tool.image` is undefined (future tools not yet photographed), the card falls back to `tool.grad` — the existing gradient. No visual regression.
