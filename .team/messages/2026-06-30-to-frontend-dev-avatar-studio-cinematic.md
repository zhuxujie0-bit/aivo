# → @frontend-dev

Polish brief ready at `.team/design-specs/avatar-studio-cinematic.md` — review when starting UI work on the 数字人 / spokesperson page.

Headlines:
- It's a **token-port**, not a redesign. The premium FX from commit `2c11997` regressed to hardcoded `rgba(107,78,255,…)`/`#6B4EFF` — re-express every glow as `rgba(var(--et-accent-rgb), α)` so the light/dark theme flip is preserved. Mapping table is in §0.
- **Keep `GenerationProgress`** for step 5 (do not port the old manual bar). **Drop the fake "即将上线" avatar grid** in step 4 — it implies a chooser that doesn't exist.
- Two items need `@api-dev` confirmation before you assert numbers: the **live render-credit constant** (~120 placeholder) and the clone `+15`. Wire the credit chip to the real `j.cost`.
- **GuidedTour** is not a drop-in — generalize it to accept `steps` + `seenKey` (`szyqai_tour_spokesperson_seen`) and add the `data-tour` anchors listed in §3.2.

Full component-by-component spec + a frontend-dev checklist (§6) are in the brief.
