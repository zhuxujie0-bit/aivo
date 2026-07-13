# Geoveris Minimal Product UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the selected third visual direction with a sparse hero, one AI visibility data layer, and reduced supporting copy.

**Architecture:** Keep the existing self-contained static page and its canvas animation, pricing links, and accessibility fallbacks. Replace the hero DOM and supporting section structure in place, then render and compare at matching desktop and mobile viewports.

**Tech Stack:** Semantic HTML, responsive CSS, vanilla JavaScript canvas, Remix Icon, Node test runner.

## Global Constraints

- Preserve all six approved dashboard login links and exact annual package prices.
- Keep the porcelain-white, signal-blue, and teal visual tokens.
- Use the supplied Geoveris logo asset; do not redraw it.
- Keep `prefers-reduced-motion`, mobile navigation, keyboard focus, and no-horizontal-overflow behavior.

---

### Task 1: Lock the reduced information architecture

**Files:**
- Modify: `tests/geoveris-light-ui.test.mjs`

- [x] Add failing tests for the selected hero copy, one visibility panel, three-link navigation, compact progress band, and three application scenarios.
- [x] Run `node --test tests/geoveris-light-ui.test.mjs` and confirm the new assertions fail against the current dense layout.

### Task 2: Implement the selected desktop and mobile design

**Files:**
- Modify: `public/chenyu-geo.html`

- [x] Replace the four floating hero cards with one semantic AI visibility panel and canvas chart.
- [x] Reduce the navigation, hero actions, progress band, capabilities, and application scenarios to the approved copy.
- [x] Preserve pricing, external login actions, footer actions, and canvas accessibility fallbacks.
- [x] Run the focused and full tests until all pass.

### Task 2.1: Integrate the visibility surface into the coordinate field

**Files:**
- Modify: `tests/geoveris-light-ui.test.mjs`
- Modify: `public/chenyu-geo.html`

- [x] Add a failing regression test that rejects a full white shell, enclosing border, and large shadow on `.visibility-panel`.
- [x] Replace the shell styling with a transparent layout container and localized translucent chart treatment.
- [x] Verify the focused tests and full build remain green.

### Task 2.2: Separate the ambient route from the product chart

**Files:**
- Modify: `tests/geoveris-light-ui.test.mjs`
- Modify: `public/chenyu-geo.html`

- [x] Add a failing regression test that places the ambient canvas outside the right product stage and constrains it to the left hero region.
- [x] Move the ambient canvas to the hero background, size drawing from the canvas bounds, and add desktop/mobile clipping rules.
- [x] Verify both animations remain independent and the full test suite passes.

### Task 2.3: Unify the hero as a split spatial system

**Files:**
- Modify: `tests/geoveris-light-ui.test.mjs`
- Modify: `public/chenyu-geo.html`

- [x] Add a failing regression test for the left ambient plane, right data plane, single divider, and mobile animation simplification.
- [x] Add the full-height right data plane and remove nested translucent fills from metrics and chart.
- [x] Reduce the left route to one low-contrast moving pulse, remove fixed nodes, and disable it below 940px.
- [x] Re-run focused tests, full suite, build, and visual comparison.

### Task 2.4: Move the product visualization beside the compact capability grid

**Files:**
- Modify: `tests/geoveris-light-ui.test.mjs`
- Modify: `public/chenyu-geo.html`

- [x] Add failing regression tests that remove the visibility panel from the hero and place it in the core-capabilities section.
- [x] Reflow the six capabilities into a compact two-column left grid and place the existing AI visibility surface in the right column.
- [x] Move the ambient coordinate field to the right side of the hero and remove the stale white data plane.
- [x] Give the hero canvas and visibility chart independent intersection and reduced-motion lifecycles.
- [ ] Re-run focused tests, full suite, build, and visual comparison.

### Task 3: Verify visual fidelity and interaction quality

**Files:**
- Modify: `design-qa.md`

- [ ] Start the local preview and capture desktop and mobile screenshots.
- [ ] Compare the source mockup and implementation in one visual artifact.
- [ ] Fix all P0/P1/P2 differences and record the comparison history.
- [ ] Run `npm test`, `npx tsc --noEmit`, `npm run build`, and an independent code review before handoff.
