# Code Review: AIVO download watermark (free/topup-only users)
Date: 2026-07-01
Branch: watermark-free (single commit 7420b17, off origin/dev)
Worktree: /tmp/szyqai-wmk
Diff: origin/dev...watermark-free (8 files, +199/-9)

## Verdict
**PASS** — SSRF-guarded, auth-registered, watermark failures degrade gracefully; only non-blocking 🟡/🟢 notes. Safe to hand to QA.

## Skills run
- **/code-review + /security-review:** NOT run as slash-skills. Those skills review the *working-tree diff of the current cwd*. This branch is already **committed** inside an isolated worktree (`/tmp/szyqai-wmk`), while the review session cwd is the main repo on `polish/avatar-studio-premium` with its own unrelated uncommitted changes — running the skills naively would have reviewed the avatar-studio diff, not this one. I performed the **manual equivalent** of both passes against `git show 7420b17`, reading every changed file plus its security-relevant dependencies (`url-allowlist.ts`, `credit-guard.ts`, `media-proxy.ts`, `credits.ts`).
- **Security dimensions checked (the /security-review checklist):** SSRF (host allowlist), auth gating (proxy prefix), command injection (ffmpeg spawn), path traversal (temp files), SVG injection (watermark text), secret exposure, DoS/temp-file leak, error-response leakage. Findings below.

## Findings

### 🔴 Blocking (must fix before QA)
_None._

### 🟡 Should fix / Winston should know
1. **Video watermark is skipped (silently) whenever re-encode exceeds the function budget** — `src/app/api/download-video/route.ts:11` (`maxDuration = 120`) + `src/lib/watermark.ts` (90s ffmpeg timeout).
   The internal `try/catch` catches ffmpeg-level failures and serves clean bytes — but a **platform function timeout is not catchable**. CLAUDE.md/MEMORY flags Vercel Hobby's silent **60s** cap; `maxDuration=120` only helps on Pro. On a platform kill the route returns 504, and the client's `window.open(url)` fallback (`page.tsx:4417`) opens the **un-watermarked** original in a new tab. User-facing behaviour is graceful (download still works), but for any video that doesn't re-encode within the budget the AIVO mark is simply not applied. Confirm the deployment target allows >60s, or accept that large/long videos ship un-watermarked. Owner: @api-dev.
2. **Gate depends on the `package_type` column existing** — `src/lib/credits.ts:235`. `credits.ts:74-77` shows a known state where the `package_type` column may not be migrated (0003). If that column is absent, `userHasPaidPlan` throws 42703 → caught → returns `false` → **every** user (including paid) gets watermarked. This is the intended DB-error direction, but means the feature must ship *after* migration 0003 is live in the target env, or paid users see watermarks. Owner: @api-dev.

### 🟢 Nice to have / informational
1. **Watermark is a soft deterrent, not a paywall.** The download *button* is the only marked path. The in-page `<video>` plays the proxied `/api/m/…` URL which streams clean bytes, so right-click-save (or hitting the media URL directly) yields an un-watermarked file. Also, any video whose host is outside the fal/volces allowlist gets rejected (400) and falls through to the clean `window.open` fallback. All pre-existing proxy behaviour — not introduced by this diff, not blocking — but Winston should know the mark is a deterrent, not enforcement.
2. **Minor SVG-watermark duplication.** `watermark.ts:watermarkSvg` and the inline flatten watermark block in `export/route.ts:152-157` are near-identical. The branch+review model prefers reuse; the export flatten block could import the shared helper. Cosmetic.
3. **Brand-lock note (justified, not a violation).** The burned watermark uses `font-family="Arial, sans-serif"` + `fill=rgba(255,255,255,0.55)`. This mirrors the **pre-existing** export-flatten watermark and is rasterised into an image by sharp server-side, where Noto Sans SC isn't loaded. It is not UI chrome and introduces no new UI color/font. Flagging for transparency so Winston can overrule if he wants a bundled brand font, but it is not a 🔴 in spirit.
4. Redundant no-op in `watermark.ts` video path: the SVG is generated at `boxW×boxH` then `.resize(boxW, boxH, {fit:"fill"})` — same dims, harmless.

## Security detail (why this is a PASS)
- **SSRF (primary concern #1):** `download-video` does `resolveInput(rawUrl)` → `isAllowedMediaHost(videoUrl)` before fetch. Allowlist is https-only, dot-anchored suffix match on `fal.media`/`fal.ai`/`fal.run`/`volces.com` (`evilfal.ai` and `http://` both rejected). Identical hardening to the shipped `/api/download` and `/api/export`. No internal-address probing possible.
- **Auth (primary concern #2):** `/api/download-video` registered in `PROTECTED_PREFIXES` (`proxy.ts`). (The existing `/api/download` prefix does not cover `/api/download-video`, so the explicit new entry is required and present — belt-and-suspenders confirmed.)
- **Watermark never breaks download (primary concern #3):** image path (`download`, `export`) wraps `watermarkImageBuffer` in try/catch → serves clean. Video path wraps `watermarkVideoBuffer` in try/catch → serves clean; helper has a 90s timeout + SIGKILL + `finally` temp cleanup. Only caveat is the un-catchable platform timeout (🟡#1), backstopped by the client new-tab fallback.
- **Paid-vs-free gate correctness (primary concern #4):** SQL mirrors `listPaidPackageTitles` exactly (`orders o JOIN credit_packages cp ON cp.id = o.package_id`, `status='paid'`) plus `cp.package_type='plan'`. `package_type` enum values (`'topup'|'plan'`) confirmed against `admin/packages`, `api/admin/packages`, and `credits.ts` typedef — not invented. Default on no-pool/no-userId/DB-error is `false` (watermark), matching stated intent.
- **Command injection:** `spawn(bin, args)` with an argv array (no shell); every arg is a UUID-generated temp path or a static filter string — no user input reaches the command line. Safe.
- **Path traversal:** temp paths are `os.tmpdir()` + `randomUUID()` + fixed suffixes; no user input in filenames. Safe.
- **SVG injection:** `watermarkSvg` sanitises text via `.slice(0,40).replace(/[<>&]/g,"")`; for the forced-AIVO path the text is a constant anyway.
- **DoS/leaks:** full video buffered in memory (bounded by allowlisted providers), ffmpeg timeboxed, temp files unlinked in `finally`. Errors returned via existing `safeErrorResponse`.

## Checks
- [x] tsc --noEmit — clean for the diff (only pre-existing `ffmpeg-static` / `@aws-sdk` "cannot find module" symlink noise, per instruction; no errors from any changed file)
- [x] New protected route registered in proxy.ts (`/api/download-video`)
- [x] No new UI colors/fonts (burned-image Arial mirrors pre-existing export watermark; justified above)
- [x] No needless duplication of existing helpers (one cosmetic SVG dup noted 🟢#2)
- [x] Edits to shipped files don't break existing callers (`ffmpegBin` export-only change; `export`/`download` add a gated branch, original flow intact; `page.tsx` swaps direct fetch for POST with new-tab fallback preserved)
- [x] Only the 8 claimed files changed (git show --stat confirms, no collateral edits)
