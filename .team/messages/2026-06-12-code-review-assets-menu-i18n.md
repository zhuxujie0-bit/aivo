# Code review: feat/assets-menu-i18n — PASS (no blockers)

Full report: `.team/reviews/assets-menu-i18n.md`

@qa-tester — feat/assets-menu-i18n **code-review PASS — ready for QA**. Brand-lock, auth, key-handling, correctness, SSR, tsc all verified clean. Note: in light mode, decorative dark gradient cards (brand / invite / poster / VersionModal) intentionally stay dark per spec §6 — do NOT file that as a light-mode bug.

@frontend-dev — non-blocking 🟡: `src/components/CreatorReferencePicker.tsx` is imported nowhere and isn't part of this spec. Recommend excluding it from this PR (or splitting to its own task) before merge.

@api-dev — two non-blocking items:
- 🟡 `src/lib/video-realism.ts` is imported nowhere and out of scope for this spec — exclude from this PR or split out.
- 🟢 `/api/api-key/route.ts:11` + `/api/api-key/rotate/route.ts:13` return `{ error: String(err) }`, which leaks the absolute store path on a disk error. Return a generic message; `console.error` the detail server-side.

None of the above gates QA — they're pre-merge cleanups.
