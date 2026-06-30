# Code Review: Avatar Studio — Cinematic Render Persistence + No-Refund

Date: 2026-06-30
Branch: feat/avatar-studio-cinematic (off latest origin/main)
Diff: origin/main...HEAD (4 code files, +884 / −190)
Files: src/app/api/generate-video/route.ts, src/lib/generation-capture.ts,
       src/components/GuidedTour.tsx, src/app/agent/spokesperson/page.tsx

## Verdict
FIX-NEEDED — core persistence / refund / brand logic is correct, but the diff introduces a
NEWLY-INTRODUCED regression in already-shipped behavior: the leaked tour-active flag suppresses
app-wide popups (and, separately, leaves two now-false money-handling comments in an adjacent
shipped route). A review gate must not PASS a known regression onto `main`. No security/auth/
money-loss-from-bug/crash issues. The tour-leak fix (🟡 #1) HOLDS the QA handoff — it corrupts
the exact popup state QA would verify; the stale comments (🟡 #2) are docs-only, fix before merge.

## Skills run
- /code-review: high-effort, 2 parallel finder angles (line-by-line correctness + removed-behavior/cross-file tracer) over the full diff with enclosing-function and caller/callee tracing.
- /security-review: scoped manual pass (diff is payments/credits-adjacent). No new route, no new auth surface, no new external fetch, no user-controlled URL → SSRF guards (resolveInput/resolveInputs) untouched. createPending uses a parameterized INSERT (no injection); promptPreview sliced to 280 chars; chargeReason built from a constrained enum; no secrets logged. The credit refund/charge path WAS reviewed closely (the security-relevant surface here) — see findings.

## Confirmed correct (the 6 flagged risks)
1. **No-refund guard** (`generation-capture.ts:150`) — `if ((asset.model||"").startsWith("heygen-")) return;` is bypass-free and is the single terminal-refund chokepoint (captureVideoAsset + clip-status both funnel through refundForAsset). fal/ark are untouched: no fal model starts with `heygen-` (fal ids contain `/`, ark ids use `cgt-`; `heygen-*` is defined only in heygen.ts). No double-refund: the submit-time `charge.refund()` fires BEFORE createPending (no row exists yet); the terminal path is guarded off for heygen. Suppression of heygen-image/heygen-lipsync/heygen-clip refunds is correct per the documented mirror-the-provider policy.
2. **createPending wiring** — correct fields (requestId=heygenId, RAW model `heygen-image`/`heygen-lipsync`, kind=video, userId, cost), genuinely fail-soft (internal try/catch → null, never throws, so the un-wrapped `await` is safe). Capture path works with `provider:null` because `pollVideoProvider` routes by `heygenKindFromModel(model)` BEFORE `inferProvider`. video-status finds the row by requestId and markDone re-hosts the result.
3. **Local cost mirror** — RENDER_CREDIT_COST=120 matches both HEYGEN_LIPSYNC_COST and HEYGEN_TALKING_AVATAR_COST (=120); VOICE_CLONE_SURCHARGE=15 matches credit-costs.ts. Consistent today; drift risk only if heygen.ts costs diverge (see 🟢).
4. **GuidedTour fires** — NOT dead code. For a fresh user on /agent/spokesperson, GlobalTour (600ms) deterministically wins the page tour's 800ms `isTourActive()` check, so the spokesperson tour yields on first visit and fires on a later visit once `szyqai_tour_seen` is set. Reachable, intended deconfliction. The `steps`→`flowSteps` rename is complete; the new `steps` prop is read only at `mainSteps = steps ?? MAIN_STEPS`. Step-count navigation is correct.
5. **Brand-lock** — every glow/shadow/accent routes through `--et-*` tokens / `rgba(var(--et-accent-rgb),α)`; the bluer `--et-accent` is the intentional theme token (not flagged). The only literal hex in new lines is `#000` (video letterbox bg) and `#fff` (text) — pure neutrals with precedent in origin/main and across all shipped /agent pages. No new palette/font hex.
6. **assetId response field** — harmless. Client `postJSON<{...}>` generic omits it; client polls by requestId+model, never reads assetId. No client break.

## Findings

### 🔴 Blocking (must fix before QA)
_None._

### 🟡 Should fix — #1 HOLDS the QA handoff, #2 fix before merge
1. **Leaked tour-active flag suppresses popups app-wide (HOLDS QA)** — `src/components/GuidedTour.tsx:137` (and video flow `:191`). `startMain`/video-effect call `setTourActive(true)` but NO unmount-cleanup resets it; only `finishMain`/`finishVideo` (`:143`/`:150`) set it false. origin/main's GuidedTour never touched tour-bus (grep count 0), so this is a NEW regression. CONFIRMED a page child: only `GlobalTour` is in the persistent `src/app/agent/layout.tsx`; GuidedTour lives in the page, so it unmounts on intra-`/agent` navigation. If a user starts a tour and navigates away before finishing/skipping, `tour-bus._active` stays `true` for the rest of the session, and every tour-aware popup (WeChat QR, VersionModal, first-time hint via `useTourActive`) is suppressed app-wide until a full reload. Affects both the spokesperson page and the original inspiration caller. This blocks the QA handoff because QA would start the tour, navigate away, and then spuriously see those popups vanish — it corrupts the very state QA must verify. Fix: add `useEffect(() => () => setTourActive(false), [])` (mirror GlobalTour.tsx:95).
   - Owner: @frontend-dev
2. **Stale money-handling comments in clip-status (now false)** — `src/app/api/clip-status/route.ts:12-13` and `:56-58` still state failed/cancelled clip jobs "refund the original charge" with an idempotent ledger ref. After the new `heygen-` guard, `refundForAsset` is a no-op for `heygen-clip`, so failed AI-clip jobs are NOT refunded. The behavior change itself is intended (mirror-the-provider), but the comment now hides a real no-refund and could cause a future dev to make a money-handling mistake. Fix: update both comments to reflect that HeyGen-clip failures are not auto-refunded (this is not in the diff's edited files but is a direct consequence of the generation-capture.ts change).
   - Owner: @api-dev

### 🟢 Nice to have / nits
1. **Poll can hang on COMPLETED-without-url** — `src/app/agent/spokesperson/page.tsx` `startPolling` (~:561). Interval is cleared only on `(COMPLETED && videoUrl)` or `FAILED`; a bare `{status:"COMPLETED"}` with no videoUrl (which `video-status` shape() can return) sets the 100% bar but never clears the 4s interval nor surfaces an error. Low likelihood for HeyGen (completed renders carry a URL), but constructible. Add an `else if (status==="COMPLETED")` terminal branch that clears + shows an error.
2. **Cost-constant drift guard** — the hardcoded client mirror (`RENDER_CREDIT_COST`/`VOICE_CLONE_SURCHARGE`) is correct today but silently drifts if heygen.ts changes. The citation comment is good; consider a lightweight build-time assertion or a shared client-safe constants module if these change often.

## Checks
- [x] tsc --noEmit passes for scope (the 2 printed errors are in admin/users + userCenter generated-type stubs — pre-existing, neither file touched by this diff; confirmed green by implementers)
- [x] New protected routes registered in middleware.ts — N/A, no new route added (generate-video already under /api/ guard)
- [x] No new colors/fonts outside brand lock — only #000/#fff neutrals with existing precedent; all accents via --et-* tokens
- [x] No needless duplication of existing helpers — reuses createPending/markDone/refundForAsset/pollVideoProvider correctly
- [~] Edits to shipped files don't break existing callers — capture/refund/createPending paths verified safe; BUT the tour-bus change regresses popup behavior on the inspiration page (🟡 #1), and the generation-capture guard silently changes clip-status behavior with stale comments (🟡 #2)
- [x] Deleted lines scanned for removed logic (−190) — the notable deletions are the OLD "credits auto-refunded" copy, correctly REPLACED by honest no-refund copy (a correctness improvement, not a dropped guard); remaining deletions are JSX handler refactors with no logic lost. No removed guard/await/clearInterval. Bulk VISUAL regression checking on the large page.tsx rewrite is delegated to @qa-tester (code-review scope is logic, not pixels).

## Re-review
On "fixed": re-diff GuidedTour.tsx (unmount cleanup added) + clip-status.ts (comments updated), confirm no new regressions, flip verdict to PASS, then notify @qa-tester.
