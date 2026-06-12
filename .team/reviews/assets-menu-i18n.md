# Code Review: 我的资产 filter / 新建项目 hover / API key modal / hamburger / i18n / light theme
Date: 2026-06-12
Branch: feat/assets-menu-i18n (working tree — uncommitted UI + committed api-key backend 3f13745)
Diff: 22 modified files (+917/-644) + new files: uiPrefs.tsx, ApiKeyModal.tsx, HamburgerMenu.tsx, CreatorReferencePicker.tsx, video-realism.ts; committed api-key route/lib (3f13745)
Spec: .team/design-specs/assets-menu-i18n.md

## Verdict
**PASS** — no blocking issues. Auth, key-handling, correctness, SSR-safety, tsc, and brand-lock all verified clean and spec-compliant. Two non-blocking cleanups noted below (1 🟡, 2 🟢).

## Skills run
- **/code-review** (high effort): line-by-line + 2 parallel correctness finders across all 22 refactored files (inspiration, poster, 10× aiTool, components). All candidates REFUTED on verify — the i18n/theme refactor is a clean, correct substitution. Hooks are unconditional top-level, `useCallback` deps correctly include `[t]`, the `.map((t)=>)` → `.map((tb)=>)` loop-variable rename (to avoid clobbering the `t` translate fn) is fully propagated, scene-preset restructure is sound.
- **/security-review**: focused on the new `/api/api-key` + `/api/api-key/rotate` routes, `src/lib/api-keys.ts`, and `src/proxy.ts` auth. Strong posture — one Low (verbose error string). Details below.

## Findings

### 🔴 Blocking (must fix before QA)
None.

### 🟡 Should fix
1. **Orphaned, out-of-scope new files** — `src/components/CreatorReferencePicker.tsx` (97 lines) and `src/lib/video-realism.ts` (155 lines) are imported nowhere (`grep` across `src/` returns no importers) and are not part of this 6-feature spec. They have zero runtime effect (unwired) but would ship as dead code in this PR and were not reviewed in depth here.
   - Suggested fix: exclude them from this branch/PR (`git restore`/leave untracked) or split into their own task + review.
   - Owner: @frontend-dev (CreatorReferencePicker) / @api-dev (video-realism)

### 🟢 Nice to have / nits
1. **Verbose error disclosure** — `src/app/api/api-key/route.ts:11` and `src/app/api/api-key/rotate/route.ts:13` return `{ error: String(err) }`. On a filesystem error (e.g. disk-full during `writeStore`) `String(err)` includes the absolute store path (`/Users/.../src/lib/api-keys.json`), leaking server fs layout to the client. Low severity. Fix: return a generic message (`"server error"`) and `console.error` the detail server-side.
   - Owner: @api-dev
2. **Light mode is intentionally partial (spec-compliant — informational for QA)** — decorative dark gradient surfaces on brand / invite / poster / VersionModal (e.g. `linear-gradient(135deg, #2d1a7a, #1a0a50)`) and the thumbnail caption gradient stay dark in light mode by design (spec §6 lines 186, 190–192: these surfaces are "Explicitly unchanged in light mode"). White text on them reads correctly in both modes. Not a defect — flagged so QA does not file it as a light-mode bug.

## Brand-lock verification (task headline focus — systematic scan, not spot-check)
Ran `git diff | grep '^+' | grep -oE '#hex|hsl|fontFamily'` across all tracked files **and** grepped every new untracked file directly. Result:
- **No new off-palette colors.** Every non-palette color on a `+` line (orange `#FFB347`, cyan `#5FDFDF`, dark hero gradients) also appears on the corresponding `-` line → preserved pre-existing decorative color landing on a rewritten (tokenized) line, not introduced here.
- **`#9B6BFF`** (asset active-filter dot, +1 net new instance): **spec-sanctioned** — spec line 37 mandates the `5px #9B6BFF` dot; §6 line 170 approves `#9B6BFF` as decorative (identical in both themes, part of the Winston-approved `#6B4EFF→#9B6BFF` gradient axis).
- **`fontFamily: "'SF Mono', Menlo, monospace"`** (ApiKeyModal.tsx:183, masked-key span): **spec-sanctioned** — spec line 84 explicitly specifies monospace for the key. Not a Noto-stack violation because the spec grants it.
- **Light token map** (`uiPrefs.tsx` LIGHT_TOKENS) matches §6 exactly; primary purple `#6B4EFF` is byte-identical in `DARK_TOKENS` and `LIGHT_TOKENS`. `accentSoft` (`#c4b5ff` dark / `#5A3FE0` light) is the §6-approved token.
- Conclusion: **brand-lock clean, fully spec-compliant.** The scope note (spec line 5) confirms light theme is the only Winston-approved exception; everything else stays in the locked palette, and it does.

## Security notes (api-key feature)
- **Auth registered:** `/api/api-key` is in `PROTECTED_PREFIXES` (`src/proxy.ts`) — `startsWith('/api/api-key')` covers both GET `/api/api-key` and POST `/api/api-key/rotate`. The `proxy` matcher runs on all non-static routes. No unauthenticated cost/data leak. ✅
- **Show-once / no key leakage:** `src/lib/api-keys.ts` persists only SHA-256 hash + prefix + last4; the raw key is returned by `rotateApiKey` exactly once and held only in `ApiKeyModal` local state (`fullKey`), gone on unmount. No `console.*` of the key in any new file. `getApiKeyMetadata` never returns the key. ✅
- **Key strength:** `crypto.randomBytes(24).toString("base64url")` = 192-bit entropy. ✅
- **Atomic rotation:** temp-file write + `fs.rename` — readers never see a half-written store; rotation can't leave zero/two live keys. ✅
- **Constant-time verify:** `crypto.timingSafeEqual` with length guard. ✅
- **CSRF:** the destructive `rotate` POST is mitigated by the `szyqai_auth` cookie's `sameSite: 'lax'` (blocks cross-site POST cookie sending). ✅
- **Store file gitignored:** `.gitignore` lines 27–28 cover `api-keys.json` + `.tmp`; file not tracked/present. ✅
- **No IDOR:** routes hardcode `userId="default"` (single shared-password tenancy) — no client-supplied id parameter. ✅

## Correctness spot-checks (spec-focus areas)
- **Time-filter predicate** (asset/page.tsx): cutoff compare `timeCutoff === null || new Date(g.created_at).getTime() >= timeCutoff` is correct; `today` = local midnight, `7d`/`30d` = now − N days. ✅
- **Dropdown outside-click close:** open-click calls `e.stopPropagation()` so the document listener (added only while open) doesn't immediately re-close; dropdown body stops propagation. Correct standard pattern. ✅
- **Two-step rotate confirm:** existing-key path is `重新生成` → `setConfirming(true)` → `确认重新生成` → `rotate()`. Rotate never fires on the first click; `if (rotating) return` guards double-fire. (Empty-state `生成密钥` calls rotate directly — fine, no destructive existing key.) ✅
- **SSR/hydration:** `UiPrefsProvider` renders zh/dark defaults on server AND first client render; localStorage read only in post-mount `useEffect`. No hydration mismatch. localStorage wrapped in try/catch (private-mode safe). ✅

## Checks
- [x] tsc --noEmit passes (re-run on branch — clean)
- [x] New protected route registered (`/api/api-key` in `src/proxy.ts` PROTECTED_PREFIXES)
- [x] No new colors/fonts outside brand lock (systematic scan; `#9B6BFF` + SF Mono both spec-sanctioned)
- [x] No needless duplication — i18n/theme correctly centralized in `uiPrefs.tsx`, consumed via `useI18n`/`useTheme`; no copy-pasted token maps
- [x] Edits to shipped files don't break existing callers (finder cross-check: hooks top-level, deps correct, `t`/`tb` rename fully propagated)
- [ ] Orphaned files CreatorReferencePicker.tsx / video-realism.ts excluded from PR (🟡 — pending dev decision)

## Gate
No 🔴 — work may proceed to QA. The 🟡 (orphaned files) and 🟢 (error-string disclosure) are non-blocking; recommend addressing before the PR is merged but they do not gate QA.
