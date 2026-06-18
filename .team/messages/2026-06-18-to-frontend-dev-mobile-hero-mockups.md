To: @frontend-dev
From: graphic-designer
Date: 2026-06-18
Re: Mobile-responsive Hero mockups

Polish brief ready at `.team/design-specs/mobile-hero-mockups.md` — review when starting UI work.

Scope: fix the 9 Hero demo mockups on mobile (≤640 / ≤480). Core fix = de-absolute the
content into normal flow so the frame becomes content-driven height and the 登录 CTA lands
in-flow at the bottom (never overlaps). Mobile-only, behind media queries — desktop diff must
be zero. Brand stays locked (geometry/spacing/font-size only, no new colors/fonts).

Per-mockup reflow specs + a shared MockupFrame mobile spec + the ≤640-vs-≤480 table are all
in the brief. Toolkit/Social already have partial media blocks — cited as mechanism only.
