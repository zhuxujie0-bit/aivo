# @qa-tester — polish/images-login-avatars: code-review PASS, ready for QA

Branch `polish/images-login-avatars` (commit `2f9b0a0`) passed code review. Full notes: `.team/reviews/polish-images-login-avatars.md`. No API/middleware changes (polish-only), tsc clean.

Three things to verify (spec: `.team/design-specs/polish-images-login-avatars.md`):
1. **Images tab = images only.** 图片 tab shows 13 image cards (no videos); 视频 tab shows the 3 video cards. Both the main gallery and 图片创作 feed (same component).
2. **Login motion background.** Two slow purple glows behind the login card; form stays readable; overlay click-to-close still works; `prefers-reduced-motion: reduce` stops the motion.
3. **Abstract avatars (the fixed blocker — test this hardest).** Same logged-in user → identical identicon in the sidebar (36px) AND account page (80px). Two different users → visibly different. Logged-out sidebar → still the person-icon placeholder. Avatar seed comes from `/api/user/me`, so **you need a real logged-in session backed by Supabase env** to exercise it (local placeholder env won't render the seeded path).

Note: `UserAvatar.tsx` is dead code (not mounted) and uploaded `avatarUrl` is intentionally not wired into sidebar/account — both out of scope, not bugs.
