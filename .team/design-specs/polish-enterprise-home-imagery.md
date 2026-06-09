# Polish — Enterprise Home Imagery

**Status:** ready for frontend-dev
**Brand lock:** untouched (no color/font/layout change)
**Mode:** additive — surgical SVG → `<img>` swap inside existing mockup wrappers
**Generated:** 2026-06-09

---

## Audit findings — TL;DR

The enterprise homepage has **essentially no real image slots**. Every "image" you see on screen is inline SVG or pure CSS (gradient + box-shadow + position tricks). I scanned every file in `src/components/enterprise/` plus `src/app/EnterpriseHome.tsx`. Findings below.

| File | Image-like slots found | State | Action |
|---|---|---|---|
| `EnterpriseHome.tsx` | 0 | n/a | none |
| `Nav.tsx` | 0 (logo is inline SVG) | fine | none |
| `Hero.tsx` | 1 SVG garment in `StudioMockup` (lines 597-612) | placeholder hand-drawn dress | **swap** to `v1-hero-product.jpg` |
| `Hero.tsx` (other 8 tabs) | 0 real image slots | fully synthetic UI dashboards | none — these are intentional product-UI mockups |
| `ProductShowcase.tsx` (`StudioMockup`) | 2 SVG placeholders in dual-frame (lines 390-393, 431-434) | abstract circles + rects | **swap** both frames with `v1-showcase-studio-raw.jpg` + `v1-showcase-studio-final.jpg` |
| `ProductShowcase.tsx` (`VideoMockup`) | 1 video preview pane (lines 500-578) — currently solid gradient only | no actual preview image | **add** `v1-showcase-video-preview.jpg` as background of the preview pane |
| `ProductShowcase.tsx` (`DetailMockup`) | 1 SVG silhouette (lines 723-728) | abstract dress shape | leave for now — already on-brand |
| `SolutionsGrid.tsx` | 0 — uses iconKey from `shared/icons.tsx` | fine | none |
| `CapabilitiesGrid.tsx` | 0 — same icon pattern | fine | none |
| `TrustSection.tsx` | Platform logos are inline SVG paths from `data.ts`; testimonials have **no avatar slot in the component** | fine | **flagged** below — Winston, see "Out of scope" |
| `FinalCTA.tsx` | 0 — pure CSS dot grid + radial glow | fine | none |
| `Footer.tsx` | 0 — logo is inline SVG | fine | none |
| `shared/WeChatModal.tsx` | 1 real `<img>` slot at `/enterprise/wechat-qr.png` (line 135) | **missing file** — graceful fallback renders striped placeholder | **flagged** for Winston — needs his actual QR code, not generated |

**Total image slots needing imagery: 4 swaps + 1 add = 5**
**New asset files created: 5 (all fal.ai generated, all `v1-*` prefixed)**

---

## New assets

All saved to `public/enterprise/`. Path used in JSX is `/enterprise/<filename>` (Next.js public serving).

| File | Purpose | Aspect | Size |
|---|---|---|---|
| `v1-hero-product.jpg` | Hero centered product card | 3:4 portrait (1024×1536) | 99 KB |
| `v1-showcase-studio-raw.jpg` | Showcase Studio — "before / raw upload" frame | 1:1 (1024×1024) | 192 KB |
| `v1-showcase-studio-final.jpg` | Showcase Studio — "after / AI-finished" frame | 1:1 (1024×1024) | 77 KB |
| `v1-showcase-studio-scene.jpg` | Showcase Studio — 场景图 tab variant (optional bonus) | 1:1 (1024×1024) | 123 KB |
| `v1-showcase-video-preview.jpg` | Showcase Video — preview pane background | 16:10 (1536×1024) | 142 KB |

All five generated via `openai/gpt-image-2` (dogfood — same model the SZYQ AI product uses). Generation script saved at `scripts/gen-enterprise-home.mjs` and can be re-run to iterate. No fallbacks to stock photography needed.

---

## Implementation — exact swaps

### Swap 1 — Hero centered product (`src/components/enterprise/Hero.tsx`)

**Inside `StudioMockup()`, lines 583-624.** The wrapping `<div>` (lines 584-595) already has the right aspect ratio, blush background, and box-shadow — keep that. Replace ONLY the inner `<svg>` block (lines 597-612) and the purple detection-frame overlay (lines 614-623 — keep this overlay, it's the "subject detected" rectangle that makes the dogfood point).

**Find:**
```tsx
<svg viewBox="0 0 120 160" style={{ width: "62%", margin: "16% auto 0", display: "block" }} aria-hidden>
  <defs>
    <linearGradient id="garment-hero" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#cf99a8" />
      <stop offset="1" stopColor="#a87687" />
    </linearGradient>
  </defs>
  <path
    d="M48 18 Q60 8 72 18 L84 30 L96 38 L92 56 L88 64 L92 156 L28 156 L32 64 L28 56 L24 38 L36 30 Z"
    fill="url(#garment-hero)"
  />
  <circle cx="60" cy="56" r="2.5" fill="rgba(80,40,55,0.7)" />
  <circle cx="60" cy="74" r="2.5" fill="rgba(80,40,55,0.7)" />
  <circle cx="60" cy="92" r="2.5" fill="rgba(80,40,55,0.7)" />
  <rect x="44" y="100" width="32" height="6" rx="1" fill="rgba(80,40,55,0.55)" />
</svg>
```

**Replace with:**
```tsx
<img
  src="/enterprise/v1-hero-product.jpg"
  alt="AI-generated premium silk camisole — hero product"
  style={{
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  }}
/>
```

**Note:** also update the wrapping `<div>` (line 584) — its background gradient should be removed/de-emphasized since the new image carries its own background. Specifically:
- Line 592 `background: "linear-gradient(180deg, rgba(245,222,233,0.96), rgba(217,196,210,0.92))"` → keep as a fallback color underneath, or change to `background: "#f5dee9"`. The `<img>` `objectFit: cover` will cover it.

The purple detection-frame overlay at lines 614-623 stays intact — it sits on top of the new `<img>` and reinforces the "AI subject detection" dogfood narrative. Confirm visually that the overlay box still frames the product correctly (the product fills most of the image; should look right).

---

### Swap 2 — ProductShowcase Studio dual frames (`src/components/enterprise/ProductShowcase.tsx`)

**Inside `StudioMockup()`, lines 260-470.** Two frames sit side-by-side; both currently use `<svg>` with abstract circles/rects as content. Replace each frame's content area with an `<img>`.

#### Left frame — lines 354-409

**Find** (the `<svg viewBox="0 0 100 100">` block at lines 390-393):
```tsx
<svg viewBox="0 0 100 100" style={{ position: "absolute", inset: 0, opacity: 0.4 }} aria-hidden>
  <circle cx="50" cy="40" r="22" fill={isMain ? "rgba(255,255,255,0.08)" : "rgba(155,107,255,0.18)"} />
  <rect x="35" y="55" width="30" height="38" fill={isMain ? "rgba(255,255,255,0.06)" : "rgba(155,107,255,0.14)"} />
</svg>
```

**Replace with:**
```tsx
<img
  src="/enterprise/v1-showcase-studio-raw.jpg"
  alt="原始素材"
  style={{
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    opacity: 0.85,
  }}
/>
```

Keep the `✦ {variant.headerLabel}` badge (line 378) and the bottom label "环境光 重塑 / 氛围 调色 / 白底 清晰" (line 406) on top — they layer over the image fine.

#### Right frame — lines 412-465

**Find** (the `<svg viewBox="0 0 100 100">` block at lines 431-434):
```tsx
<svg viewBox="0 0 100 100" style={{ position: "absolute", inset: 0, opacity: 0.5 }} aria-hidden>
  <circle cx="50" cy="38" r="20" fill="rgba(155,107,255,0.18)" />
  <rect x="36" y="55" width="28" height="38" fill="rgba(155,107,255,0.14)" />
</svg>
```

**Replace with:**
```tsx
<img
  src={
    variant.headerLabel === "场景模板"
      ? "/enterprise/v1-showcase-studio-scene.jpg"
      : "/enterprise/v1-showcase-studio-final.jpg"
  }
  alt="AI 生成主图"
  style={{
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  }}
/>
```

Keep the "卖点 高光" label (line 446) and the "98% Match" badge (line 453) — they sit on top. Story: the left frame is the user's amateur upload, the right is what SZYQ AI produces. The 场景图 tab swaps to the marble + flowers variant.

---

### Swap 3 — ProductShowcase Video preview pane (`src/components/enterprise/ProductShowcase.tsx`)

**Inside `VideoMockup()`, lines 472-626.** The preview pane (lines 500-578) is currently a solid gradient with a play button. Add the new image as background of that pane.

**Find** (lines 502-511):
```tsx
<div
  style={{
    position: "relative",
    borderRadius: 10,
    background: isVeo3
      ? "linear-gradient(135deg, #2d1454, #0a0413)"
      : isLive
      ? "linear-gradient(180deg, #1a3a52, #06121d)"
      : "linear-gradient(180deg, #14202a, #0a121a)",
    padding: 10,
  }}
>
```

**Replace with:**
```tsx
<div
  style={{
    position: "relative",
    borderRadius: 10,
    background: isVeo3
      ? "linear-gradient(135deg, #2d1454, #0a0413)"
      : isLive
      ? "linear-gradient(180deg, #1a3a52, #06121d)"
      : "linear-gradient(180deg, #14202a, #0a121a)",
    padding: 10,
    overflow: "hidden",
  }}
>
  <img
    src="/enterprise/v1-showcase-video-preview.jpg"
    alt=""
    aria-hidden
    style={{
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
      opacity: 0.55,
      pointerEvents: "none",
    }}
  />
```

(Don't forget to close it correctly — this is the SAME opening div, just adds the `<img>` as a child and an `overflow: hidden`. Children stay as-is.)

The 0.55 opacity lets the existing dark gradient still show through so the play button and waveform overlay stay readable. The play button (line 555+) and waveform (line 572+) remain on top and continue to dominate the foreground.

---

## Out of scope — flagged for Winston

These are **NOT** doable as image swaps; they need component logic changes (which means frontend-dev would build a new component, not me). I'm leaving them untouched, but listing here so you know the gap exists:

1. **Solutions cards (`SolutionsGrid.tsx`)** — Currently icon + text only. There is no image slot. If you want product photos here, frontend-dev would need to add an image slot to each `SolutionCard` shape in `data.ts` + render it in the tile. Out of scope for this polish.
2. **Capabilities stat cards** — Same. Icon-only by design.
3. **Testimonial avatars (`TrustSection.tsx`)** — The `Testimonial` type has no `avatarUrl` field; the card has no avatar UI. Adding avatars is a new feature, not an image swap.
4. **WeChat QR code** — `WeChatModal.tsx` line 135 expects `/enterprise/wechat-qr.png`. Missing file. Has graceful fallback (striped placeholder reading "请上传二维码至..."). **Winston: this needs your actual WeChat business QR; I cannot generate it. Drop the PNG into `public/enterprise/wechat-qr.png` directly when ready.**

---

## What frontend-dev needs to know to wire safely

1. **All `<img>` swaps replace existing `<svg>` blocks inside positioned wrappers.** Use `objectFit: "cover"` so images fill the existing container — don't change container dimensions, aspect ratios, or positioning.
2. **Preserve all overlay elements** (badges, labels, play buttons, detection frames). They sit on top via z-index/stacking — the swap only changes what's underneath.
3. **The Hero `StudioMockup` purple detection frame** is the dogfood moment — make sure it still visually frames the product cleanly after the swap. The product fills ~80% of the image, so the existing frame at `inset: "8% 16%"` should land correctly.
4. **No need to import `next/image`** for these — the existing codebase uses plain `<img>` (see `WeChatModal.tsx` line 134 for the established pattern). Image files are pre-optimized JPEGs from gpt-image-2.
5. **The variant logic in ProductShowcase Studio right frame** — the `场景模板` tab gets the scene variant; the other two (主图/白底) share the final variant. If you want all three tabs to have unique imagery, the brief here only covers two; ping me to generate two more variants (`v1-showcase-studio-main.jpg`, `v1-showcase-studio-white.jpg`) — small additional cost.

---

## fal.ai cost

5 calls × `openai/gpt-image-2` @ medium quality = ~$0.10 total. Well under the $0.20 cap.

---

**End of brief.** Ready for `@frontend-dev`. Ping me if any swap doesn't line up.
