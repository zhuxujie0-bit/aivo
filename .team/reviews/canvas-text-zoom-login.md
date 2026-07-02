# Code Review: Canvas rich-text + zoom rework, Login redirect

Date: 2026-06-29
Branch: polish/avatar-studio-premium (UNCOMMITTED working tree vs HEAD)
Scope reviewed: `src/app/agent/inspiration/page.tsx` (canvas text + zoom), `src/components/Auth/LoginModal.tsx` (redirect + invite + send-code)

## Verdict
**FIX-NEEDED** — the *specific* text/zoom/login logic I was asked to review is sound (no 🔴 in that code), but it cannot pass the gate as-is because the page.tsx diff is not isolatable:
1. 🔴 `page.tsx` (2840-line working-tree diff) bundles **4–5 unrelated, unreviewed features** alongside the canvas text+zoom work — it cannot be greenlit as a "text+zoom" change.
2. 🔴 The wider working tree adds ~40 more unrelated uncommitted files (new paid API routes, admin, agent loop, lib).
3. 🟡 The login change silently breaks the `/pricing?plan=` and `/agent/userCenter` redirect-back funnels.

`LoginModal.tsx` IS cleanly isolatable (every hunk is login-flow) and passes pending the 🟡 funnel decision. `page.tsx` is NOT — the canvas work must be separated out before it can pass.

## Skills run
Both `/code-review` and `/security-review` operate on the *whole working-tree diff* — which is ~40 unrelated files (see 🔴#2). Running them as-is would review dozens of out-of-scope features and bury the findings for the two files I was asked to gate, so I performed the review **manually, scoped to the two files** (full `git diff HEAD` of each + in-context file read). This is the correct call given the tree state; the automated passes should be re-run once the canvas work is isolated onto its own branch.
- /code-review (manual, scoped): no correctness bug in zoom math, rich-text rendering, or event handling. Findings below.
- /security-review (manual, scoped): the only auth-relevant change is `redirectAfterLogin()`. It *removes* `redirect`-param honoring → strictly *reduces* open-redirect surface (the old code already guarded with `startsWith("/")`). No new vulnerability. Invite-code prefill is a plain value forwarded to `/api/sms/verify` (server-validated). No new API route / middleware change in the two scoped files → cost-leak backstop n/a. (Auth gate now lives in `src/proxy.ts`, not `src/middleware.ts`; CLAUDE.md is stale.)

## Findings

### 🔴 Blocking (must resolve before PR)
1. **`page.tsx` cannot pass as a "text+zoom" change — it bundles 4–5 unreviewed features.** The 2840-line working-tree diff of `src/app/agent/inspiration/page.tsx` mixes the canvas text+zoom work with other uncommitted, unrelated features I was NOT asked to (and did not) review:
   - `VideoItem` type + video-on-canvas + `onMagnifyVideo` (new `kind: "video"` canvas items)
   - the `ecomType` domestic/international pill selector + platform-icon grid
   - guided-tour `data-tour` hook markup
   - generation-status / "准备中" progress-UI changes
   So `git add src/app/agent/inspiration/page.tsx` ships all of those unreviewed. The file is **not** hunk-isolatable into "just text+zoom" without manual surgery.
   - **Action (dev):** isolate the canvas text+zoom work onto its own branch/worktree (hunk-level `git add -p` or a clean re-implementation in a fresh worktree) so the diff is *only* text+zoom, then request re-review. Alternatively, scope must be formally expanded and the other 4 features reviewed — but that is beyond this task.
   - Owner: @frontend-dev
2. **Wider working tree is NOT just these two files** — `git status` shows ~40 more modified/added files beyond page.tsx + LoginModal: new paid routes (`/api/agent/run`, `/api/chat`, `/api/generate-status`, `/api/credits/claim`), `/api/admin/*`, `/api/projects`, `src/lib/agent/*`, `src/proxy.ts`, etc. This is the documented concurrent-session hazard. A `git add -A` PR sweeps all of it in. (The new routes ARE registered in `src/proxy.ts`'s `PROTECTED_PREFIXES`, so no immediate cost-leak — but they are unreviewed here.)
   - **Action (Winston / dev):** cut PRs selectively; do not bundle this unrelated work with the canvas/login change.
   - Owner: @frontend-dev | @api-dev

### 🟡 Should fix
1. **Login redirect drop breaks the pricing funnel** — `src/components/LandingPage.tsx:1445` builds `/login?redirect=/pricing&plan=${plan.id}`, and `src/app/agent/userCenter/page.tsx:133` builds `/login?redirect=/agent/userCenter`. `redirectAfterLogin()` now hard-codes `/agent/inspiration`, so a user who clicks "subscribe to plan X" logs in and lands on the generator — the `redirect` AND `plan` intent are silently lost. The code comment frames this as a deliberate product call, but the CTAs still actively *construct* redirect params they no longer honor — that inconsistency is the real bug.
   - Fix options: (a) honor an allowlisted `/pricing` redirect, or (b) update the pricing/userCenter CTAs to stop emitting a now-ignored `redirect`. Confirm with Winston which behavior he wants for the payment funnel.
   - Owner: @frontend-dev
   - Note: invite links (`/login?inviteCode=…`) are unaffected — they use `inviteCode`, not `redirect`, so the new prefill `useEffect` works correctly.

### 🟢 Nice to have / nits
1. **Corrupted saved zoom → divide-by-zero risk** — project/localStorage load (`page.tsx:1071`, `1299`) set `canvasZoom` directly without clamping. `zoomToPoint` computes `scale = newZoom / cur`; if a saved/hostile `zoom` is `0`, `cur === 0` → `Infinity`/`NaN` offset. Low probability and PRE-EXISTING (the old `onWheel` had the identical division), so not a regression — but worth a `Math.max(0.15, …)` clamp on load.
2. **Content fonts vs brand lock** — the rich-text toolbar offers `宋体/楷体/Arial/Georgia/等宽` for *user canvas text*. This is content authoring (same category as the already-shipped any-color picker), not app chrome, so it is NOT a brand-lock violation. The toolbar's own chrome correctly uses Noto Sans SC + `#6B4EFF`/`#c4b5ff` (a pre-existing accent, 26 uses in HEAD). Flagging only so Winston is aware content fonts now exist.
3. **No-op history entry** — size `<input>` and color `<input>` call `commitHistory` on `onFocus`; merely focusing without changing pushes an undo entry. Harmless, minor undo-stack noise.
4. **Success-path cooldown not capped** — `handleSendCode` caps a 429 `retryAfter` countdown at 120s but not the success-path `data.cooldown`; a large server cooldown could lock the button a long time. Server-controlled, low risk.

## Detailed verification (why the code itself is clean)
- **Zoom anchor invariance:** `newOff = anchor − (anchor − off)·(newZoom/cur)` keeps the anchor screen-point fixed. Math is identical to the previously shipped `onWheel` — correct. `newZoom` clamped to [0.15, 4]; `if (newZoom === cur) return` avoids no-op churn.
- **Native wheel listener:** attached `{ passive: false }` so `preventDefault()` actually suppresses page pinch/ctrl-zoom (a React `onWheel` is passive and can't). Cleanup via `removeEventListener` with the same handler ref. Effect deps `[isMobile, getZoomAnchor, zoomToPoint]` are all stable (the two callbacks are `useCallback([])`/stable), so the listener does NOT re-attach per render. Handler reads `canvasZoomRef`/`canvasOffsetRef`/`canvasSelectedRef`/`canvasItemsRef` — no stale closures.
- **Backward compat:** the 5 new `TextItem` fields are all optional; both the editing `<textarea>` and the display `<div>` apply identical defaults (`fontFamily ?? "'Noto Sans SC'…"`, `fontWeight ?? 600`, `italic/underline/strike` → falsy → `normal`/`none`). Old `szyqai_canvas` localStorage + project loads parse and render unchanged.
- **Toolbar event handling:** container `onMouseDown`/`onClick` `stopPropagation` (no deselect / no canvas drag); per-button `onMouseDown` `preventDefault()` keeps textarea focus while editing; `<select>` uses `stopPropagation` only (so the native dropdown still opens). History is committed once per discrete action (`commitSet` = `commitHistory()` + `set`), and the size/color inputs commit on focus then `set` per keystroke — **no per-pixel / per-keystroke history spam.**

## Checks
- [⚠️] `tsc --noEmit` — COULD NOT VERIFY locally: `node_modules` is the known self-symlink loop (ELOOP), so both `npx tsc` and the local binary fail to run. Code reads as type-sound. Dev/CI must confirm `tsc` passes before merge.
- [✅] New protected routes registered — n/a for the two scoped files (no routes added). (Unrelated new routes in the tree ARE registered in `src/proxy.ts`, but they are out of this review's scope.)
- [✅] No new colors/fonts in app chrome (`#c4b5ff` pre-existing; content fonts are user-authoring, see 🟢#2).
- [✅] No needless duplication — zoom logic refactored into shared `getZoomAnchor`/`zoomToPoint`/`zoomByButton` helpers (reuse, not copy-paste).
- [✅] Edits to shipped files don't break existing callers — except the login `redirect` funnel (🟡#1).
