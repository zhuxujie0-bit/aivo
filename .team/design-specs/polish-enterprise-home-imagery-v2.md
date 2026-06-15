# Polish — Enterprise Home Imagery (Pass 2)

**Status:** ready for frontend-dev
**Brand lock:** untouched (no color/font/layout change)
**Mode:** additive — surgical SVG → `<img>` swaps + minor `data.ts` type extensions to host new image slots
**Generated:** 2026-06-09
**Branch:** `polish/enterprise-home-imagery`
**Previous pass:** `polish-enterprise-home-imagery.md` (PR #3 — 5 swaps shipped)

---

## TL;DR — what's in this pass

Pass 1 only touched `<img>` slots that already existed (or could be wrapped without component changes). Winston walked the page and called out that many sections still feel like placeholders. Pass 2:

- **Adds `image?: string` props to two types in `data.ts`** (`SolutionCard.image`, `Testimonial.avatar`) so card components can host a banner image / avatar
- **Replaces the SVG silhouette inside ProductShowcase `DetailMockup`** with a real product photo
- **Replaces a leftover SVG garment inside `Hero.tsx` `ContentAnalysisMockup`** (reuses an existing v1 asset — no new gen)
- **Adds 12 new image files** under `public/enterprise/` (all `v2-*` prefix; existing `v1-*` left untouched)
- Generates 11 new images via fal.ai gpt-image-2 (dogfood) + 0 stock fallbacks needed

**Asset counts:** 12 new files | **fal.ai calls:** 11 | **estimated cost:** ~$0.22

---

## Section-by-section audit findings

Pass 1's distinction between "image slot" and "intentional dashboard mockup" still holds. Pass 2 confines itself to **bare placeholder slots only** — the dashboard mockups inside `Hero.tsx` (DetailPage, VideoEditor, Translate, Toolkit, Repurpose, SocialAnalysis, DataMgmt) are **intentional product-UI dashboards** and remain untouched. They're the dogfood story.

| Section / file | Status now (post pass 1) | Pass 2 action |
|---|---|---|
| `Nav.tsx` | Logo is inline SVG — intentional brand glyph | no change |
| `Hero.tsx` › StudioMockup | shipped pass 1 (`v1-hero-product.jpg`) | no change |
| `Hero.tsx` › DetailPageMockup | progress-tracker UI panel — intentional dashboard | no change |
| `Hero.tsx` › VideoEditorMockup | preview + timeline UI — intentional dashboard | no change |
| `Hero.tsx` › TranslateMockup | language cards UI — intentional dashboard | no change |
| `Hero.tsx` › ToolkitMockup | tool grid UI — intentional dashboard | no change |
| `Hero.tsx` › RepurposeMockup | hub-and-spoke diagram — intentional dashboard | no change |
| `Hero.tsx` › **ContentAnalysisMockup** | **left card has leftover SVG garment silhouette** (lines 1070-1075) — same path Hero StudioMockup had pre-pass-1 | **swap to existing `v1-hero-product.jpg`** (zero new cost) |
| `Hero.tsx` › SocialAnalysisMockup | trend cards UI — intentional dashboard | no change |
| `Hero.tsx` › DataMgmtMockup | asset library UI — intentional dashboard | no change |
| `ProductShowcase.tsx` › StudioMockup | shipped pass 1 (`v1-showcase-studio-raw/final/scene`) | no change |
| `ProductShowcase.tsx` › VideoMockup | shipped pass 1 (`v1-showcase-video-preview.jpg`) | no change |
| `ProductShowcase.tsx` › **DetailMockup** | **left card still uses SVG garment silhouette** (lines 757-762) | **swap to `v2-detail-garment.jpg`** |
| `SolutionsGrid.tsx` | 6 cards, icon + text only — **no image slot at all** | **add image banner per card** (6 archetype images) |
| `CapabilitiesGrid.tsx` | 4 stat cards — big counter is the focal point | **no change.** Adding a photo competes with the number and dilutes the stat. Honest call: this section is fine as-is. |
| `TrustSection.tsx` › PlatformTile | platform logos are SVGs — intentional brand glyphs | no change |
| `TrustSection.tsx` › **TestimonialCard** | quote + attribution only — **no avatar slot at all** | **add circular avatar** (3 portraits) |
| `FinalCTA.tsx` | Pure CSS dot grid + radial glow — composition reads as intentional, no slot | **no change.** Adding a background photo here would be a redesign. `v2-final-cta-accent.jpg` generated as an *optional* future option; do not wire in this pass. |
| `Footer.tsx` | logo is inline SVG — intentional brand glyph | no change |
| `shared/WeChatModal.tsx` | `/enterprise/wechat-qr.png` — still missing | **still blocked on Winston** (real QR, cannot generate) |

**Total bare placeholder slots found (and addressed): 10**
- 1 in Hero ContentAnalysisMockup (free reuse)
- 1 in ProductShowcase DetailMockup (1 new image)
- 6 in SolutionsGrid (6 new images, requires type extension)
- 3 in TrustSection testimonials (3 new images, requires type extension)

**Total bare slots intentionally NOT filled: 2**
- CapabilitiesGrid stat cards (number IS the visual focal point — adding a photo would hurt the design)
- FinalCTA (pure-CSS composition is the design — adding a photo is a redesign, out of scope)

---

## New assets manifest

All saved to `public/enterprise/`. Path in JSX is `/enterprise/<filename>`.

| File | Source | Purpose | Aspect | Bytes |
|---|---|---|---|---|
| `v2-solution-shelf.jpg` | fal.ai gpt-image-2 | SolutionsGrid 01 货架电商 | 3:2 landscape | 152 KB |
| `v2-solution-video.jpg` | fal.ai gpt-image-2 | SolutionsGrid 02 短视频直播 | 3:2 landscape | 133 KB |
| `v2-solution-cross-border.jpg` | fal.ai gpt-image-2 | SolutionsGrid 03 跨境电商 | 3:2 landscape | 208 KB |
| `v2-solution-mcn.jpg` | fal.ai gpt-image-2 | SolutionsGrid 04 MCN 机构 | 3:2 landscape | 222 KB |
| `v2-solution-agency.jpg` | fal.ai gpt-image-2 | SolutionsGrid 05 代运营机构 | 3:2 landscape | 150 KB |
| `v2-solution-dropship.jpg` | fal.ai gpt-image-2 | SolutionsGrid 06 无货源商家 | 3:2 landscape | 131 KB |
| `v2-detail-garment.jpg` | fal.ai gpt-image-2 | ProductShowcase DetailMockup left card | 1:1 square | 124 KB |
| `v2-avatar-01.jpg` | fal.ai gpt-image-2 | TestimonialCard 1 (女装电商品牌) | 1:1 square | 96 KB |
| `v2-avatar-02.jpg` | fal.ai gpt-image-2 | TestimonialCard 2 (3C 数码卖家) | 1:1 square | 106 KB |
| `v2-avatar-03.jpg` | fal.ai gpt-image-2 | TestimonialCard 3 (家居电商品牌) | 1:1 square | 127 KB |
| `v2-final-cta-accent.jpg` | fal.ai gpt-image-2 | OPTIONAL — not wired this pass | 2:3 portrait | 95 KB |
| (existing) `v1-hero-product.jpg` | shipped pass 1 | REUSED — ContentAnalysisMockup left card | 3:4 portrait | — |

Generation script: `scripts/gen-enterprise-home-v2.mjs` (8 outputs) + `scripts/gen-testimonial-avatars.mjs` (3 outputs). Both can be re-run to iterate.

**Fallbacks used:** none. All fal.ai calls succeeded on first try. (An earlier Unsplash fetch returned non-Asian portraits, so testimonial avatars were re-generated via fal.ai to match the testimonial audience.)

---

## Component refactor table — exact find / replace

Each block below is a **paste-ready** swap. Stay conservative: no architectural changes, only enough to host an image.

### Refactor 1 — `data.ts`: extend `SolutionCard` + `Testimonial` types and populate

**File:** `src/components/enterprise/shared/data.ts`

#### 1a) Extend `SolutionCard` type

**Find** (lines 246-254):
```ts
export type SolutionCard = {
  number: string;
  iconKey: string;
  iconColor: string;
  iconBg: string;
  title: string;
  body: string;
  toolset: string[];
};
```

**Replace with:**
```ts
export type SolutionCard = {
  number: string;
  iconKey: string;
  iconColor: string;
  iconBg: string;
  title: string;
  body: string;
  toolset: string[];
  image?: string;
};
```

#### 1b) Populate `image` on each SOLUTIONS entry

**Find** (the entire `SOLUTIONS` array, lines 256-311):

Add `image: "/enterprise/v2-solution-<slug>.jpg"` as a new field on each of the 6 card objects. Specifically, append `image: ...` after the `toolset` array on each card. Exact mapping:

| Card index | Title (existing) | New `image` value |
|---|---|---|
| 0 | 货架电商 | `"/enterprise/v2-solution-shelf.jpg"` |
| 1 | 短视频直播 | `"/enterprise/v2-solution-video.jpg"` |
| 2 | 跨境电商 | `"/enterprise/v2-solution-cross-border.jpg"` |
| 3 | MCN 机构 | `"/enterprise/v2-solution-mcn.jpg"` |
| 4 | 代运营机构 | `"/enterprise/v2-solution-agency.jpg"` |
| 5 | 无货源商家 | `"/enterprise/v2-solution-dropship.jpg"` |

Example diff for card 0 (`货架电商`) — apply identical pattern to the other 5:

**Find:**
```ts
  {
    number: "01",
    iconKey: "shop",
    iconColor: "#6B4EFF",
    iconBg: "linear-gradient(135deg, rgba(107,78,255,0.18), rgba(155,107,255,0.06))",
    title: "货架电商",
    body: "AI 直接产出符合各大货架平台规范的主图、详情页与营销素材。",
    toolset: ["SZYQ Studio", "SZYQ Page", "SZYQ Cut"],
  },
```

**Replace with:**
```ts
  {
    number: "01",
    iconKey: "shop",
    iconColor: "#6B4EFF",
    iconBg: "linear-gradient(135deg, rgba(107,78,255,0.18), rgba(155,107,255,0.06))",
    title: "货架电商",
    body: "AI 直接产出符合各大货架平台规范的主图、详情页与营销素材。",
    toolset: ["SZYQ Studio", "SZYQ Page", "SZYQ Cut"],
    image: "/enterprise/v2-solution-shelf.jpg",
  },
```

Apply identical pattern (just the `image:` line at end) for cards 1-5 using the slugs from the table above.

#### 1c) Extend `Testimonial` type

**Find** (lines 56-59):
```ts
export type Testimonial = {
  quote: string;
  attribution: string;
};
```

**Replace with:**
```ts
export type Testimonial = {
  quote: string;
  attribution: string;
  avatar?: string;
};
```

#### 1d) Populate `avatar` on each TESTIMONIALS entry

**Find** the existing `TESTIMONIALS` array (lines 62-78). Append `avatar:` on each:

**Find:**
```ts
export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      "作为小卖家，雇不起专业设计师，这个 AI 简直是救星！生成的详情页排版、配色都很高级，转化率比之前自己瞎做的高多了！",
    attribution: "女装电商品牌",
  },
  {
    quote:
      "天哪，产品描述比我预想的好太多了！AI 自动提炼卖点，配图也精准，感觉它比我自己还了解我的货。",
    attribution: "3C 数码卖家",
  },
  {
    quote:
      "真的惊艳！我只输入了几个关键词，AI 生成了完整的详情页文案和图片，而且描述超级精准，比我预想的好太多了！",
    attribution: "家居电商品牌",
  },
];
```

**Replace with:**
```ts
export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      "作为小卖家，雇不起专业设计师，这个 AI 简直是救星！生成的详情页排版、配色都很高级，转化率比之前自己瞎做的高多了！",
    attribution: "女装电商品牌",
    avatar: "/enterprise/v2-avatar-01.jpg",
  },
  {
    quote:
      "天哪，产品描述比我预想的好太多了！AI 自动提炼卖点，配图也精准，感觉它比我自己还了解我的货。",
    attribution: "3C 数码卖家",
    avatar: "/enterprise/v2-avatar-02.jpg",
  },
  {
    quote:
      "真的惊艳！我只输入了几个关键词，AI 生成了完整的详情页文案和图片，而且描述超级精准，比我预想的好太多了！",
    attribution: "家居电商品牌",
    avatar: "/enterprise/v2-avatar-03.jpg",
  },
];
```

---

### Refactor 2 — `SolutionsGrid.tsx`: add image banner to each card

**File:** `src/components/enterprise/SolutionsGrid.tsx`

The current `SolutionTile` renders icon-tile → title → body → toolset. We add a 16:11 banner image at the TOP of the card, above everything else. The banner sits flush to the card's top-radius and is masked at the bottom with a dark gradient so the existing content reads cleanly underneath.

#### 2a) Wrap the existing tile content with an image banner

**Find** (lines 87-105 — the start of `SolutionTile` through the opening `motion.article` and its first child `<div aria-hidden>` with the radial glow):
```tsx
function SolutionTile({ card }: { card: SolutionCard }) {
  const Icon = ICONS[card.iconKey as keyof typeof ICONS];
  return (
    <motion.article
      whileHover={{ y: -6, borderColor: "rgba(107,78,255,0.4)" }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        borderRadius: 22,
        background: "linear-gradient(180deg, rgba(26,26,46,0.85), rgba(16,16,30,0.85))",
        border: "1px solid rgba(255,255,255,0.07)",
        padding: 32,
        boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
```

**Replace with:**
```tsx
function SolutionTile({ card }: { card: SolutionCard }) {
  const Icon = ICONS[card.iconKey as keyof typeof ICONS];
  return (
    <motion.article
      whileHover={{ y: -6, borderColor: "rgba(107,78,255,0.4)" }}
      transition={{ duration: 0.3, ease: tokens.easeOut }}
      style={{
        position: "relative",
        borderRadius: 22,
        background: "linear-gradient(180deg, rgba(26,26,46,0.85), rgba(16,16,30,0.85))",
        border: "1px solid rgba(255,255,255,0.07)",
        padding: 0,
        boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {card.image && (
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "16 / 9",
            overflow: "hidden",
            background: "#0d0d1a",
          }}
        >
          <img
            src={card.image}
            alt=""
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
          <div
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(13,13,26,0) 40%, rgba(13,13,26,0.6) 80%, rgba(13,13,26,0.95) 100%)",
              pointerEvents: "none",
            }}
          />
        </div>
      )}
      <div
        style={{
          padding: 32,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          position: "relative",
        }}
      >
```

**And — close the new wrapper `<div>` by adding one more `</div>` immediately before the `</motion.article>` at the bottom of `SolutionTile`.**

**Find** (end of `SolutionTile` — line 211-213, the closing tags):
```tsx
        </div>
      </div>
    </motion.article>
  );
}
```

**Replace with:**
```tsx
        </div>
      </div>
      </div>
    </motion.article>
  );
}
```

(The added `</div>` closes the new inner `<div>` wrapper we opened around the original content area.)

**Why this works:**
- We removed the outer `padding: 32` and recreated it on a new inner wrapper. The banner sits in the now-unpadded top portion.
- The existing radial glow (`<div aria-hidden>` with `top: -40, right: -40`) and number badge are children of the new inner wrapper, so they keep their relative positioning unchanged.
- `aspectRatio: "16/9"` on the banner is balanced for the 3-column grid at typical breakpoints; falls to 2-column at 880px and 1-column at 600px — the same image scales gracefully.
- Card fallback when no `image` is set: original behavior (just slightly tighter than before). The existing rendered cards all have images, so this is just defensive.

---

### Refactor 3 — `TrustSection.tsx`: add avatar to each testimonial

**File:** `src/components/enterprise/TrustSection.tsx`

Add a circular avatar (44px) to the left of the attribution row at the bottom of the card. Keep the decorative quote-mark SVG at the top exactly as-is.

#### 3a) Update the attribution footer block

**Find** (lines 198-201):
```tsx
      <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{testimonial.attribution}</div>
        <div style={{ fontSize: 12, color: tokens.textFaint, marginTop: 2 }}>来自真实卖家反馈</div>
      </div>
```

**Replace with:**
```tsx
      <div
        style={{
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 16,
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        {testimonial.avatar && (
          <img
            src={testimonial.avatar}
            alt={testimonial.attribution}
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              objectFit: "cover",
              border: "1px solid rgba(107,78,255,0.32)",
              boxShadow: "0 4px 12px rgba(107,78,255,0.22)",
              flexShrink: 0,
            }}
          />
        )}
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{testimonial.attribution}</div>
          <div style={{ fontSize: 12, color: tokens.textFaint, marginTop: 2 }}>来自真实卖家反馈</div>
        </div>
      </div>
```

**Why this works:**
- The avatar gracefully degrades: cards without an `avatar` field render with no avatar but identical text layout to before. We render all three avatars, so all three show.
- 44px is small enough that the quote stays the focal point; large enough to read as a real person, not an emoji.
- The 1px purple border + soft glow ties the avatars into the existing brand without adding any color.

---

### Refactor 4 — `ProductShowcase.tsx`: swap DetailMockup garment SVG

**File:** `src/components/enterprise/ProductShowcase.tsx`

In `DetailMockup()` the left card has three branches (`isVideo` → play button, `isSeed` → grid, else → SVG garment). Only the `else` branch is a placeholder — swap it for an image.

**Find** (lines 757-762):
```tsx
              <svg viewBox="0 0 100 130" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.6 }}>
                <path
                  d="M40 16 Q50 6 60 16 L70 28 L78 36 L74 50 L70 60 L74 124 L26 124 L30 60 L26 50 L22 36 L30 28 Z"
                  fill="#6B4EFF"
                />
              </svg>
```

**Replace with:**
```tsx
              <img
                src="/enterprise/v2-detail-garment.jpg"
                alt="商品拍摄样品"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
```

**Why this works:**
- This branch only renders for the `图文托管` tab (not `视频托管` or `种草配套`). The other two tabs keep their existing branches.
- The wrapping `<div>` already has `overflow: hidden` and the right background gradient; the image sits inside cleanly.
- The "原图" label at the bottom (lines 764-778) stays on top — no z-index change needed since it comes after in DOM order.

---

### Refactor 5 — `Hero.tsx`: ContentAnalysisMockup leftover garment SVG

**File:** `src/components/enterprise/Hero.tsx`

The "AI 读懂每一张爆款图" tab's mockup has the **same SVG garment path** the old Hero StudioMockup had before pass 1 — it's a leftover. Reuse the existing pass-1 product photo.

**Find** (lines 1070-1075):
```tsx
        <svg viewBox="0 0 120 160" style={{ width: "70%", margin: "16% auto 0", display: "block" }} aria-hidden>
          <path
            d="M48 18 Q60 8 72 18 L84 30 L96 38 L92 56 L88 64 L92 156 L28 156 L32 64 L28 56 L24 38 L36 30 Z"
            fill="#a87687"
          />
        </svg>
```

**Replace with:**
```tsx
        <img
          src="/enterprise/v1-hero-product.jpg"
          alt="AI 分析样品"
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

**Why this works:**
- The wrapping `<div>` at lines 1056-1068 has `position: absolute`, `aspectRatio: "3/4"`, `borderRadius: 12`, `overflow: hidden`, and the pink blush gradient. Identical container shape to the Hero StudioMockup pass-1 swap.
- Reuses an already-shipped asset — **zero new fal.ai cost**.
- The blush gradient background remains as a fallback if the image fails to load (it sits underneath the absolutely-positioned img).

---

## What FrontEnd Dev needs to know

1. **Order of operations:** apply Refactor 1 (`data.ts` type extensions + populated arrays) first, then 2 (SolutionsGrid), 3 (TrustSection), 4 (DetailMockup), 5 (Hero ContentAnalysis). Refactors 2 and 3 will fail to typecheck if `data.ts` types aren't extended first.

2. **Run `npx tsc --noEmit` after Refactor 1** to confirm the type changes hold before touching components.

3. **No `next/image`** — established codebase pattern uses plain `<img>` and pre-optimized JPEGs (see `WeChatModal.tsx`). Match the pattern.

4. **Mobile layout for SolutionsGrid:** the existing media queries (`880px` → 2 cols, `600px` → 1 col) survive untouched. The 16:9 banner scales naturally because the card width changes — no extra rules needed.

5. **All images are lazy-load-safe.** The component re-render path uses motion's `whileHover` and `FadeUp`, neither of which interact with image loading.

6. **`v2-final-cta-accent.jpg` is generated but NOT wired.** Leave it on disk. Winston can opt-in later via a separate spec — adding it now would be a redesign of an intentional pure-CSS section.

---

## Blocked on Winston (carryover from pass 1)

1. **WeChat QR** — `public/enterprise/wechat-qr.png` still missing. `WeChatModal.tsx` renders a graceful striped placeholder until Winston drops in the real QR. No agent should generate this — needs Winston's actual business QR.

2. **Real testimonial attributions** — current quotes say "女装电商品牌 / 3C 数码卖家 / 家居电商品牌" which read as archetypes, not real people. Winston may want to swap to real seller names / brands once a few real testimonials are available. The avatar slots are now ready to hold real headshots when that happens.

3. **Real platform logos** in TrustSection — currently inline SVG paths from Simple Icons. These read fine; flag only because TikTok Shop and Lazada use text marks instead of icons. Winston decides if/when to replace.

---

## fal.ai cost

11 calls × `openai/gpt-image-2` @ medium quality ≈ **$0.22 total** ($0.02 per medium-quality 1024px image). Inside the $0.40 cap.

Breakdown:
- 6 solution archetype banners (1536×1024)
- 1 detail garment (1024×1024)
- 1 final CTA accent (1024×1536, not wired — kept on disk for future)
- 3 testimonial avatars (1024×1024)

---

## QA checklist (for QA Tester after frontend-dev ships)

- [ ] All 6 SolutionsGrid cards render with banner image at top, no layout shift
- [ ] Banners visually balance with the card content underneath (gradient mask transitions cleanly)
- [ ] All 3 TestimonialCards render with circular avatar to the left of attribution
- [ ] Avatars don't overflow the card border on narrow widths
- [ ] ProductShowcase DetailMockup `图文托管` tab shows real garment photo (the other two tabs unchanged)
- [ ] Hero `内容分析` tab left card shows real product (same as Hero `商品主图` tab visually)
- [ ] No broken image (404) — verify network panel
- [ ] Mobile (≤600px) — SolutionsGrid stacks 1-col, banners scale full-width
- [ ] `npx tsc --noEmit` passes
- [ ] No console errors / warnings introduced

---

**End of brief.** Ping `@graphic-designer` if any swap doesn't line up or you'd like image alternates.
