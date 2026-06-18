# Code Review: Mobile homepage / footer links / product rename

Date: 2026-06-18
Branch: polish/mobile-homepage-footer-products
Diff: main...working-tree — 4 modified + 2 new files (+228/-22)

- `src/components/enterprise/Hero.tsx` (mobile mockup reflow)
- `src/components/enterprise/Footer.tsx` (real hrefs via `<Link>`)
- `src/components/enterprise/shared/data.ts` (footer cols reshaped; product rename)
- `src/components/DocPage.tsx` (optional `backHref` prop)
- `src/app/p/[slug]/page.tsx` (NEW public route)
- `src/lib/marketing-pages.ts` (NEW content dictionary)

## Verdict

**PASS** — No blocking issues. One non-blocking robustness fix recommended (prototype-key 404 hygiene). Routing/auth, brand lock, desktop-identical claim, backward-compat, and reuse all verified. Safe to proceed to QA; 🟡 can land before or after QA.

## Skills run

- /code-review (high effort): no correctness bugs survived verification. All Hero.tsx changes are className additions + mobile-scoped `@media` blocks; footer/data/DocPage changes are type-safe and backward compatible.
- /security-review (changed-files scope): thin surface (no DB/exec/file-I/O/secrets/user-URL fetch). One Low/Medium finding — prototype-chain slug keys bypass the `notFound()` guard and 500 instead of 404. New `/p/*` route correctly public (not in `PROTECTED_PREFIXES`).

## Verified (task checklist)

- **Routing/auth (highest priority) — PASS**
  - `/p/[slug]` is PUBLIC and outside `/agent`. `src/proxy.ts:5` `PROTECTED_PREFIXES` does NOT include `/p` — confirmed it is not gated. Matcher (`src/proxy.ts:64`) excludes only `_next`/`favicon`/`login`, so `/p/*` passes through unauthenticated as intended.
  - Every footer href resolves to a real destination:
    - `/p/*` slugs used: about, careers, press, contact, insights, support, status, terms, privacy, compliance — all 10 exist in `MARKETING_PAGES` (exact 1:1 match, no orphans, no missing).
    - `/#services` → `ProductShowcase` (`id="services"`) is rendered in `src/app/EnterpriseHome.tsx:27`. Reachable.
    - `/#trust` → `TrustSection` (`id="trust"`) is rendered in `EnterpriseHome.tsx:30`. Reachable.
    - Dev's `#cases` reasoning VERIFIED: `CaseStudies.tsx` (`id="cases"`) exists in the repo but is NOT imported/rendered in `EnterpriseHome.tsx`, so `客户案例` correctly points to `/#trust` instead of a dead anchor.
  - No remaining `href="#"` — `Footer.tsx` now renders every link via Next `<Link href={l.href}>`.
- **Brand lock — PASS.** No new colors, gradients, or fonts anywhere in the diff. Hero mobile CSS only changes sizes/positions/visibility; new files contain no color/font tokens.
- **Desktop-identical (Hero.tsx) — PASS.** Spot-checked every hunk: only className additions and `@media (max-width:640px/480px)` blocks. No desktop (non-`@media`) inline-style VALUE changed. The one structural change — wrapping `topLeft`/`topRight` in `<div className="mockup-header">` — is inert on desktop: the wrapper carries no inline style, `.mockup-header` rules are 640px-scoped, and both children remain `position:absolute` resolving against the `position:relative` MockupFrame (not the static wrapper), so their `top:22` offsets are unchanged.
- **DocPage backHref — PASS.** Defaults to the prior hardcoded `"/agent/asset"`; existing in-app callers are byte-identical. Public route passes `backHref="/"`.
- **Reuse over duplication — PASS.** New `/p/[slug]` page reuses `DocPage` + `DocSection` rather than re-implementing a shell. Good altitude.
- **tsc --noEmit — PASS.** Only the 4 known pre-existing `pg`-type errors (`admin-data.ts`, `pg.ts`, `spokesperson-jobs.ts`). Zero new errors from this diff.

## Findings

### 🔴 Blocking (must fix before QA)
None.

### 🟡 Should fix
1. **Prototype-chain slug keys 500 instead of 404** — `src/lib/marketing-pages.ts:212-214` — `getMarketingPage()` does a bare `MARKETING_PAGES[slug]`. Inherited keys (`__proto__`, `constructor`, `toString`, `valueOf`, `hasOwnProperty`, …) resolve via the prototype chain to truthy values, so `page.tsx:35-36` `if (!page) notFound()` does NOT fire; the truthy-but-malformed object then throws on `undefined` — in BOTH `generateMetadata` (`page.tsx:25`, `page.sections[0]?.body`) and the render path (`page.tsx:40`, `page.sections.map()`) — so the public route returns a 500 rather than a clean 404. With `dynamicParams` default-on, `/p/__proto__` reaches this path. Impact is hygiene/availability only — no data exposure (prod Next hides the stack). Both call sites route through `getMarketingPage`, so the single accessor fix below covers both — patch the accessor, not the render site locally. Fix: gate on own-property —
   ```ts
   export function getMarketingPage(slug: string): MarketingPage | undefined {
     return Object.prototype.hasOwnProperty.call(MARKETING_PAGES, slug)
       ? MARKETING_PAGES[slug]
       : undefined;
   }
   ```
   (or define `MARKETING_PAGES` with `Object.create(null)`).
   - Owner: @frontend-dev (branch owner; file lives in `src/lib`)

### 🟢 Nice to have / nits
1. **Two product links share one anchor** — `src/components/enterprise/shared/data.ts` — both `Geoveris` and `Synapi` point to `/#services`. Intentional and not a dead link, but the two footer entries scroll to the same place; if distinct anchors are wanted later, `ProductShowcase` would need per-product ids. No action required.

## Checks

- [x] tsc --noEmit passes (only 4 known pre-existing `pg` errors; no new)
- [x] New route correctly PUBLIC — `/p/*` intentionally NOT in `PROTECTED_PREFIXES`
- [x] No new colors/fonts outside brand lock
- [x] No needless duplication — new page reuses DocPage/DocSection
- [x] Edits to shipped files don't break existing callers (DocPage backHref default-compatible; Footer/data.ts type-aligned)
- [x] All footer hrefs reachable (10 `/p/*` slugs exist; `#services`/`#trust` rendered; `#cases` correctly avoided)
