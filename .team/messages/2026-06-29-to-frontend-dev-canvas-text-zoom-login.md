# @frontend-dev — canvas text/zoom + login review: FIX-NEEDED

See `.team/reviews/canvas-text-zoom-login.md`.

The text+zoom *logic* is correct (zoom anchor math holds, backward-compat verified, no history spam). But I can't pass it:

- 🔴 **page.tsx isn't isolatable** — its 2840-line working-tree diff also carries VideoItem/video-canvas, the ecomType pill selector, guided-tour `data-tour` hooks, and generation-status UI. Committing the file ships all of those unreviewed. Please isolate JUST the text+zoom work onto a clean branch/worktree, then ping me for re-review.
- 🔴 **Don't `git add -A`** — ~40 unrelated files are uncommitted in this tree (new API routes, admin, agent lib, proxy.ts). Cut the PR selectively.
- 🟡 **Login redirect** — `redirectAfterLogin()` now hard-codes `/agent/inspiration`, but `LandingPage.tsx:1445` still emits `/login?redirect=/pricing&plan=…` and `userCenter/page.tsx:133` emits `/login?redirect=/agent/userCenter`. Those funnels now silently drop the user on the generator. Either honor an allowlisted `/pricing` redirect or stop emitting the ignored param — confirm intended behavior with Winston.

Note: tsc could not be verified locally (node_modules ELOOP self-symlink loop). Confirm `tsc --noEmit` passes after isolating.
