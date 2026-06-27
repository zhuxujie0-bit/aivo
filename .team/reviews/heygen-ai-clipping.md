# Code Review: HeyGen AI Clipping (长视频自动切片)

Date: 2026-06-27
Branch: feat/heygen-ai-clipping (uncommitted working tree)
Diff: working tree vs `main` — 9 files (3 new API routes, 1 new page, 4 edited libs/components, package.json/lock)

## Verdict
**PASS-WITH-FIXES** — no Blocker, no unauthenticated cost leak, no brand violation, tsc clean.
Ship to QA now. Two recommended fixes + one product decision for Winston before PR merge.

## Skills run
- /code-review: performed as a manual dimensional review of the working-tree diff (correctness, error handling, poll pattern, reuse vs duplication, pattern adherence vs `generate-veo3/route.ts` + `video-status/route.ts`). Findings below.
- /security-review: **run manually, not via the skill** — the skill reviews the *current branch's pending changes from the invoking cwd*, but this diff is uncommitted in a separate git worktree while the main cwd sits on a different branch (`polish/avatar-studio-premium`), so the skill would review the wrong tree. I instead manually covered the OWASP areas it checks: auth/middleware enforcement, SSRF, IDOR/horizontal-privesc, secret/key leakage, blob-token minting. Findings below.

## Checks
- [x] tsc --noEmit passes (exit 0, clean)
- [x] **New protected routes are genuinely enforced (verified, not assumed):** `src/proxy.ts` is the *active* middleware — Next **16.2.6** renamed `middleware.ts` → `proxy.ts`, and no `middleware.ts` exists, so `proxy.ts` is authoritative. Its `config.matcher` is `'/((?!_next/static|_next/image|favicon.ico|login).*)'` (covers `/api/heygen/*`), and `isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p))` matches `/api/heygen`. All three routes (`/clip`, `/clip-status`, `/upload-token`) sit under `/api/heygen` → all gated by `szyqai_auth`. No unauthenticated paid-route leak.
- [x] No new colors/fonts outside brand lock — page uses `tokens` + `rgba(107,78,255,*)` (= `#6B4EFF`). Only `#fff` (text/knob on accent) and `#000` (video letterbox) appear; both are **established** functional uses — confirmed present in shipped `src/app/agent/spokesperson/page.tsx` and `inspiration/page.tsx`, so they predate this diff and are not palette additions. Noto Sans SC only.
- [x] Reuse over duplication — `submitAiClipping`/`getAiClippingStatus` reuse existing `heygenFetch`; routes reuse `credit-guard` + `generated-assets` helpers; no copy-paste of a new HTTP client.
- [~] Edits to shipped files don't break callers — `credit-costs.ts`, `heygen.ts`, `Sidebar.tsx`, `proxy.ts` are all purely additive; no existing export changed signature. Safe.

---

## Findings

### 🔴 Blocking (must fix before QA)
None.

### 🟡 Should fix

1. **No refund when HeyGen FAILS the job after a successful submit** — `src/app/api/heygen/clip/route.ts:106-129`.
   The 150-credit charge is refunded only if the *submit call* throws. If HeyGen accepts the job and later sets `status:"failed"`/`"cancelled"`, the user is charged 150 and gets nothing, with no auto-refund. Unlike `generate-veo3` (which persists a pending row with `chargeRef`+`cost` at submit, so `video-status`/the sweeper can refund on failure), this route persists nothing at submit — so there is also no server-side row tying the charge to the job for a manual refund (only the credits-ledger entry under reason `heygen-clip` + the `chargeRef` returned to the client carries the link).
   - This is **explicitly documented** as a known limitation in the contract and the route header, so it is a deliberate product tradeoff, not a bug.
   - **Decision for Winston (blocks PR merge, not QA):** accept the tradeoff, OR have @api-dev mirror the veo3 pattern — persist a pending row at submit (`createPending` with `cost`/`chargeRef`/`chargeReason`) and refund in `clip-status` when the poll observes `status === "failed"|"cancelled"` (status-guarded `markFailed` → `charge.refund()` so it fires once).
   - Owner: @api-dev

2. **SSRF guard is host-string-based and leaky** — `src/app/api/heygen/clip/route.ts:32-54`.
   `isSafeVideoUrl` blocks `localhost`, `::1`, `fe80`, `127.*`, `169.254.*`, `10.*`, `192.168.*`, `172.16-31.*`, `0.0.0.0`, `.internal`/`.local`. It does **not** catch: decimal/hex/octal IPs (`https://2130706433/`, `https://0x7f000001/`, `https://0/`), IPv4-mapped/unique-local IPv6 (`[::ffff:127.0.0.1]`, `fc00::/7` i.e. `fd..`/`fc..`), bare internal hostnames without a dotted suffix (`https://metadata.google.internal` is caught via `.internal`, but a bare `http://internal-host`), userinfo tricks, or HTTP redirects (HeyGen follows them; only the initial URL is checked).
   - **Realistic residual risk: LOW.** The fetch happens on **HeyGen's** infrastructure, not ours — our serverless function never requests this URL. So a bypass cannot reach ENGINTEL's internal network or cloud metadata; the only surface is HeyGen's own egress, by an already-authenticated user spending 150 credits. The guard is defense-in-depth, and `https:`-only + the common-case blocks are a reasonable bar.
   - **Recommended (cheap) hardening if touched:** also reject IPv6 unique-local (`fc`/`fd` prefix) and the `[::ffff:...]` form, and treat all-numeric single-label hosts as unsafe. Not required to ship.
   - Owner: @api-dev

### 🟢 Nice to have / nits

3. **`provider: "fal"` is inaccurate for HeyGen clips** — `src/app/api/heygen/clip-status/route.ts:36`. The clip is a HeyGen asset, but `AssetProvider` is typed `"fal" | "ark"` so `"fal"` was used. `model: "heygen-clip"` disambiguates it, and `createPending` accepts a free string, so this is cosmetic. If desired, pass `provider: "heygen"` (the column accepts a string) for a truthful audit trail.

4. **Status poll has no max-attempt / timeout ceiling** — `src/app/agent/clip/page.tsx:267-271`. On a persistent transient error (`res.ok === false`) the poll silently retries every 4s indefinitely until the user navigates away. Consider a bounded retry / surfaced timeout after N minutes. Minor UX.

5. **IDOR on clip persistence (documented, accepted)** — `clip-status/route.ts`. Clips are persisted under the poller's `userId` with no ownership check on the job id, and the route returns the full `clips[]` (videoUrls) to any authenticated caller who knows the id. HeyGen job ids are unguessable UUIDs and `findByRequestId` is global so the first poller "wins" the row (no duplicates), so practical risk is low and it is documented. No action required.

6. **upload-token** — `upload-token/route.ts` is correctly gated by proxy auth, returns 501 cleanly when `BLOB_READ_WRITE_TOKEN` is unset (UI falls back to paste-link, verified in `page.tsx` catch), enforces `video/*` + 5GB + random suffix, and omits `onUploadCompleted` (nothing to persist). Note the app's auth is a single shared `SZYQAI_PASSWORD`, so any "logged-in" user can mint 5GB public-blob tokens — within the existing trust model, no action.

7. **Key leakage** — clean. `heygenFetch` error messages never include the `x-api-key`; route `catch` returns `String(err)` which carries only the HeyGen status/message. No secrets in responses or logs.

---

## Re-review note
The two 🟡 items are documented tradeoffs, not regressions — they do not block QA. Item 1 (refund) is the one to settle with Winston before PR merge.
