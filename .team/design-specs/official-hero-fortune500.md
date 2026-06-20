# Polish Brief — `/official` Hero → Fortune-500 Cinematic

**For:** `@frontend-dev`
**Target:** `src/app/official/page.tsx` (hero markup) + `src/app/official/site.css` (`.official-root` scope)
**Type:** Additive polish on the just-shipped full-bleed background video. No redesign, no rebrand.
**Reviewed live at** `http://localhost:3017/official` (video playing, H1 = "AI赋能产业 / 从理论到实战落地"). Composition cues taken from www.infimind.com (layout/motion only).

---

## ⚠️ Palette lock — read first

This page runs its **own scoped design system** (`.official-root`), which is the documented exception to the ENGINTEL app brand lock. The lock that applies **here** is the `.official-root` token set — NOT the `#0d0d1a / #6B4EFF` app tokens. Every hex below is already a token or a tint of one:

`--deep-blue #0a0e27` · `--navy #0d1337` · `--primary #4f8bff` · `--accent #6c63ff` · `--szyq-purple #6b4eff` · `--teal #00d4aa` · `--text #e8edf5` · gradient `linear-gradient(135deg,#4f8bff,#6c63ff)`. Headings **Rajdhani**, body **Noto Sans SC**. Do not introduce a new hue or font — every value here is derived from these.

---

## 1. Critique — why it reads "good, but not Fortune-500"

Looking at the live hero (centered text block over a dimmed cybernetic-head video, single outline CTA, plain stat row):

1. **CTA hierarchy is broken — the single most jarring miss.** The hero has *only* an outline button (`了解产品`). Every section below it (`product-entry-card`, `cta-section`) leads with a **filled gradient** button. So the most important screen on the site has the *weakest* call-to-action. Worse: the content model **already defines `hero.ctaPrimaryLabel: "立即开始 →"`** — it is simply never rendered. A premium hero commits to one primary action with real visual weight.
2. **The video reads as "a video playing behind text," not a graded backplate.** It's a flat 40% opacity with no color-grade. The cybernetic head is desaturated/grayish and the circuitry crosses straight through the subhead, muddying legibility. There's no duotone toward brand blue and the vignette is too gentle to make the head *anchor behind* the type — subject and text compete instead of layering.
3. **Typographic rhythm is competent but not commanding.** H1 caps at 68px with no glow/shadow, so it sits *on* the busy video rather than floating above it. Sub is a flat muted block. The gradient line has no luminance lift to make it feel "lit."
4. **Stats are a row, not a proof bar.** Four numbers under a 1px hairline read like a footnote. Premium sites present proof as a *contained, elevated* artifact (infimind pins a glass feature bar at the hero's bottom edge).
5. **No trust signal, no scroll cue, no edge anchoring.** The lower corners are dead space, nothing invites the scroll, and there's no "服务于政府 / 园区 / 龙头" social-proof layer. The composition floats in a void.
6. **Motion is one blunt fade.** The entire `.hero-content` is a single `.reveal` — everything appears at once. No stagger, no life in the video (no slow drift). Static = cheaper-feeling.

---

## 2. Prioritized, brand-locked changes

Each item: **selector → exact approach (real values) → why it reads premium.** All new motion must stay under the existing `@media (prefers-reduced-motion: reduce)` guard (which already hides the video).

---

### ⭐ P0 — Render the primary filled CTA *(do this first — highest ROI)*

**Why first:** near-zero effort, fixes the most glaring inconsistency. `.btn-primary` is already fully styled (site.css 208–216: `--gradient` fill + glow + hover lift) and `hero.ctaPrimaryLabel` already exists in content — this is a **markup wiring fix**, not new CSS. Single biggest perceived-quality jump per minute spent.

**`page.tsx` — `.hero-ctas` block (currently renders only the secondary):**
```tsx
<div className="hero-ctas">
  <AnchorLink target="products" className="btn btn-primary btn-lg">
    {c.hero.ctaPrimaryLabel}      {/* "立即开始 →" — already in the model */}
  </AnchorLink>
  <AnchorLink target="about" className="btn btn-outline btn-lg">
    {c.hero.ctaSecondaryLabel}    {/* "了解产品" stays as the ghost secondary */}
  </AnchorLink>
</div>
```

**Optional refinement (recommended) — pill the hero CTAs** so they echo infimind's rounded primary, without touching the global `.btn-lg` used elsewhere:
```css
.official-root .hero-ctas .btn-lg { border-radius: 999px; padding: 15px 38px; }
.official-root .hero-ctas .btn-primary { box-shadow: 0 6px 28px var(--primary-glow), 0 0 0 1px rgba(79,139,255,0.18) inset; }
```

> **Why premium:** a hero that *commits* to one weighted action reads decisive; matching the filled-gradient language already used by every card below makes the page feel like one intentional system instead of a template.

---

### P1 — Cinematic video: brand-blue duotone + center scrim that anchors the head

Two effects, one purpose — make the head sit **behind** the type as a graded backplate and restore subhead legibility.

**(a) Grade the footage — `.hero-bg-video`** (no hue shift, just richness + depth):
```css
.official-root .hero-bg-video {
  /* existing: object-fit:cover; opacity:0.4; */
  filter: saturate(1.12) contrast(1.06) brightness(0.82);
}
```

**(b) Duotone toward brand blue — add ONE tint layer between the video and the overlay.**
`page.tsx`: inside `.hero-bg`, insert `<div className="hero-bg-tint" />` *after* `<video>` and *before* `<div className="hero-bg-overlay" />`.
```css
.official-root .hero-bg-tint {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(160deg,
    var(--primary) 0%, var(--accent) 55%, rgba(10,14,39,0) 100%);
  mix-blend-mode: color;   /* recolors the footage toward #4f8bff/#6c63ff — a true brand duotone, no new hue */
  opacity: 0.55;
}
```
*(`mix-blend-mode: color` maps the layer's hue onto the video's luminance — this is the brand-safe way to get "toward blue" without `hue-rotate`, which would invent an arbitrary hue.)*

**(c) Deepen the center scrim — `.hero-bg-overlay`.** Add a third radial focused behind the headline so the text floats and the head's face below stays as a faint anchor. Replace the current `background` with:
```css
.official-root .hero-bg-overlay {
  background:
    radial-gradient(58% 42% at 50% 40%, rgba(10,14,39,0.62) 0%, rgba(10,14,39,0) 72%),               /* NEW: pocket behind the text */
    radial-gradient(120% 85% at 50% 28%, rgba(10,14,39,0.20) 0%, rgba(10,14,39,0.72) 68%, var(--deep-blue) 100%),
    linear-gradient(180deg, rgba(10,14,39,0.55) 0%, rgba(10,14,39,0.38) 38%, rgba(10,14,39,0.86) 86%, var(--deep-blue) 100%);
}
```

> **Why premium:** graded, duotoned footage with a deliberate vignette is the difference between a *backplate* and *stock-footage-with-text-on-top*. The center pocket gives the headline a clean stage while the head still reads as a subject — depth, not clutter.

---

### P2 — Typographic command

**`.hero h1`:**
```css
font-size: clamp(40px, 6.4vw, 76px);
line-height: 1.04;
letter-spacing: -0.5px;            /* current -1px slightly over-tightens the CJK glyphs */
text-shadow: 0 2px 28px rgba(10,14,39,0.55);   /* lifts type off the busy video */
```
**Gradient line — `.hero h1 span`** (give the "lit" look):
```css
.official-root .hero h1 span { filter: drop-shadow(0 2px 16px rgba(79,139,255,0.22)); }
```
**`.hero-sub`:**
```css
font-size: 18px; line-height: 1.8; max-width: 640px;
color: var(--text);                /* lift from --text-muted: it's over video now and needs the contrast */
opacity: 0.78;
text-shadow: 0 1px 12px rgba(10,14,39,0.5);
```
**`.hero-badge`** (mint it): add `box-shadow: inset 0 1px 0 rgba(255,255,255,0.07);` and `letter-spacing: 0.02em;`.

> **Why premium:** larger, shadow-lifted type with a faintly glowing accent line registers as "lit on a stage." The sub regains legibility against the now-graded footage.

---

### P3 — Stats → premium proof bar

**`.hero-stats`** — contain the row in an elevated glass bar with internal dividers (kill the lone hairline):
```css
.official-root .hero-stats {
  display: inline-flex; gap: 0;
  margin: 52px auto 0; padding: 18px 10px;
  border-top: none;                         /* remove the old 1px separator */
  background: var(--glass);
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-lg);
  backdrop-filter: blur(12px);
  box-shadow: 0 16px 48px rgba(0,0,0,0.28);
}
.official-root .hero-stat { padding: 4px 34px; position: relative; }
.official-root .hero-stat + .hero-stat::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 34px; background: var(--glass-border);
}
```
Optional accent — make the numbers brand-lit (mirrors H1 span):
```css
.official-root .hero-stat .val {
  background: var(--gradient); -webkit-background-clip: text; background-clip: text;
  -webkit-text-fill-color: transparent;
}
```
*(Wrap `.hero-stats` in a `text-align:center` parent or keep it centered via the existing `justify-content:center` on `.hero-content` — confirm it stays centered as an inline-flex pill.)*

> **Why premium:** proof presented as a single contained artifact (à la infimind's pinned feature bar) reads as a confident metric panel, not a caption.

---

### P4 — Tasteful entrance motion + video drift + scroll cue

**(a) Stagger the hero content.** Keep `.reveal` on `.hero-content` for the block fade, and add a child cascade:
```css
.official-root .hero-content.visible > * { animation: off-rise 0.7s ease backwards; }
.official-root .hero-content.visible > *:nth-child(1) { animation-delay: 0.05s; }
.official-root .hero-content.visible > *:nth-child(2) { animation-delay: 0.13s; }
.official-root .hero-content.visible > *:nth-child(3) { animation-delay: 0.21s; }
.official-root .hero-content.visible > *:nth-child(4) { animation-delay: 0.29s; }
.official-root .hero-content.visible > *:nth-child(5) { animation-delay: 0.37s; }
@keyframes off-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
```
*(If the block-level `.reveal` transform fights the child animation, drop the transform from `.hero-content`'s reveal and let the stagger own the motion — pick one, don't double it.)*

**(b) Slow Ken-Burns on the video** (life, not distraction):
```css
.official-root .hero-bg-video { animation: off-kenburns 26s ease-in-out infinite alternate; }
@keyframes off-kenburns { from { transform: scale(1.05); } to { transform: scale(1.12); } }
```

**(c) Scroll cue** — `page.tsx`: add at the end of the `.hero` section (sibling of `.container`):
```tsx
<AnchorLink target="about" className="hero-scroll" aria-label="向下滚动">
  <OfficialIcon name="chevron-down" />  {/* or a simple ↓ if no such icon exists */}
</AnchorLink>
```
```css
.official-root .hero-scroll {
  position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%);
  z-index: 2; color: var(--text-dim); cursor: pointer;
  animation: off-float 2.4s ease-in-out infinite;
}
.official-root .hero-scroll:hover { color: var(--primary); }
```
> **Why premium:** a short, ordered reveal + a breathing backplate signals craft; the scroll cue removes the "is there more?" hesitation and anchors the bottom edge.

---

### P5 — Trust strip *(optional, additive)* + nav CTA

**(a) Trust strip** — a quiet credibility line between the sub and the proof bar:
```tsx
<div className="hero-trust">
  <span>服务于 政府 · 园区 · 行业龙头 · 中小企业</span>
  {/* 【client logos placeholder】 — grayscale client logos go here once Winston supplies real, approved logos. Do NOT invent client names. */}
</div>
```
```css
.official-root .hero-trust { margin: 28px 0 0; font-size: 12px; letter-spacing: 0.14em;
  text-transform: uppercase; color: var(--text-dim); }
.official-root .hero-trust img { height: 22px; filter: grayscale(1) brightness(1.6); opacity: 0.5;
  transition: opacity 0.25s, filter 0.25s; }
.official-root .hero-trust img:hover { filter: grayscale(0); opacity: 1; }
```

**(b) Nav CTA** *(optional)* — infimind pins a filled button top-right. Add a `.btn btn-primary` (small) inside `.nav-actions` before the hamburger for a persistent conversion path. Low priority; mention only.

> **Why premium:** even a logo-less "服务于…" line plants institutional trust; the placeholder keeps it honest until real logos are approved.

---

## 3. Mobile (≤640px) — required, not optional

`object-fit: cover` on the video at a narrow portrait viewport will **crop into the head's cheek/ear** and the proof-bar dividers will collide when stats wrap. Add:
```css
@media (max-width: 640px) {
  .official-root .hero-bg-video { object-position: 50% 20%; opacity: 0.30; }  /* keep face/upper head framed; let text win */
  .official-root .hero-bg-overlay { /* lean the center pocket a touch deeper since the video fills more of the frame */ }
  .official-root .hero-stats { display: grid; grid-template-columns: 1fr 1fr; width: 100%; gap: 4px 0; }
  .official-root .hero-stat { padding: 12px 8px; }
  .official-root .hero-stat + .hero-stat::before { display: none; }          /* dividers off once the row wraps to a grid */
  .official-root .hero-ctas .btn-primary { order: -1; }                      /* primary on top when CTAs stack (640 already makes them full-width column) */
  .official-root .hero h1 { font-size: clamp(32px, 9vw, 44px); }
}
```
*(The existing 900px breakpoint sets `hero { min-height:auto; padding:130px 0 80px }` — the `inset:0` video layer still covers fine; no change needed there. Verify the proof-bar pill doesn't overflow the container at 360px width.)*

---

## 4. Single highest-ROI move — do this first

> **P0 — render the existing `hero.ctaPrimaryLabel` as a `.btn btn-primary btn-lg`.**
> Impact ÷ effort is unbeatable: the content and the button style **already exist**; it's a one-line markup wiring change that closes the page's most visible hierarchy gap (hero is the only screen leading with an outline button while every section below leads with a filled gradient one). Ship it standalone, then proceed to **P1 (video grade + center scrim)** — the highest *cinematic* impact, and the change that most makes the hero feel Fortune-500.

---

*Brief only — no source files were edited by the designer. Frontend-dev implements on this branch behind the Code-Review gate; `npx tsc --noEmit` before commit. All values are `.official-root` tokens or tints thereof — no new hue or font introduced.*
