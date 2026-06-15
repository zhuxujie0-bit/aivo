# Polish brief — Enterprise home imagery v3

**Owner:** graphic-designer
**Branch:** `polish/enterprise-home-imagery` (same as PR #3)
**Scope:** image swaps only — no color, font, layout, or typography changes
**Implementer:** @frontend-dev

## Context

Pass 2 (PR #3) landed solutions + detail garment + final CTA imagery. Walking the page, Winston flagged 3 sub-tabs inside `ProductShowcase` that still have blank purple-square placeholders. Investigation showed the slots actually live in `Hero.tsx`, inside the 9 rotating product mockups, not `ProductShowcase.tsx`.

## Asset mapping table

| File | Used by | Size | Reuse vs new |
|---|---|---|---|
| `/enterprise/v1-hero-product.jpg` | Slot 1 — AI 抠图; Slot 2 — 源素材 | existing | reuse |
| `/enterprise/v2-solution-shelf.jpg` | Slot 1 — 商品换色; Slot 2 — 主图 | existing | reuse |
| `/enterprise/v2-detail-garment.jpg` | Slot 2 — 详情页 | existing | reuse |
| `/enterprise/v3-tool-upscale.jpg` | Slot 1 — 超清放大 | 1024×1024 | new |
| `/enterprise/v3-tool-inpaint.jpg` | Slot 1 — 局部重绘 | 1024×1024 | new |
| `/enterprise/v3-tool-outpaint.jpg` | Slot 1 — 智能延展 | 1024×1024 | new |
| `/enterprise/v3-tool-scene.jpg` | Slot 1 — 场景替换 | 1024×1024 | new |
| `/enterprise/v3-tool-translate.jpg` | Slot 1 — 图片翻译 | 1024×1024 | new |
| `/enterprise/v3-tool-unwatermark.jpg` | Slot 1 — 去水印 | 1024×1024 | new |
| `/enterprise/v3-reuse-video.jpg` | Slot 2 — 短视频 | 1024×1024 | new |
| `/enterprise/v3-reuse-note.jpg` | Slot 2 — 种草笔记 | 1024×1024 | new |
| `/enterprise/v3-video-storyboard.jpg` | Slot 3 — VideoEditor preview | 1536×1024 | new |

---

## Slot 1 — ToolkitMockup (Hero.tsx lines ~1349–1433)

The 8-card tool grid. Each card currently has a blank purple gradient square (28×28) above its label.

### File: `src/components/enterprise/Hero.tsx`

**Find** (lines 1408–1426):

```tsx
            <div
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(circle at 50% 30%, rgba(${107 + (i % 4) * 12},${78 + (i % 4) * 8},255,0.18) 0%, transparent 65%)`,
              }}
            />
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "linear-gradient(135deg, rgba(107,78,255,0.32), rgba(155,107,255,0.12))",
                border: "1px solid rgba(107,78,255,0.36)",
                position: "relative",
                zIndex: 1,
              }}
            />
```

**Replace with**:

```tsx
            <div
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(circle at 50% 30%, rgba(${107 + (i % 4) * 12},${78 + (i % 4) * 8},255,0.18) 0%, transparent 65%)`,
              }}
            />
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                overflow: "hidden",
                border: "1px solid rgba(107,78,255,0.36)",
                position: "relative",
                zIndex: 1,
                boxShadow: "0 4px 10px rgba(0,0,0,0.4)",
              }}
            >
              <img
                src={TOOL_THUMBS[i]}
                alt=""
                aria-hidden
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            </div>
```

**Also add at top of `ToolkitMockup` function**, right after the `tools` array declaration (lines 1351–1359):

```tsx
  const TOOL_THUMBS = [
    "/enterprise/v1-hero-product.jpg",      // AI 抠图 — reuse hero camisole
    "/enterprise/v3-tool-upscale.jpg",      // 超清放大
    "/enterprise/v3-tool-inpaint.jpg",      // 局部重绘
    "/enterprise/v3-tool-outpaint.jpg",     // 智能延展
    "/enterprise/v3-tool-scene.jpg",        // 场景替换
    "/enterprise/v2-solution-shelf.jpg",    // 商品换色 — reuse color-rich camisole
    "/enterprise/v3-tool-translate.jpg",    // 图片翻译
    "/enterprise/v3-tool-unwatermark.jpg",  // 去水印
  ];
```

Order matches the `tools` array exactly. Slight box bump 28→36 lets the thumbnail register at the viewing size — still a tiny tile, no layout impact (card padding absorbs the 8px).

---

## Slot 2 — RepurposeMockup (Hero.tsx lines ~926–1027)

The center "源素材" hub and 4 output cards. Center is currently a solid `tokens.purpleGradient`; each output card has a blank `linear-gradient` thumbnail above its label.

### File: `src/components/enterprise/Hero.tsx`

#### Patch 2a — center 源素材

**Find** (lines 952–975):

```tsx
      {/* Center source */}
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 88,
          height: 88,
          borderRadius: 14,
          background: tokens.purpleGradient,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 12px 36px ${tokens.purpleGlow}`,
          zIndex: 2,
        }}
      >
        <div style={{ fontSize: 11, color: "#fff", fontWeight: 700, textAlign: "center", lineHeight: 1.3 }}>
          源素材
          <br />
          <span style={{ fontSize: 9, opacity: 0.8 }}>1 张产品图</span>
        </div>
      </div>
```

**Replace with**:

```tsx
      {/* Center source */}
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 88,
          height: 88,
          borderRadius: 14,
          background: tokens.purpleGradient,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 12px 36px ${tokens.purpleGlow}`,
          zIndex: 2,
          overflow: "hidden",
        }}
      >
        <img
          src="/enterprise/v1-hero-product.jpg"
          alt=""
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.55,
          }}
        />
        <div style={{ fontSize: 11, color: "#fff", fontWeight: 700, textAlign: "center", lineHeight: 1.3, position: "relative", zIndex: 1, textShadow: "0 1px 4px rgba(0,0,0,0.55)" }}>
          源素材
          <br />
          <span style={{ fontSize: 9, opacity: 0.9 }}>1 张产品图</span>
        </div>
      </div>
```

#### Patch 2b — 4 output cards

**Find** (lines 1012–1023):

```tsx
          <div
            style={{
              width: 22,
              height: 22,
              borderRadius: 6,
              background: "linear-gradient(135deg, rgba(155,107,255,0.4), rgba(107,78,255,0.2))",
              border: "1px solid rgba(155,107,255,0.4)",
            }}
          />
          <div style={{ fontSize: 11, fontWeight: 600, color: tokens.text }}>{out.label}</div>
          <div style={{ fontSize: 9, color: tokens.textFaint }}>排队生成</div>
```

**Replace with**:

```tsx
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              border: "1px solid rgba(155,107,255,0.4)",
              overflow: "hidden",
            }}
          >
            <img
              src={REUSE_THUMBS[out.label]}
              alt=""
              aria-hidden
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: tokens.text }}>{out.label}</div>
          <div style={{ fontSize: 9, color: tokens.textFaint }}>排队生成</div>
```

**Also add at top of `RepurposeMockup` function**, right after the `outputs` array declaration (lines 927–932):

```tsx
  const REUSE_THUMBS: Record<string, string> = {
    "主图":    "/enterprise/v2-solution-shelf.jpg",
    "详情页":  "/enterprise/v2-detail-garment.jpg",
    "短视频":  "/enterprise/v3-reuse-video.jpg",
    "种草笔记": "/enterprise/v3-reuse-note.jpg",
  };
```

---

## Slot 3 — VideoEditorMockup preview pane (Hero.tsx lines ~706–841)

### Diagnosis

The "分镜脚本生成中" (storyboard generating) sub-tab uses `VideoEditorMockup`. The preview area at lines 725–776 is a bare `linear-gradient(180deg, #1d2735, #0e1620)` panel with ONLY a play button and a `DRAFT · 03` caption — **no `<img>` is mounted**.

Pass 1's wiring of `/enterprise/v1-showcase-video-preview.jpg` at opacity 0.55 went to a DIFFERENT mockup: `ProductShowcase.tsx` line 533 (the 视频引擎 tab inside that section). Winston's screenshot showing the play button on dark is `VideoEditorMockup` in `Hero.tsx`, which never had an image wired.

### Fix

Mount a new full-bleed image (`v3-video-storyboard.jpg`) BEHIND the play button at opacity 0.85 (high enough to read against the dark gradient panel; lower would wash out against `#1d2735→#0e1620`).

### File: `src/components/enterprise/Hero.tsx`

**Find** (lines 723–736):

```tsx
      {/* Preview area */}
      <div
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          width: "48%",
          aspectRatio: "16 / 10",
          borderRadius: 12,
          background: "linear-gradient(180deg, #1d2735, #0e1620)",
          overflow: "hidden",
          boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
        }}
      >
```

**Replace with**:

```tsx
      {/* Preview area */}
      <div
        style={{
          position: "absolute",
          top: "20%",
          left: "10%",
          width: "48%",
          aspectRatio: "16 / 10",
          borderRadius: 12,
          background: "linear-gradient(180deg, #1d2735, #0e1620)",
          overflow: "hidden",
          boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
        }}
      >
        <img
          src="/enterprise/v3-video-storyboard.jpg"
          alt=""
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.85,
          }}
        />
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(13,13,26,0.0) 0%, rgba(13,13,26,0.55) 100%)",
          }}
        />
```

The trailing scrim gradient (~rgba `#0d0d1a`) at the bottom preserves contrast for the play button and `DRAFT · 03` caption sitting above it. No closing tag needed — the existing structure already wraps the play button and caption inside this preview div.

---

## QA checklist for implementer

- After patching, run `npx tsc --noEmit` (must pass).
- Visually verify: every Toolkit card shows a tiny thumbnail, not a flat purple square.
- Visually verify: RepurposeMockup center hub shows the camisole photo softly behind the "源素材" text; each of the 4 output cards has its own thumbnail tile.
- Visually verify: VideoEditorMockup preview now shows a cinematic frame behind the play button — not just gradient.
- No layout shifts on the rotating mockup carousel.
- No new colors/fonts/gradients introduced.

## Out of scope / blocked

- None. All changes are image swaps inside existing flex/grid slots.
- If any of the 9 generated assets fail the visual bar after Winston reviews, will regenerate that single asset only.

---

## Extension: 托管方案 sub-tabs

Two more blank slots inside `ProductShowcase.tsx → DetailMockup()` need imagery — the 视频托管 and 种草配套 tabs. The 图文托管 tab is already filled (`v2-detail-garment.jpg`) and must not be touched.

### Assets added (this extension)

| File | Size | Use |
|---|---|---|
| `public/enterprise/v3-host-video-shoot.jpg` | 1024×1024 | Slot A left card — phone-framed BTS video still |
| `public/enterprise/v3-host-note-1.jpg` | 1024×1024 | Slot B left card — XHS note tile (camisole + petals) |
| `public/enterprise/v3-host-note-2.jpg` | 1024×1024 | Slot B left card — XHS note tile (skincare in hand) |
| `public/enterprise/v3-host-note-3.jpg` | 1024×1024 | Slot B left card — XHS note tile (moodboard) |
| `v3-reuse-video.jpg` (existing, reused) | — | Slot A right card icon-square (视频剪辑) |
| `v3-reuse-note.jpg` (existing, reused) | — | Slot B right card icon-square (笔记矩阵) |

Total fal.ai calls for extension: 4 successful + 1 failed retry = 5 total, ~$0.08.

---

### Slot A — 视频托管 tab

**Target:** `src/components/enterprise/ProductShowcase.tsx`, function `DetailMockup()`.

#### A.1 — Left card preview pane (currently empty gradient + REC label)

The branch that runs when `isVideo === true` currently renders only a play button on a gradient. Replace it with an `<img>` fill PLUS the existing play button overlay. The REC label MUST remain (it sits below this block, untouched).

**Find:**
```tsx
            {isVideo ? (
              <div
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%,-50%)",
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: tokens.purpleGradient,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              </div>
            ) : isSeed ? (
```

**Replace with:**
```tsx
            {isVideo ? (
              <>
                <img
                  src="/enterprise/v3-host-video-shoot.jpg"
                  alt=""
                  aria-hidden
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    opacity: 0.78,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(180deg, rgba(13,13,26,0.10) 0%, rgba(13,13,26,0.55) 100%)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%,-50%)",
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    background: tokens.purpleGradient,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: `0 6px 18px ${tokens.purpleGlow}`,
                    zIndex: 2,
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
              </>
            ) : isSeed ? (
```

Notes for implementer:
- Wrap in `<>` fragment because we now have three siblings (img, scrim, play button).
- `opacity: 0.78` on the image lets the purple/navy gradient bleed through subtly so the card still reads as "this brand."
- The new scrim gradient over the image is what guarantees the REC label below stays legible — keep the gradient stops as-is.
- The existing REC label that lives just outside this block must NOT be touched.

#### A.2 — Right card "视频剪辑" icon square (blank purple)

The 18×18 purple-gradient square next to the "视频剪辑" / "笔记矩阵" / "详情页排版" label is shared across all 3 tabs. To give it texture per-tab without restructuring, replace the static square with a conditional `<div>` that shows a small image thumbnail in the same 18×18 footprint when `isVideo` or `isSeed` is true.

**Find:**
```tsx
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ width: 18, height: 18, borderRadius: 5, background: tokens.purpleGradient }} />
            <div style={{ fontSize: 11, fontWeight: 700, color: "#fff" }}>
              {isVideo ? "视频剪辑" : isSeed ? "笔记矩阵" : "详情页排版"}
            </div>
          </div>
```

**Replace with:**
```tsx
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                background: tokens.purpleGradient,
                overflow: "hidden",
                position: "relative",
              }}
            >
              {(isVideo || isSeed) && (
                <img
                  src={isVideo ? "/enterprise/v3-reuse-video.jpg" : "/enterprise/v3-reuse-note.jpg"}
                  alt=""
                  aria-hidden
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    opacity: 0.85,
                  }}
                />
              )}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#fff" }}>
              {isVideo ? "视频剪辑" : isSeed ? "笔记矩阵" : "详情页排版"}
            </div>
          </div>
```

Notes:
- The 图文托管 tab (neither isVideo nor isSeed) keeps the original flat purple-gradient square — unchanged.
- The 18×18 outer footprint, border-radius, and gradient stay identical so layout never shifts.

---

### Slot B — 种草配套 tab

#### B.1 — Left card 2×2 grid (3 dark tiles need fills)

The top-left tile (`i === 0`) gets the intentional purple-gradient active state — DO NOT TOUCH that branch. The other 3 tiles (i=1,2,3) currently render as a flat lavender-tinted square — fill them with the 3 generated XHS thumbnails.

**Find:**
```tsx
            ) : isSeed ? (
              <div style={{ position: "absolute", inset: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      borderRadius: 4,
                      background: i === 0 ? tokens.purpleGradient : "rgba(155,107,255,0.18)",
                    }}
                  />
                ))}
              </div>
            ) : (
```

**Replace with:**
```tsx
            ) : isSeed ? (
              <div style={{ position: "absolute", inset: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      borderRadius: 4,
                      background: i === 0 ? tokens.purpleGradient : "rgba(155,107,255,0.18)",
                      overflow: "hidden",
                      position: "relative",
                    }}
                  >
                    {i > 0 && (
                      <img
                        src={`/enterprise/v3-host-note-${i}.jpg`}
                        alt=""
                        aria-hidden
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          opacity: 0.92,
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
```

Notes:
- `i === 0` keeps the purple-gradient active tile, exactly as before. Only i=1, 2, 3 get image fills mapped to `v3-host-note-1.jpg`, `v3-host-note-2.jpg`, `v3-host-note-3.jpg`.
- The "笔记" caption that sits below this grid (in the existing structure outside this block) stays untouched.

#### B.2 — Right card "笔记矩阵" icon square

Already handled by the A.2 patch above — same `<div>` is reused across both tabs; when `isSeed` is true it loads `v3-reuse-note.jpg`.

---

### Implementer checklist (extension)

- After patching, run `npx tsc --noEmit` (must pass).
- Click each sub-tab in 一站式服务 / ProductShowcase section:
  - 图文托管 → unchanged from pass 2 (camisole flatlay still shows, purple icon square stays flat).
  - 视频托管 → left card now shows the BTS video still under play button + REC; right card icon square shows tiny video thumbnail.
  - 种草配套 → left card 2×2 grid: top-left still solid purple (active state), other 3 tiles show XHS-style note thumbnails; right card icon square shows tiny note thumbnail.
- No layout shifts, no font/color changes, scrims keep REC + captions legible.
- 图文托管 tab and its `v2-detail-garment.jpg` asset stay untouched.
