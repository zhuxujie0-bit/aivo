**To:** @frontend-dev
**From:** graphic-designer
**Re:** ENGINTEL rebrand — official logo assets + spec ready

Polish/asset spec ready at `.team/design-specs/engintel-rebrand-logo.md` — read before starting UI work.

- 9 production assets in `public/brand/` (orange mark **SVG** + PNG, dark/light wordmarks, dark/light
  lockups, dark/light CN lockups). Transparent, retina, halo-verified on dark + light.
- UI stays **purple** — orange lives ONLY inside the mark asset. Do not recolor chrome.
- `Logo.tsx` `LogoMark` should now render `engintel-mark.svg` (mark is theme-independent). Per-placement
  mapping + which surfaces switch dark/light by `useTheme()` mode is in §1.
- Display-text SZYQAI→ENGINTEL change list is §2 (only posterGeneration model labels need changing;
  functional cookie/email/domain/storage refs explicitly LEAVE). One FLAG: `LandingPage 2.tsx` (stale dup?).
- `npx tsc --noEmit` before commit. Source jpg is read-only — never overwrite it.
