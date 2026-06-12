# Polish QA Pass 2: enterprise-home-imagery
Date: 2026-06-09
Branch: polish/enterprise-home-imagery
Commit: d5242c4
Verdict: **BLOCKED (environment) — code review PASS, runtime verification not possible**

## TL;DR
The Pass-2 code changes look correct on static inspection and `npx tsc --noEmit`
passes clean. **However, runtime browser verification could not be completed**
because the already-running dev server (PID 66603) is stuck in a corrupted
Turbopack cache state — every route on `localhost:3000` returns a bare
`500 Internal Server Error` and the `.next/` directory has been wiped to two
empty subdirs while the process kept running.

Per QA rules I must not kill the pre-existing dev server, so I cannot recover it
from this seat. **Action for Winston**: kill PID 66603, `rm -rf .next`,
`npm run dev` again, then re-open `/` — at that point Pass 2 should render
correctly based on the code review below.

## Dev-server failure evidence (not a PR regression)
From the running dev server's stdout log:

```
✓ Ready in 628ms                                       ← startup OK
○ Compiling / ...
 GET / 200 in 13.9s                                    ← homepage rendered fine
 GET / 200 in 465ms
 GET / 200 in 302ms
○ Compiling /login ...
⨯ Error: ENOENT: no such file or directory, open
  '/Users/winstonsu/Desktop/szyqai/.next/dev/server/pages-manifest.json'
⨯ Error: Cannot find module '../chunks/ssr/[turbopack]_runtime.js'
Persisting failed: Another write batch or compaction is already active
Compaction failed: Another write batch or compaction is already active
```
Then a continuous loop of ENOENT on `build-manifest.json` for every subsequent
request. After this point every route — `/`, `/login`, `/pricing`, `/api/auth` —
returns plain-text `Internal Server Error`. The `.next/` directory currently
contains only `.next/` itself with `total 0`. This is a Turbopack
cache-corruption / dev-cache-wiped-mid-run issue, **not** anything introduced by
the Pass-2 commit. The new component code never even hit the compile pipeline.

## Pass 1 regression
Could not verify in browser (see above). Code-level: `Hero.tsx`,
`ProductShowcase.tsx` Studio/Video mockups still reference all four `v1-*.jpg`
assets and the files exist (verified `200` over curl). No edits to Pass-1
behaviour in this PR's diff (Pass-1 image refs untouched in `ProductShowcase`).

## SolutionsGrid (6 new card images)
**Static review: PASS.**
- `src/components/enterprise/shared/data.ts:261-322` — all 6 `SOLUTIONS` entries
  now carry an `image` field pointing at the correct `v2-solution-*.jpg`
  (shelf, video, cross-border, mcn, agency, dropship).
- `src/components/enterprise/SolutionsGrid.tsx:106-140` — when `card.image` is
  truthy the tile renders a wrapper at `aspectRatio: 16/9`, the `<img>` covers
  it, and the dark-fade gradient (`rgba(13,13,26,0) 40% → 0.6 80% → 0.95 100%`)
  is overlaid as an `aria-hidden` div. Spec match.
- All 6 image files exist at `public/enterprise/` (134-227 KB each, all served
  `200`).

## TrustSection (3 new avatars)
**Static review: PASS.**
- `data.ts:63-82` — all 3 testimonials now have `avatar` pointing at
  `v2-avatar-01/02/03.jpg`. Files exist (98-130 KB), all serve `200`.
- `TrustSection.tsx:207-221` — avatar rendered as 44×44, `borderRadius: 50%`,
  `border: 1px solid rgba(107,78,255,0.32)`, purple box-shadow,
  `objectFit: cover`, `flexShrink: 0`. Spec match.
- Falls back gracefully if `avatar` missing (conditional render).

## DetailMockup 图文托管 swap
**Static review: PASS.**
- `ProductShowcase.tsx:756-768` — in the default (`!isVideo && !isSeed`) branch
  (which is the default 图文托管 tab) the SVG silhouette has been replaced with
  `<img src="/enterprise/v2-detail-garment.jpg" ...>` absolutely positioned
  inset-0, `objectFit: cover`. The "原图" caption at `:782` still renders below.
  Spec match.
- Asset exists (127 KB, serves `200`).
- 视频托管 still shows REC play button; 种草配套 still shows the 4-cell grid
  — those branches are untouched.

## Mobile
Not run in browser. SolutionsGrid's `<style>` block at lines 75-82 still
collapses to 2-up at ≤880px and 1-up at ≤600px; image wrapper keeps 16:9
aspect at every breakpoint because `aspectRatio` is set on the parent rather
than the image. Avatars are fixed 44×44 so they stay circular regardless of
viewport. No mobile-specific regression visible in the diff.

## Network / console
Not verifiable while server is 500ing. Static asset check:
all 11 v2-*.jpg files serve `200` directly from `/public/`:
```
curl localhost:3000/enterprise/v2-solution-shelf.jpg        → 200
curl localhost:3000/enterprise/v2-solution-video.jpg        → 200
curl localhost:3000/enterprise/v2-solution-cross-border.jpg → 200
curl localhost:3000/enterprise/v2-solution-mcn.jpg          → 200
curl localhost:3000/enterprise/v2-solution-agency.jpg       → 200
curl localhost:3000/enterprise/v2-solution-dropship.jpg     → 200
curl localhost:3000/enterprise/v2-avatar-01.jpg             → 200
curl localhost:3000/enterprise/v2-avatar-02.jpg             → 200
curl localhost:3000/enterprise/v2-avatar-03.jpg             → 200
curl localhost:3000/enterprise/v2-detail-garment.jpg        → 200
curl localhost:3000/enterprise/v2-final-cta-accent.jpg      → 200
```
(Note `v2-final-cta-accent.jpg` exists in `public/` but I did not find any
`<img>` reference for it in the current branch — possibly intentional reserve
for a later pass, possibly an orphan asset. Flagging as 🟢 minor.)

`npx tsc --noEmit` — **clean, exit 0**.

## Issues Found

### 🔴 Critical (environment, not code)
1. **Dev server PID 66603 is stuck returning 500 on all routes** — Turbopack
   cache corruption / `.next` wiped mid-run. Blocks all live verification.
   - Owner: Winston (I'm forbidden to kill pre-existing dev server)
   - Fix: `kill 66603 && rm -rf /Users/winstonsu/Desktop/szyqai/.next && npm run dev`

### 🟢 Minor
1. **`public/enterprise/v2-final-cta-accent.jpg` appears orphaned** — file shipped
   on the branch but I can't find any `<img src=...v2-final-cta-accent...>`
   reference in `src/`. May be intentional for a future pass; flagging so it's
   not lost.
   - Owner: @graphic-designer / @frontend-dev to confirm

## Recommendation
- [ ] Ready to merge
- [x] **Restart dev server first**, then re-run Pass 2 verification (~2 min)
- [ ] Send back to devs (code looks correct, no fixes required from devs)
- [ ] Escalate to Winston (escalating to restart server, not to reject the PR)

If a clean `npm run dev` renders `/` and the screenshots match the spec
(6 SolutionsGrid cards with photos + dark-fade, 3 TestimonialCards with circular
purple-bordered avatars, DetailMockup 图文托管 default tab showing the garment
image), this PR is **PASS** and ready to merge.

## Screenshots
- `v2-fullpage.jpeg` — captured but shows only "Internal Server Error" text
  due to dev-server failure. Not useful as evidence of Pass-2 visuals; included
  as evidence of the server failure.
