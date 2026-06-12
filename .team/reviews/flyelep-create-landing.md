# Code Review: Flyelep 创意 landing replica
Date: 2026-06-11
Branch: feat/flyelep-inspiration-replica
Diff: $(git merge-base HEAD main)...HEAD — scoped to the create-landing files
Files reviewed: src/app/agent/create/page.tsx, src/components/create/CreateHero.tsx,
CreateComposer.tsx, AIToolGallery.tsx, MasonryShowcase.tsx, src/components/Sidebar.tsx (创意 link)

## Verdict
CHANGES REQUESTED — the 生成 CTA writes a handoff payload that the destination page never reads,
so the composed prompt + mode are silently dropped on navigation. One real functional break;
the rest are quality nits.

## Skills run
- /code-review (high effort): correctness + reuse/simplification/efficiency pass on the diff.
  (Finder fan-out ran inline — no Agent/Task tool in this environment — but all four components
  and both nav/consumer sides were read in full.)
- /security-review: n/a — no API routes, middleware, auth, payments, or file I/O in these files.
  (Note: `/agent` is already in PROTECTED_PREFIXES, so the new `/agent/create` page is auth-guarded —
  no unprotected-route leak. The file `<input>` pickers are inert UI props with no upload handler.)

## Findings

### 🔴 Blocking (must fix before QA)

1. **生成 handoff is a dead write — prompt + mode never consumed by the workspace** —
   `src/app/agent/create/page.tsx:19-25`
   - `handleGenerate` does `sessionStorage.setItem("szyqai_pending_generation", …)` and
     `router.push("/agent/inspiration?from=create&mode=…&prompt=…")`. But the destination
     (`src/app/agent/inspiration/page.tsx:657-671`) only reads `?project=` from the URL and
     **never** reads `szyqai_pending_generation`, `?from`, `?mode`, or `?prompt`
     (verified: `grep szyqai_pending_generation src/` returns only the writer).
   - Result: user composes a brief, picks image/video, sets platform/ratio, clicks 生成 →
     lands on the workspace with an **empty** composer. The page's own header comment
     ("生成 jumps to the workspace, carrying the prompt + params") does not hold. The primary
     CTA of the whole landing page is non-functional end-to-end.
   - Suggested fix (api-dev/frontend-dev): in inspiration `page.tsx`, on mount read
     `szyqai_pending_generation` (and/or the `?prompt`/`?mode` params), seed the editor + mode,
     then `sessionStorage.removeItem(...)`. Until that consumer exists, this branch can't ship
     the advertised flow.
   - Owner: @frontend-dev (workspace consumer) — coordinate the key/param contract with @api-dev.

### 🟡 Should fix

2. **`ecomType` goes stale / invalid when mode toggles** — `CreateComposer.tsx:190, 205-206, 442` —
   `ecomType` is initialized once from `mode` and never re-synced. Toggling image→video leaves
   `ecomType="跨境设计"` while the 跨境/国际 Segment now offers `['国际电商','国内电商']`. The Segment
   compares `o === value`, so **no** option highlights (orphaned selection), and the stale/invalid
   value is what `handleGenerate` ships in the payload (`ecomType`). Fix: reset `ecomType` to
   `crossLabel` in an effect on `mode` change, or derive it. Owner: @frontend-dev.

3. **Dead `empty` state forces a full composer re-render on every keystroke** —
   `CreateComposer.tsx:183, 377` — `const [empty, setEmpty] = useState(true)` is never read in render
   (the placeholder is driven entirely by the CSS `.cc-editor:empty:before` rule at line 328).
   `onInput` calls `setEmpty(...)` on each character, re-rendering the whole component (every pill +
   open panel subtree) for no visible effect. Remove the state and the `onInput` handler (or keep
   `onInput` only if you later need the value). Owner: @frontend-dev.

### 🟢 Nice to have / nits

4. **Mode-tab emoji are presentational but inside the accessible name** — `CreateHero.tsx:206-217` —
   the 🦄/🎬 glyphs sit in a non-`aria-hidden` span next to the label; SRs read "🦄 图片创作". Minor;
   the parent button already has the text label. Consider `aria-hidden` on the emoji span (the rainbow
   stars and hero decoration are already correctly `aria-hidden`).

5. **contentEditable composer has no textbox semantics** — `CreateComposer.tsx:371-383` — the
   editor is a bare `contentEditable` div with no `role="textbox"` / `aria-label` / `aria-multiline`.
   Keyboard users get no announced label. Not a regression (matches Flyelep), but a cheap a11y win.

6. **`AIToolGallery` injects a fixed-`id` `<style>` per instance** — `AIToolGallery.tsx:95-121` —
   `id="ai-tool-gallery-styles"` would duplicate the id if the component ever mounts twice. Single
   instance today, so harmless; note for reuse. (`CreateHero`/`CreateComposer`/`MasonryShowcase`
   inject `<style>` without ids — fine.)

7. **Brand-palette note (NOT a defect — authorized):** the measured Flyelep tokens used here —
   card `rgb(24,24,27)` (AIToolGallery), panel `rgb(29,29,32)` (CreateComposer), composer
   `rgba(72,72,80,.3)`, red `#ff4d4f`/`#ff3b30` "New"/badge, and the `#ff5e8a→#ffb347` promo bar —
   sit outside the locked ENGINTEL palette but are AUTHORIZED by the design spec
   `.team/design-specs/flyelep-create-landing.md` for this intentional 1:1 competitor replica.
   Flagging for the record only; reviewer is NOT blocking on palette drift here.

## Out-of-scope observation
The merge-base diff for this branch also carries large unrelated changes (inspiration/page.tsx
+2700, asset/page.tsx, several API routes, Sidebar auth swap, new lib files). Those are NOT part of
the create-landing task and were not reviewed here. If they are meant to ride this branch, they need
their own review pass before merge. Recommend confirming branch scope with Winston.

## Checks
- [x] tsc --noEmit passes (verified clean on branch)
- [x] New protected routes registered in middleware.ts (n/a — page route under already-guarded `/agent`)
- [x] No new colors/fonts outside brand lock — palette drift is spec-authorized (see #7); font is Noto Sans SC throughout
- [x] No needless duplication of existing helpers (one dead-state nit, #3)
- [ ] Handoff to workspace works end-to-end — FAILS (see 🔴 #1)
- [x] All referenced public/ assets exist (20/20 verified present)
- [x] Listener cleanup correct — CreateComposer mousedown/keydown effect removes both on cleanup;
      deps `[openPanel, faceModal]` correct; modal/dropdown `stopPropagation` on `onMouseDown` matches
      the document `mousedown` listener (no first-click-closes bug)
