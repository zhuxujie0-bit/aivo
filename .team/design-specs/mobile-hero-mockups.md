# Polish Brief — Mobile-Responsive Hero Mockups

**Author:** graphic-designer
**For:** @frontend-dev
**Target file:** `src/components/enterprise/Hero.tsx`
**Type:** Responsive bug-fix + polish. Mobile-only. **Desktop must stay byte-identical** — every change below lives inside `@media (max-width: 640px)` / `@media (max-width: 480px)` blocks.
**Brand lock:** No new colors, gradients, or fonts. Palette stays: bg `#0d0d1a`, sidebar `#111118`, cards `#1a1a2e`, primary purple `#6B4EFF`, Noto Sans SC. This brief introduces **layout/spacing/font-size** changes only — never a new hue.

---

## 1. The core problem (read first)

Every Hero demo mockup renders its content as `position: absolute` blocks with hard-coded percentages (`top: 20%`, `left: 10%`, `right: 26%`, `width: 44%`, etc.) inside a shared `MockupFrame` (Hero.tsx:454–585). The frame is locked to `aspectRatio: 16/11` with `padding: 28`. There are **no** mobile rules on 7 of the 9 mockups, so on narrow screens:

- Absolute blocks overflow the frame horizontally.
- Content collides with the floating `登录` CTA (anchored `bottom: 28`, center) and the floating right badge (`top: 44%`, `right: 6%`).
- Header `topLeft` (left) and `topRight` (right) crash into each other.

### The non-negotiable rule that drives the whole fix

**Content-driven height and absolute-percentage children are mutually exclusive.** If you relax `aspectRatio: 16/11` to `auto` on mobile while leaving children `position: absolute`, the frame has nothing in normal flow to give it height → it collapses toward zero → every `top: X%` piles up at the top. So the mobile recipe is **all-or-nothing**: to let height be content-driven you must convert the absolute blocks to **`position: static` (normal flow), stacked vertically, full-width**. The two go together.

> **Reference note:** `ToolkitMockup` (1541–1552) and `SocialAnalysisMockup` (1281–1285) already carry `@media (max-width:640px)` blocks. Cite them ONLY as the **mechanism** example — how to hang a media query off an inline-styled block: add a `className` to the block, then drop a `<style>{`@media (max-width:640px){ .my-class { ... !important } }`}</style>` node inside the component. **Do not** copy their layout philosophy: Toolkit keeps blocks absolute and just retunes percentages/grid columns. We want the opposite — de-absolute into flow. (Toolkit/Social can be left as-is or optionally migrated to the flow model for consistency; not required.)

---

## 2. Shared `MockupFrame` mobile spec (Hero.tsx:454–585)

Apply once, benefits all 9 mockups. Add a class (e.g. `mockup-frame`) to the outer frame div and to the relevant inner pieces, then a single `<style>` block.

### Frame container (the `width: min(720px,100%)` div, 473–484)
`@media (max-width: 640px)`:
- `aspect-ratio: auto !important;` (height becomes content-driven)
- `padding: 14px !important;` (down from 28)
- `padding-top: 14px !important;` — header is now in-flow (see below), so no large top reserve needed
- `border-radius: 18px !important;` (down from 24, softer on small frame)
- Keep `overflow: hidden` — harmless with content-driven height, still clips rounded corners. (Only caveat: if you *hide* rather than flow the right badge, make sure nothing you leave absolute gets clipped.)
- Convert to a vertical flow container: `display: flex !important; flex-direction: column !important;`

`@media (max-width: 480px)`:
- `padding: 12px !important;`
- `border-radius: 16px !important;`

### Vertical DOM/visual order (because static = DOM order)
Once everything is static, **visual order equals DOM order**. Target order top→bottom for every mockup:
1. **Header** (topLeft + topRight)
2. **Body content blocks** (the per-mockup blocks, stacked)
3. **登录 CTA**

The CTA `<div>` and `rightBadge` are declared *before* `{children}` in MockupFrame markup but visually need to land per the order above — handle via the per-element overrides below (CTA forced to bottom via flex `order`, or simply rely on making CTA static and giving the content blocks lower `order`). Simplest: give the frame `display:flex; flex-direction:column`, then set `order` on the three regions: header `order: 0`, children wrapper `order: 1`, CTA `order: 2`, rightBadge `order: 1` (or hidden).

### Header — `topLeft` (486–501) + `topRight` (502–515)
These are an absolute left/right pair → they collide on narrow widths.
`@media (max-width: 640px)`:
- Both: `position: static !important; top: auto !important; left: auto !important; right: auto !important; text-align: left !important;`
- Wrap them in flow at the top of the column. Put `topLeft` and `topRight` on one row that wraps: target a flex row, `gap: 8px`, `flex-wrap: wrap`, `justify-content: space-between`, `margin-bottom: 12px`.
- `topLeft` font: keep 11px. `topRight` font: 10px → `9.5px`; reduce its `letter-spacing` to `0.8`.

`@media (max-width: 480px)`:
- Stack header as a single column: `topRight` drops below `topLeft`, `gap: 4px`. `topRight` font `9px`.

### Right badge (542–571) — `top: 44%; right: 6%`
Floats over the middle of the content. **Decision: hide on mobile.** It is decorative/redundant (the engine name already appears in `topRight`).
`@media (max-width: 640px)`: `display: none !important;` on the badge wrapper.
(Alternative if Winston wants it kept: make it `position: static`, place it inside the header row as a small pill, `order: 1`, `margin-left: auto`. Hiding is the recommended default — cleaner.)

### 登录 CTA (573–582) — `bottom: 28; center`
**This is the answer to "where does 登录 sit so it never collides": in normal flow, at the very bottom, after all content, with clear separation.**
`@media (max-width: 640px)`:
- `position: static !important; bottom: auto !important; left: auto !important; transform: none !important;`
- `order: 2 !important;` (forces it last in the flex column)
- `margin: 18px auto 0 !important; text-align: center !important;` (centered, with a 18px gap above so it never touches content)
`@media (max-width: 480px)`: `margin-top: 14px !important;`

### `comingSoon` badge (519–539) — `top: 22; center`
Used only by RepurposeMockup. `@media (max-width: 640px)`: make static too — `position: static !important; top: auto !important; left: auto !important; transform: none !important; order: -1 !important; margin: 0 auto 10px !important;` (sits above the header, centered).

### Parent wrapper `minHeight: 460` (~line 162) — SEPARATE hook
This clamp lives on the **motion.div wrapper**, NOT the frame. It needs its own class.
`@media (max-width: 640px)`: `min-height: 0 !important;` and reduce `margin-top: 56` → `margin-top: 32 !important;`
`@media (max-width: 480px)`: `margin-top: 24 !important;`

---

## 3. Per-mockup reflow specs

For each, the body blocks convert to `position: static`, full-width, stacked in DOM order, with the spacing/font reductions below. All percentages (`top`/`left`/`right`/`width`/`maxHeight`) are neutralized with `!important` resets (`position: static; top:auto; left:auto; right:auto; width:auto; max-height:none; transform:none`).

### 3.1 StudioMockup (商品主图) — 588–646
Single product image card (currently `width: 44%`, centered absolute, `aspectRatio 3/4`).
- ≤640: card → static, centered (`margin: 0 auto`), `width: 60% !important; max-width: 220px; aspect-ratio: 3/4` (keep portrait). Remove the `maxHeight: 78%`.
- ≤480: `width: 72% !important; max-width: 200px`.
- The purple subject-detection inset border (634–643) is `inset: 8% 16%` — leave as-is, it scales with the card.

### 3.2 DetailPageMockup (详情页) — 650–726
Vertical list of 8 section rows in a left-floated panel (`top:18% left:12% width:44% maxHeight:64%`).
- ≤640: panel → static, `width: auto !important` (full frame width), `max-height: none`, `padding: 12`. The 8 rows already flex-column — they just reflow naturally. Row font 11.5px → `11px`; row vertical padding `8px` → `7px`; gap `10` → `8`.
- ≤480: row font `10.5px`; consider trimming the list visually is NOT needed — all 8 rows stack fine. gap `6`.

### 3.3 VideoEditorMockup (短视频) — 730–884
Three absolute regions: preview (`top:20% left:10% width:48%`), clip column (`top:20% right:8% width:28%`), timeline strip (`bottom:22% left:10% right:10%`).
- ≤640: stack in this DOM order: **preview → clip column → timeline**.
  - Preview: static, `width: 100% !important; max-width: 360px; margin: 0 auto; aspect-ratio: 16/10`. Play button (48px) and `DRAFT·03` caption stay (they're absolute *within* the preview, fine).
  - Clip column: static, `width: 100% !important; max-height: none; margin-top: 10px`. The 4 rows already flex-column.
  - Timeline strip: static, `width: 100% !important; left:auto; right:auto; bottom:auto; margin-top: 10px; height: 14`.
- ≤480: preview `max-width: 300px`; clip-row label font 11px → `10.5px`.

### 3.4 TranslateMockup (多语言) — 889–967
2-col grid of 4 language cards (`top:20% left:10% right:26%`, `gridTemplateColumns: 1fr 1fr`).
- ≤640: grid container → static, `width: auto !important` (full width, drop the `right:26%`), keep `1fr 1fr`, `gap: 8`. Card padding `12` → `10`; label font 11.5px → `11px`.
- ≤480: collapse to **1 column** — `grid-template-columns: 1fr !important;` `gap: 8`. Cards stack full-width.

### 3.5 RepurposeMockup (内容复用) — 971–1098
Radial layout: center "源素材" node (88×88, centered) + 4 absolute output cards at corners + an SVG line overlay. The radial composition cannot survive a narrow column.
- ≤640: **abandon radial, go linear.** DOM order: center node → 4 output cards.
  - SVG connector lines (1043–1053): `display: none !important;` (they only make sense radially).
  - Center node: static, `margin: 0 auto`, keep 88×88 (or `width:72px;height:72px` at ≤480).
  - 4 output cards: each → static, `position: static !important` (kills the per-card `top/left/bottom/right` in their `style` objects 973–976), `width: 100% !important; height: auto !important; min-height: 64px; margin-top: 8px`. Lay them as a **2-col grid** wrapper if you add a wrapping div is not possible without JSX change — instead keep them as 4 stacked full-width cards (flex column). Each card keeps thumb + label + "排队生成".
  - Note the per-card inline `...out.style` spreads absolute coords; the class override with `!important` neutralizes them.
- ≤480: center node 72×72; cards font unchanged (already small).
- Keep the `即将上线` coming-soon badge handling from §2 (static, top, centered).

### 3.6 ContentAnalysisMockup (内容分析) — 1102–1189
Two regions: product card (`top:20% left:10% width:30% aspect 3/4`) + scores column (`top:20% right:10% width:44%`, 5 score bars).
- ≤640: stack **product card → scores**.
  - Product card: static, centered, `width: 50% !important; max-width: 180px; aspect-ratio: 3/4; margin: 0 auto`.
  - Scores: static, `width: 100% !important; margin-top: 10px`. Rows already flex-column; padding `10px 12px` → `9px 10px`; gap `10` → `8`.
- ≤480: product card `width: 60%; max-width: 160px`; score label font 11px → `10.5px`.

### 3.7 DataMgmtMockup (资产管理) — 1292–1435
Three regions: search bar (`top:20% left:10% right:10%`), then a 2-col layout (`top:34%`) = folders/tags column (`32%`) + asset grid (`repeat(4,1fr)`, 8 tiles).
- ≤640: stack **search bar → folders/tags → asset grid**.
  - Search bar: static, `width: auto !important; left/right/top auto`. Hide the trailing "命中 1,284 张" count if it crowds — optional `display:none` on that span at ≤480.
  - The 2-col wrapper (1349–1359): `position: static !important; grid-template-columns: 1fr !important;` so folders sit above the grid. `gap: 10`.
  - Folders column: full-width row of folder pills (already flex-column, fine). Tags wrap.
  - Asset grid (1402): keep `repeat(4,1fr)` at ≤640 (8 tiles → 2 rows of 4, looks good), `gap: 6`.
- ≤480: asset grid → `repeat(3,1fr) !important;` (avoids tiny tiles); search-bar count span `display: none`.

### 3.8 ToolkitMockup (工具集) — 1439–1555
**Already has a ≤640 block (1541–1552)** that keeps blocks absolute + 2-col grid. This works visually but uses the old philosophy. **Minimum:** leave as-is (it does not break). **Recommended for consistency:** migrate `.toolkit-grid` to static flow under the shared frame model:
- ≤640: `.toolkit-grid` → `position: static !important; width: auto; left/right/top auto; grid-template-columns: repeat(4,1fr)` (8 tools → 2 rows of 4). If tiles get cramped, fall to `repeat(2,1fr)` as the existing rule already does — that's acceptable.
- ≤480: `repeat(2,1fr)`, the existing `aspect-ratio: 1.4/1` tweak is fine.
- Either way, ensure the grid no longer floats over the CTA once the CTA is in-flow (§2 fixes this globally).

### 3.9 SocialAnalysisMockup (社媒洞察) — 1193–1288
**Already has a ≤640 block (1281–1285)** that only trims the header pills. Header strip (`top:20% left:10% right:10%`) + trends grid (`top:36%`, 2-col, 4 cards).
- ≤640: stack **header strip → trends grid**.
  - Header strip: static, `width:auto; left/right/top auto`. Keep the existing pill-trimming rule (hides pills 3+) — good, retain it.
  - Trends grid (1248–1257): `position: static !important; top/left/right auto; width: auto; grid-template-columns: 1fr 1fr; gap: 8; margin-top: 10px`.
- ≤480: trends grid → `1fr !important` (single column), or keep `1fr 1fr` if cards stay legible — designer preference is **1fr 1fr at ≤480** here since each card is compact (tag + growth%). Test both; default `1fr 1fr`.

---

## 4. Breakpoint summary (≤640 vs ≤480 must differ)

| Concern | ≤640px | ≤480px |
|---|---|---|
| Frame padding | 14 | 12 |
| Frame radius | 18 | 16 |
| Frame height | content-driven (`aspect-ratio:auto`) | same |
| Parent minHeight | 0 | 0 |
| Header | row, wrap | stacked column |
| 2-col card grids (Translate / Social / DataMgmt sidebar) | keep 2-col | Translate→1col, DataMgmt grid→3col, Social→1fr1fr |
| Right badge | hidden | hidden |
| CTA | static, bottom, `margin-top:18` | static, bottom, `margin-top:14` |
| Toolkit grid | 4-col (or 2-col fallback) | 2-col |

---

## 5. Mockup description (text-only — what it should look like on a phone)

A phone-width Hero mockup reads as a **single vertical card**: a slim header line up top (engine label left, `SZYQ · …` right — wrapping to two lines on the narrowest screens), then the demo content flowing straight down the card in full-width stacked blocks (the product photo centered and portrait; lists and score bars spanning the full width; grids dropping to 1–3 columns), and finally the purple `登录` button sitting centered at the very bottom with a comfortable gap above it. Nothing overlaps, nothing is clipped at the right edge, and the card grows as tall as its content needs — no fixed 16/11 letterbox squeezing everything into an unreadable strip. The floating mid-card status badge is gone on mobile (its info already lives in the header). Visually it is the same premium dark-navy card with the `#6B4EFF` accents — only the geometry changes.

---

## 6. Implementation guardrails for @frontend-dev

- Desktop diff must be **zero** — wrap 100% of the above in `@media` blocks. No edits to base inline styles except adding `className` hooks (which do not affect desktop rendering).
- Add class hooks; do not restructure JSX/DOM order beyond what's described (no new wrapper divs needed except where noted — and Repurpose/DataMgmt are achievable without new wrappers via `!important` resets).
- Run `npx tsc --noEmit` before commit.
- Browser smoke-check at 390px (iPhone) and 360px widths for all 9 tabs before QA handoff. Verify: (a) no horizontal overflow, (b) `登录` never overlaps content, (c) header doesn't collide.
- Brand lock: every value above is geometry/spacing/font-size. If you ever feel the need to introduce a color to "fix" mobile, stop — it's not needed.
