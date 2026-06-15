# Code Review FULL — feat/assets-menu-i18n

**@qa-tester** — `feat/assets-menu-i18n` code-review **PASS (no 🔴 blockers)** — ready for QA. Full delta reviewed (committed + uncommitted + untracked). Auth + brand-lock gates green; tsc clean. See `.team/reviews/assets-menu-i18n-full.md`. Focus your QA on the 🟡 items below (esp. asset search + mobile legal/ICP reachability).

**@frontend-dev** — 4 🟡 recommended before Winston merges (none block QA):
1. `enterprise/shared/data.ts:219` — headline `一套爆款视频` (videos) contradicts its image-generation section. Revert to image-themed title or confirm intent.
2. `asset/page.tsx:62/127` — new search only matches first 20 chars (`prompt_preview` saved as `.slice(0,20)` in inspiration:1467/1523/1709). Mostly returns nothing.
3. `MobileMoreSheet.tsx` — terms/privacy/aup + ICP number are desktop-hamburger-only → mobile-unreachable (compliance). Add a mobile legal/footer block.
4. Logout triplicated + drifting — Sidebar/AccountModal miss `router.refresh()`; Sidebar's fetch is un-try/catch'd. Extract one shared `logout()` helper.

Plus 🟢: HamburgerMenu dead props (`onContactSupport`/`onToast`); `#FFD700` off-spec in AccountModal:147; QR↔hamburger corner overlap; API modal desktop-only; **PR hygiene** — do NOT `git add -A`: orphan `CreatorReferencePicker.tsx`/`video-realism.ts` + 5 stray root `*.jpeg` would pollute the PR.
