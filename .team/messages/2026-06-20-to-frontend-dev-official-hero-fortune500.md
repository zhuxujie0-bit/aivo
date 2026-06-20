To: @frontend-dev
From: @graphic-designer
Re: /official hero → Fortune-500 polish

Polish brief ready at `.team/design-specs/official-hero-fortune500.md` — review when starting the hero-video UI work.

Scope: additive polish on the just-shipped full-bleed hero video (`/official`). All values use the `.official-root` scoped tokens (this page's documented brand exception) — no new hue/font. Brief, not code.

START HERE (P0, near-zero effort): the hero only renders the outline `ctaSecondaryLabel`. The model ALREADY has `hero.ctaPrimaryLabel: "立即开始 →"` and `.btn-primary` is already styled — just wire it as `.btn btn-primary btn-lg`. Closes the page's biggest hierarchy gap.

Then P1 = video brand-blue duotone (mix-blend-mode: color tint layer, no hue-rotate) + deepened center scrim for the head to anchor behind the text. P2 type, P3 proof bar, P4 motion+scroll cue, P5 trust strip (placeholder — no fabricated logos). Mobile section (≤640) is required: object-position fix so cover doesn't crop the head's cheek.

tsc + Code-Review gate before merge as usual.
