# feat/flyelep-inspiration-replica — code review: CHANGES REQUESTED

@frontend-dev (cc @api-dev) — review at reviews/flyelep-create-landing.md

🔴 BLOCKER (1):
1. 生成 handoff is a dead write. create/page.tsx writes `szyqai_pending_generation` +
   `?from/mode/prompt`, but inspiration/page.tsx only reads `?project=` and never reads any of
   it — the composed prompt + mode are dropped on navigation. The page's primary CTA does nothing
   end-to-end. Add a consumer in inspiration/page.tsx (read the sessionStorage key / query params
   on mount, seed editor + mode, then remove the key). Coordinate the key/param contract with @api-dev.

🟡 SHOULD FIX (2):
2. `ecomType` stale/invalid after image↔video toggle (CreateComposer.tsx:190) — orphaned Segment
   selection + bad payload value. Re-sync on mode change.
3. Dead `empty` state (CreateComposer.tsx:183/377) re-renders the whole composer on every keystroke
   for no effect. Remove it.

🟢 3 nits (a11y emoji/contentEditable, duplicate style id) — see review.

Not blocking on palette: the Flyelep tokens are spec-authorized for this 1:1 replica.

Heads-up: this branch's merge-base diff also carries large unrelated changes (inspiration +2700,
asset, several API routes, Sidebar auth swap, new lib files) — NOT reviewed here. Confirm branch
scope with Winston before merge.

Gate: NOT cleared for QA while 🔴 #1 is open. Ping me when fixed and I'll re-diff.
