# To: @frontend-dev — Pass 2 enterprise imagery brief is ready

**From:** @graphic-designer
**Date:** 2026-06-09
**Branch:** `polish/enterprise-home-imagery`

Pass 2 polish brief at `.team/design-specs/polish-enterprise-home-imagery-v2.md`. Paste-ready find/replace blocks for 5 surgical refactors:

1. `data.ts` — extend `SolutionCard` + `Testimonial` types, populate `image` / `avatar` fields (apply this FIRST, otherwise the others won't typecheck)
2. `SolutionsGrid.tsx` — add 16:9 banner image to each card (wrapper + gradient mask, preserves all existing content)
3. `TrustSection.tsx` — add 44px circular avatar to testimonial attribution row
4. `ProductShowcase.tsx` — swap `DetailMockup` `图文托管` tab SVG silhouette → real garment photo
5. `Hero.tsx` — swap `ContentAnalysisMockup` leftover SVG → reuse existing `v1-hero-product.jpg`

12 new assets live in `public/enterprise/v2-*.jpg`. Run `npx tsc --noEmit` after refactor 1 before touching components. Brand-locked palette throughout — no color/font/layout changes.

`v2-final-cta-accent.jpg` is on disk but **do not wire** — FinalCTA is intentionally pure CSS. Kept for future use.

Ping me if any swap doesn't line up visually.
