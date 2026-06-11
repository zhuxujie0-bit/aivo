# ENGINTEL — Task Backlog

This is the source of truth for the agent team. Each task is tagged:

- `[auto]` — agent ships directly to a polish branch, no plan-approval needed (diff <30 lines, no API, no env vars)
- `[approve]` — agent posts plan, you approve, agent ships to a feature branch + PR
- `[plan]` — bigger work, agent must propose plan + alternatives first
- `[blocked]` — waiting on a decision from Winston

Assigned agent shown in `[brackets]`. `[team: all]` = full `/team-build`.

---

## P0 — bugs blocking real users

- [blocked] [api-dev] **Fix Vercel timeout** — Hobby plan caps function execution at 60s. Decision needed: (1) upgrade to Pro $20/mo, (2) lower default `imageQuality` from "high" to "medium" in `src/app/agent/inspiration/page.tsx` ~line 340, (3) both. Until decided, api-dev defaults new routes to "medium".
- [approve] [frontend-dev] Mobile demo image gaps on iPhone Safari — some `public/tool-demos/*.jpg` not loading on iOS 17. Verify file paths + image format compatibility.

## P1 — coming-soon AI tools (one per week)

Build out the 4 placeholders currently labeled "即将上线" on the landing page tools section. Each is a full `/team-build`.

- [approve] [team: all] **Build 图片翻译 (image translate)** — upload image with text → OCR + translate → re-render with translated text in same style. fal.ai has a tool for this; api-dev researches first.
- [approve] [team: all] **Build 智能延展 (smart extend / outpaint)** — upload image → extend canvas in chosen direction → fal.ai outpaint endpoint. Frontend needs a directional toggle UI.
- [approve] [team: all] **Build 商品替换 (product swap)** — upload scene image + product image → swap product in scene → fal.ai inpaint + reference.
- [approve] [team: all] **Build 局部重绘 (inpaint)** — upload image → user paints mask → describe new content → fal.ai inpaint with mask.

## P2 — polish (logged-in experience feels premium)

These go through `/team-polish`. Designer writes briefs, frontend implements as additive layers.

- [approve] [api-dev] **抠图精修 (cutout refinement)** — current pipeline: vision-named subject → EVF-SAM mask → median(3) → alpha composite → tight trim → source-scale placement (commits 5fd35cb…f00e571). Remaining polish: keep-largest-connected-region (root out stray mask islands), soft matting edges, interior holes (e.g. 透明杯盖/把手内圈), per-click subject override UI.

- [auto] [frontend-dev] Normalize button radii across landing page (some are 8px, some 12px — pick one)
- [auto] [frontend-dev] Hover states on agent sidebar — missing on `/agent/aiTool` nav
- [approve] [team: polish] Premium loading shimmer for generation queue (replace plain percentage)
- [approve] [team: polish] Subtle gradient overlay on cards in `/agent/inspiration` grid
- [approve] [team: polish] Page-transition motion when switching between agent pages
- [approve] [team: polish] Premium empty state for "no generations yet" on inspiration page
- [auto] [frontend-dev] Sidebar collapse animation feels janky — adjust easing curve
- [auto] [frontend-dev] Logout pill micro-interaction on click (small scale + glow)

## P3 — content elevation

Graphic Designer generates new demo assets via fal.ai. NEVER overwrites existing files — saves as `v2-*` variants for Winston to A/B before swapping.

- [approve] [graphic-designer] Generate 3 premium hero photos for landing page (1440px wide, ENGINTEL palette context)
- [approve] [graphic-designer] Generate 4 new tool-demo photos at higher quality (replace the current `cutout.jpg`, `scene.jpg`, `upscale.jpg`, `recolor.jpg`)
- [approve] [graphic-designer] Source/generate 30-second premium demo video for landing hero (silent, MP4, <2MB)
- [approve] [graphic-designer] Generate platform-logo treatments for the 4 brand cycle slots on mobile cards

## P4 — production readiness

- [plan] [api-dev] Auth hardening — current single-cookie password is fine for demo but not paying users. Plan: switch to email magic-link via Supabase Auth?
- [plan] [api-dev] Analytics — wire up Vercel Analytics + simple event tracking (generation started, generation completed, user upgraded)
- [plan] [team: all] Payment integration — Stripe Checkout for credit purchases (after auth is hardened)
- [plan] [team: all] Internationalization — current copy is mostly Chinese. Add proper `en` locale switch (some pages already partially handle `ecomType === "international"`).

## Done

(Items move here once merged to `main`. Initial state is empty.)
