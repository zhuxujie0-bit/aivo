# @frontend-dev / @api-dev — avatar-admin-session: PASS, 3 non-gating follow-ups

Branch `fix/avatar-admin-session` is **PASS** (no blockers) — not blocking QA. Full review: `.team/reviews/avatar-admin-session.md`. These are 🟡 cleanups for a follow-up, your call on timing:

1. **@api-dev (deeper fix):** the real fix is `/api/user/me` returning admin identity instead of 401, so the avatar/profile don't need a client cookie fallback. Once that lands, the 4 view-layer fallback branches become dead code. The current frontend fallback is a fine interim — flagging for the backlog.
2. **@frontend-dev:** `UserAvatar.tsx` mount effect (:38) and focus `check` (:54) now duplicate the phone-then-username reader; `Sidebar.tsx:103` repeats a third variant. Consider one shared `readSessionUser()` so they can't drift.
3. **@frontend-dev:** `getCookie` is a generic cookie parser living in the presentational `AbstractAvatar.tsx` — `src/lib/` is the conventional home (next to `logout.ts`). Moving it keeps the avatar component pure.

Nice work on the dedup — grep confirms `getCookie` is genuinely single-source now and tsc is green.
