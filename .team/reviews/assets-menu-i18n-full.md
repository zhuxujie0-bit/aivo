# Code Review (FULL): assets-menu-i18n

Date: 2026-06-12
Branch: feat/assets-menu-i18n
Diff scope: **complete delta `main` → current working tree** (committed `main..HEAD` + unstaged + untracked new files). Captured via `git diff main`, `git diff`, `git status`, and direct reads of all untracked components/routes.
Size: ~40 changed tracked files (+~2,100 / -~1,100) plus 13 new untracked source files.

This supersedes `.team/reviews/assets-menu-i18n.md` (which covered only the first 6-feature wave).

## Verdict

**PASS (no 🔴 blockers) — clear for QA.** 4 🟡 quality/compliance items recommended before Winston merges; 5 🟢 nits.

The two hard-constraint gates are GREEN:
- **Auth:** both new paid/stateful routes (`/api/api-key`, `/api/feedback`) are registered in `src/proxy.ts` `PROTECTED_PREFIXES`. No unauthenticated path.
- **Brand-lock:** every *added-only* color (verified by diffing added vs removed hex across all `.tsx`/`.css`) is either an existing brand token (`#060612`, `#14142a`) or a spec §6 light token (`#F2F3F9`, `#F7F8FC`, `#F4F2FF`, `#E9E6FB`, `#5A3FE0`, `#D93838`, `#E9EAF2`, `#C5C7D6`). `#6B4EFF` is byte-identical in both themes. No novel/unapproved color introduced.

## Skills run
- **/code-review** (high effort): ran 2 parallel finder angles (correctness line-scan; removed-behavior + cross-file) over the full delta, plus my own line-by-line pass. Surfaced the asset-search, enterprise-copy, mobile-coverage, and logout-drift findings below.
- **/security-review**: structured audit of the new attack surface (feedback + api-key routes, file-store libs, proxy). No Critical/High. Summary + auth matrix below.

## Findings

### 🔴 Blocking (must fix before merge)
None.

### 🟡 Should fix (recommended before merge)

1. **Enterprise landing headline contradicts its own section** — `src/components/enterprise/shared/data.ts:219`
   - Title changed `一张随手拍，一套商业大片` → `一张随手拍，一套爆款视频` ("...a set of **viral videos**"), but the section is `eyebrow: "图像生成"` with `tabs: ["主图","场景图","白底图"]`, image-focused `body`, and CTA `立即体验生图` ("try image generation"). The headline promises video inside an image-generation panel — reads as an accidental copy-paste edit on the **public** marketing home.
   - Fix: revert to an image-themed title (e.g. the prior `一套商业大片`) or confirm intent with Winston.
   - Owner: @frontend-dev

2. **Asset project search only matches the first 20 chars of a prompt** — `src/app/agent/asset/page.tsx:62` (filter) + `:127` (the new search box, shipped in this branch)
   - Filter is `search ? g.prompt_preview.includes(search) : true`, but `prompt_preview` is persisted as `.slice(0, 20)` at save time (`src/app/agent/inspiration/page.tsx:1467, 1523, 1709`). Any query word beyond ~20 chars returns zero results, so the brand-new search feature appears broken/empty for most real prompts.
   - Fix: search against a longer stored field (persist the full prompt, or a longer preview), or scope the placeholder to "name" honestly.
   - Owner: @frontend-dev (coordinate stored-field length with @api-dev / Supabase schema)

3. **Mobile has no path to legal pages or the ICP number (compliance gap)** — `src/components/MobileMoreSheet.tsx:180-209`
   - `用户协议` / `隐私政策` / `内容政策` (`/agent/terms`, `/agent/privacy`, `/agent/aup`) and the user guide are linked **only** from the desktop-only `HamburgerMenu` (`HamburgerMenu.tsx:218-250`). The ICP filing number `粤ICP备2023093796号-3` is rendered **only** in that same desktop hamburger footer (`HamburgerMenu.tsx:257`). On a phone, the bottom-nav + `MobileMoreSheet` are the sole chrome and link none of these — so the new legal pages added in this branch are effectively dead on mobile, and the ICP number (required to be publicly visible for a China-facing site) is mobile-unreachable.
   - Fix: add a legal/footer block (or rows) to `MobileMoreSheet`, including the ICP number.
   - Owner: @frontend-dev

4. **Logout logic is triplicated and already drifting** — `src/components/Sidebar.tsx:82`, `src/components/AccountModal.tsx:36`, `src/components/LogoutPill.tsx:18`
   - Three hand-copied logout handlers. `LogoutPill` does `router.push("/") + router.refresh()`; `Sidebar` and `AccountModal` omit `router.refresh()` (stale client cache after logout). Worse, `Sidebar.handleLogout` has **no try/catch** around `await fetch("/api/auth/logout")` — a network error throws and the redirect never runs (LogoutPill and AccountModal both guard it). Now that editing shared `src/lib` is allowed, this should be one helper.
   - Fix: extract a shared `logout(router)` (e.g. `src/lib/...` or a tiny hook): POST logout in try/catch → `router.push("/")` → `router.refresh()`. Have all three call it.
   - Owner: @frontend-dev (or @api-dev if placed in `src/lib`)

### 🟢 Nice to have / nits

5. **HamburgerMenu dead props** — `src/components/HamburgerMenu.tsx:10,12,60`
   - `onContactSupport` and `onToast` are declared, destructured, and never called. The `联系客服` row navigates to `/agent/support` (which has its own QR), so the Sidebar's intended `setShowQR(true)` reopen (`Sidebar.tsx:516`) silently never fires. Functionally fine, but remove the dead props or wire them.

6. **`#FFD700` used off-spec** — `src/components/AccountModal.tsx:147`
   - Spec §6 line 176 constrains `#FFD700` to "only ever on purple gradient." Here a gold ✦ sits on an `inset` surface next to the **Free** tier (gold normally signals premium). Pre-existing color, but a stated-spec deviation + semantically backwards. Consider `tokens.accentSoft` or dropping the star.

7. **QR popup ↔ hamburger popover visual collision** — `src/components/Sidebar.tsx:467` (QR, `bottom:80 left:95`, `showQR` defaults `true`) vs `:524` → `HamburgerMenu` (`bottom:16 left:95`)
   - The always-open QR card and the new hamburger popover stack in the same bottom-left corner. Both function (z 100 vs 200) but overlap into a cluster until the QR is dismissed. Minor visual.

8. **API key management is desktop-only** — `ApiKeyModal` + its trigger render only in the desktop `<aside>` branch of `Sidebar`; `MobileMoreSheet` has no API entry. Confirm intentional (power-user/desktop feature) or add a mobile entry.

9. **PR hygiene — orphan files + stray artifacts**
   - `src/components/CreatorReferencePicker.tsx` and `src/lib/video-realism.ts` are untracked and imported by **nothing** in the app (CreatorReferencePicker only imports video-realism; nothing imports CreatorReferencePicker). Dead code if committed.
   - 5 stray root binaries: `qa-homepage-desktop.jpeg`, `qa-mobile-landing.jpeg`, `qa-tab-aichao-ok.jpeg`, `qa-tab-translate-bug.jpeg`, `v2-fullpage.jpeg` — not gitignored.
   - Fix: do **not** `git add -A`; stage only the intended files, or gitignore the artifacts.

## Security summary

Stack: Next.js 16 (App Router), cookie auth via `src/proxy.ts` (`szyqai_auth=valid`), Supabase (anon key) + gitignored JSON file fallback. New attack surface: 2 routes, 2 file-store libs.

- **/api/feedback** (`route.ts` + `lib/feedback.ts`): auth-gated ✓. Robust input validation — malformed JSON → 400 (never 500), `message` type-checked + trimmed + capped at `MAX_MESSAGE_LENGTH=2000`, `page` bounded to `MAX_PAGE_LENGTH=512`. Client errors are generic Chinese strings; real errors `console.error`'d server-side only (no path/stack leakage). Record `id` is server-generated `randomUUID` (no client-controlled id). Supabase write is parameterized via `supabase-js` (no SQLi). Stored text is not rendered back into the app UI (dashboard-only) → stored-XSS risk low. No injection/abuse vector found.
- **/api/api-key** + **/rotate** (`lib/api-keys.ts`): auth-gated ✓. Show-once pattern — only SHA-256 hash persisted, full key returned exactly once. `verifyApiKey` uses `crypto.timingSafeEqual` (constant-time, length-guarded). `userId` is hardcoded `"default"` (no client input → no IDOR). Atomic temp-write + rename. GET returns metadata only, never the key.
- **Secrets:** no hardcoded secrets in the diff; `lib/feedback.ts` uses only `NEXT_PUBLIC_SUPABASE_*` (already public by design). `api-keys.ts`/`feedback.ts` are server-only (`fs`). No secret reaches the client bundle.
- **.gitignore:** correctly adds `src/lib/api-keys.json(.tmp)` and `src/lib/feedback.json(.tmp)`.
- Note (informational, out of scope for this branch): pre-existing routes `/api/knowledge-base`, `/api/payment/fulfill`, `/api/payment/status` are not in `PROTECTED_PREFIXES`. Not introduced here; flag separately if relevant.

### Auth coverage matrix (new/affected routes)

| Endpoint | Method | Auth required | In PROTECTED_PREFIXES | Ownership check | Status |
|---|---|---|---|---|---|
| /api/feedback | POST | yes | yes (`/api/feedback`) | N/A (single-user) | PASS |
| /api/api-key | GET | yes | yes (`/api/api-key`) | N/A (`userId="default"`) | PASS |
| /api/api-key/rotate | POST | yes | yes (`/api/api-key`) | N/A | PASS |

Security score: 92/100 (no Critical/High; deductions for the anon-insert Supabase policy design and the mobile compliance gap above).

## Checks
- [x] `npx tsc --noEmit` passes (exit 0)
- [x] New protected routes registered in `proxy.ts` (`/api/api-key`, `/api/feedback`)
- [x] No new colors/fonts outside brand lock (added-only hex = §6 light tokens + existing brand tokens; grep-verified)
- [x] Light-theme conversion: no invisible text — every audited hardcoded `#fff` sits on a dark gradient / `rgba(0,0,0,*)` overlay / purple gradient, not a flipped token surface
- [~] No needless duplication — **logout helper should be extracted** (🟡 #4); per-host toast state is intentional/acceptable
- [x] Edits to shipped files don't break existing callers — deleted `/agent/account` has no dangling links; `AgentMain` preserves `marginLeft:85`/`minHeight`/`className`; `UiPrefsProvider` wraps the whole tree; hooks fall back to defaults outside provider (no throw)
