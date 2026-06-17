# Polish Brief — Images-tab fix · Login motion BG · Abstract avatars

**Run:** `/team-polish` · **Status:** APPROVED by Winston 2026-06-16 · **Brand:** LOCKED (additive only)
**Palette:** bg `#0d0d1a` · sidebar `#111118` · cards `#1a1a2e` · primary purple `#6B4EFF` · font Noto Sans SC
**Constraints:** No new colors/fonts. No API changes. No fal.ai generation. Pure frontend + CSS.

---

## Task 1 — Images tab shows images only (bug fix)

**File:** `src/components/create/MasonryShowcase.tsx`, line ~152.

Current:
```ts
const visible = filter === 'video' ? CARDS.filter((c) => c.video) : CARDS;
```
The image branch returns ALL cards (videos leak into the 图片 tab).

Fix:
```ts
const visible = filter === 'video'
  ? CARDS.filter((c) => c.video)
  : CARDS.filter((c) => !c.video);
```
This single change covers BOTH the main gallery feed and the create-page (图片创作) example feed, since both use `MasonryShowcase`. No visual/design change. Confirm the masonry layout still balances with fewer image cards (waterfall reflows automatically — should be fine).

---

## Task 2 — Login page motion background

**File:** `src/components/Auth/LoginModal.tsx` (outer wrapper lines ~417-429; split card 431-876; left carousel + scrim 445-491).

**Approach (one):** Two slow-drifting radial purple glows on the dark base, sitting BEHIND the whole modal card (z-index below the split card, above the `#0d0d1a` page bg). Enterprise / Fortune-500 restraint — barely-there, slow.

**Specs:**
- Layer: an absolutely-positioned full-bleed `div` behind the login card (`position: absolute; inset: 0; z-index: 0;` with the card at `z-index: 1+`). Do NOT cover the carousel/form interactivity.
- Glow A: radial-gradient, center ~top-left (e.g. `circle at 25% 30%`), color `#6B4EFF` at **~10%** opacity fading to transparent. Large soft radius.
- Glow B: radial-gradient, center ~bottom-right (e.g. `circle at 75% 70%`), color `#6B4EFF` at **~8%** opacity fading to transparent.
- Motion: pure CSS `@keyframes` — slow position/scale drift, `animation: <name> 40s ease-in-out infinite alternate;` (offset the two blobs so they don't move in sync — e.g. B at `45s` or negative delay).
- Opacity ceiling: keep total added brightness subtle; the form panel `#1a1a2e` must stay clearly readable. No blur filters needed if radial stops are soft; if used, keep cheap.
- **`prefers-reduced-motion: reduce`** → disable the animation (glows stay static, no movement). Wrap keyframes usage in a media query guard.
- No JS animation libs. No new colors beyond `#6B4EFF` + transparent on the `#0d0d1a` base.

---

## Task 2 — Login glow **v2** (supersedes the v1 approach above)

**Status:** v2 direction from Winston 2026-06-16 — v1 (two ~8–12% drifting glows) is "TOO SUBTLE." New target: **"liquid glass, Apple style" + "abstract lines but not too much" + "more apparent."** Make it clearly visible but NOT busy/flashy.

**Files:** `src/components/Auth/LoginModal.tsx` (motion container + the split card at lines ~431–442) · keyframes in `src/app/globals.css` (append after `brandFadeUp`, ~line 161).

**Brand:** still LOCKED. Only `#6B4EFF` and its in-family violet shade `#9B6BFF` (already in this file as `PURPLE_LITE`) on the dark base `#0d0d1a` / card `#1a1a2e`. The frosted/sheen layers use **white-with-opacity only** (`rgba(255,255,255, ≤0.08)`) — this is an intentional neutral specular gloss for the "liquid glass" look, within the brand's existing white-with-opacity allowance, **not a new color**. No new fonts.

### Layer stack (back → front) — ALL behind the login card

Add ONE full-bleed motion container as the first child of the outer wrapper (the `position: fixed/relative` flex div at line ~417). Inside it, four stacked absolute layers. Render order in the DOM = paint order below.

> **CRITICAL — two `.tsx` edits frontend must make or this breaks:**
> 1. **The split card (line ~431) MUST get `position: "relative", zIndex: 1`.** A `position:absolute; zIndex:0` motion layer paints OVER a non-positioned sibling regardless of DOM order — without explicit card positioning the background covers the entire card. The motion container is `zIndex:0`, the card is `zIndex:1`.
> 2. **Every motion layer (and the container) MUST be `pointerEvents: "none"`.** In modal mode the outer wrapper has `onClick={handleClose}` (click-outside-to-dismiss). A full-bleed layer would swallow those clicks otherwise. The carousel + form stay interactive because they live inside the card at `zIndex:1`.

**Motion container:** `position:absolute; inset:0; zIndex:0; overflow:hidden; pointerEvents:none; borderRadius` matches nothing (it's full-bleed behind the centered card — it fills the whole wrapper, the dark base shows around the card). Works in both `asPage` (wrapper `position:relative`) and modal (`position:fixed`) modes.

---

**Layer 0 — Ambient glows (bumped, the "more apparent" base).** `position:absolute; inset:0; pointerEvents:none`. Three radial gradients (one element, comma-stacked `background`), bumped well up from v1:
- Glow A (purple, top-left): `radial-gradient(circle at 28% 26%, rgba(107,78,255,0.22) 0%, rgba(107,78,255,0.10) 30%, transparent 62%)`
- Glow B (purple, bottom-right): `radial-gradient(circle at 76% 74%, rgba(107,78,255,0.18) 0%, transparent 58%)`
- Glow C (violet depth, `#9B6BFF`): `radial-gradient(circle at 60% 45%, rgba(155,107,255,0.10) 0%, transparent 55%)`
- Motion: `animation: loginGlowDriftA 40s ease-in-out infinite alternate;` Put Glow B on a second element with `loginGlowDriftB 52s ease-in-out infinite alternate` (offset so they never move in sync). Keep drift gentle: ±4% translate + scale 1→1.08.

**Layer 1 — Frosted glass sheet (Apple depth).** `position:absolute; inset:0; pointerEvents:none`.
- `background: rgba(255,255,255,0.02);`
- `backdrop-filter: blur(7px); -webkit-backdrop-filter: blur(7px);` (Safari needs the prefix)
- Top specular edge: layer a `linear-gradient(180deg, rgba(255,255,255,0.05) 0%, transparent 40%)` on top of the tint.
- **Why this order:** the glass blurs ONLY the diffuse Layer-0 glows → soft refracted depth, the "liquid glass" feel — while the crisp lines (Layer 2) sit ABOVE it and stay sharp. (Putting glass above the lines is what made them subtle again — do not do that.)

**Layer 2 — Abstract flowing lines (the main new motif — "not too much").** `position:absolute; inset:0; pointerEvents:none`. Inline `<svg width="100%" height="100%" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" style={{display:"block"}}>` with **two `<g>` groups for parallax** — 4–6 thin curves total, generous spacing, contour/topographic feel (roughly parallel sweeping beziers, NOT a dense grid/mesh):
- Group A — 3 curves: `stroke="#6B4EFF" stroke-opacity="0.32" stroke-width="1.5" fill="none" stroke-linecap="round"`, group `filter: drop-shadow(0 0 6px rgba(107,78,255,0.5))` so they glow and read clearly. Animate the group: `animation: loginLinesA 36s ease-in-out infinite alternate;` (translate ±10px X / ±6px Y).
- Group B — 2 curves (the parallax depth set): `stroke="#9B6BFF" stroke-opacity="0.22" stroke-width="1" fill="none"`, `animation: loginLinesB 48s ease-in-out infinite alternate;` (smaller, slower drift, opposite direction).
- Starter path `d` strings (frontend may refine spacing — keep them well-separated, sweeping across the full canvas):
  - `M -40 180 C 160 80, 360 280, 560 170 S 900 120, 880 200`
  - `M -40 320 C 200 240, 380 420, 600 320 S 880 280, 880 350`
  - `M -40 460 C 180 400, 420 540, 620 460 S 880 430, 880 500`
  - (Group B, sparser) `M -40 120 C 240 60, 520 200, 880 90`  ·  `M -40 540 C 260 600, 560 460, 880 560`
- "Not too much" = these 5 curves max, no dense mesh, no fill, generous vertical gaps. Optional tasteful extra: a slow `stroke-dasharray`/`stroke-dashoffset` "draw flow" on Group A only (`loginLineFlow 30s linear infinite`, large dash like `dasharray: 600; dashoffset` animating 0→600) — keep it slow and only if it still reads calm. Skip if it looks busy.

**Layer 3 — Specular sheen sweep (the gloss).** `position:absolute; inset:0; pointerEvents:none`.
- `background: linear-gradient(115deg, transparent 38%, rgba(255,255,255,0.07) 50%, transparent 62%);`
- Sized wider than the container (`width:250%; left:-75%`) so the highlight band glides fully across and off-screen.
- Motion: `animation: loginSheen 22s ease-in-out infinite;` translateX from `-40%` → `40%` (with the easing giving a slow glide + gentle pause feel). Keep white ≤ 8% — subtle gloss, not a mirror.

**Optional card-edge gloss (additive, no opacity change to the card):** frontend MAY add a 1px inset top highlight on the split card via an extra `boxShadow` layer, e.g. append `, inset 0 1px 0 rgba(255,255,255,0.06)` to the existing card `boxShadow`. Gives the Apple glass top-edge catch. Card background stays opaque `#1a1a2e` — do NOT make the card translucent (protects form readability).

### Keyframes (append to `globals.css` after `brandFadeUp`)

```css
@keyframes loginGlowDriftA {
  from { transform: translate(-3%, -2%) scale(1); }
  to   { transform: translate(3%, 2%)  scale(1.08); }
}
@keyframes loginGlowDriftB {
  from { transform: translate(2%, 3%)  scale(1.06); }
  to   { transform: translate(-2%, -3%) scale(1); }
}
@keyframes loginLinesA {
  from { transform: translate(-10px, -6px); }
  to   { transform: translate(10px, 6px); }
}
@keyframes loginLinesB {
  from { transform: translate(8px, 5px); }
  to   { transform: translate(-8px, -5px); }
}
@keyframes loginSheen {
  0%   { transform: translateX(-40%); }
  50%  { transform: translateX(40%); }
  100% { transform: translateX(-40%); }
}
/* optional, Group A only */
@keyframes loginLineFlow {
  from { stroke-dashoffset: 600; }
  to   { stroke-dashoffset: 0; }
}
```

### Reduced-motion fallback (must stay visually rich, just static)

```css
@media (prefers-reduced-motion: reduce) {
  /* park every login-bg layer mid-animation; no movement */
  [data-login-bg] * { animation: none !important; }
}
```
Implementation: tag the motion container `data-login-bg`. With animation off, each layer holds its **authored static state**, which must already look rich: glows at full bumped opacity (set their transform to a pleasing mid-position like `translate(0,0) scale(1.04)` as the default), lines visible at their start `d` positions (drop-shadow glow stays — it's a filter, not motion), sheen parked faint at center (`transform: translateX(0)`, opacity unchanged ≤8%). No layer should disappear when motion is off.

### Brand / readability guardrails
- Colors: only `#6B4EFF` / `rgba(107,78,255,*)` and `#9B6BFF` / `rgba(155,107,255,*)`. White is `rgba(255,255,255, ≤0.08)` (neutral gloss, allowed). Base `#0d0d1a`, card `#1a1a2e`. No other hues, no new fonts.
- All motion is BEHIND the opaque `#1a1a2e` card → form labels/inputs/error text readability is unchanged. Verify contrast unaffected.
- Motion is slow (22–52s) and there are ≤5 lines + 3 soft glows → "more apparent" without "busy/flashy."
- `npx tsc --noEmit` must pass; no new deps.

### Mockup (text-only)
Centered login card, fully opaque, crisp. Around/behind it: a deep navy field breathing with two large soft purple glows (top-left, bottom-right) plus a faint violet bloom mid-right — clearly present, not faint. Over the glows, a thin frosted-glass haze gives the navy a glassy, refracted depth. Floating just above the glass, 4–5 elegant thin purple contour lines sweep horizontally across the full width with wide gaps between them, each faintly glowing, drifting at slightly different speeds (parallax). Every ~20s a soft diagonal light streak glides slowly across the whole field left-to-right and off the edge — the liquid-glass specular catch. Nothing moves fast; the card stays the solid, readable focal point.

---

## Task 3 — Deterministic abstract avatars per user

**Files:**
- `src/components/Auth/UserAvatar.tsx` (lines ~129-160) — the reusable component; replace the initial-`<span>` fallback with the generated avatar. This is the single source of truth.
- `src/app/agent/userCenter/page.tsx` (lines ~271-284) — 80px circle; reuse the generator.
- `src/components/Sidebar.tsx` (lines ~455-478) — currently a placeholder person SVG; reuse the generator.

**Approach (one):** Pure-frontend deterministic SVG identicon, abstract/geometric. Same user → same avatar, always.

**Specs:**
- **Seed:** `phone` (always present via cookie `szyqai_user_phone`); fallback `nickname`, then `"U"`. Hash the seed to an integer (simple deterministic string hash, e.g. djb2/FNV — no external lib).
- **Composition:** 2–3 layered soft geometric shapes/blobs (circles, rounded polygons, or organic blob paths) on the `#1a1a2e` card base, positioned/rotated/scaled from the hash. Identicon-style symmetry optional; keep it abstract and premium, not pixelated squares.
- **Color (on-brand variety):** curated palette of ~6 purple/violet/indigo tones derived around `#6B4EFF` (vary hue slightly ±, vary lightness) — e.g. `#6B4EFF`, `#8B6BFF`, `#5A3FE0`, `#4A2FB8`, `#7C5CFF`, `#3B1F8C`. Hash picks 2 of these per user for the shape fills/gradient. **Never leaves the purple family** — no greens/reds/etc.
- Render as inline SVG sized to the container (`width:100%;height:100%`), `borderRadius:50%`, `objectFit` not needed since it's SVG. Must scale cleanly to 36px (sidebar) and 80px (userCenter).
- If `avatarUrl` exists, keep showing the uploaded image (existing behavior) — generated avatar is the fallback ONLY.
- Deterministic + cheap: no randomness, no network. A small `generateAvatar(seed): SVGstring | ReactNode` helper, colocated with `UserAvatar` or a tiny `src/components/Auth/` helper, reused by all three call sites.

**QA notes:** verify same phone → identical avatar across sidebar + account page; verify two different phones → visibly different avatars; verify 36px and 80px both look clean; verify uploaded `avatarUrl` still overrides.
