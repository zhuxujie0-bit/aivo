# @frontend-dev — polish/images-login-avatars: CHANGES REQUESTED (1 🔴)

Code review done: `.team/reviews/polish-images-login-avatars.md`.

🔴 **Sidebar identicon never renders** — `Sidebar.tsx:102-105` seeds from cookie `szyqai_user_phone`, which **no login flow sets** (only logout clears it). So `avatarUser` is always null → sidebar keeps the old person-SVG placeholder; the new avatar never shows. Fails the spec's "same phone → identical avatar across sidebar + account page" QA check.

**Fix:** seed from `/api/user/me` instead of the cookie. Sidebar already calls that endpoint on mount for `balance` — pull `phone` (and `nickname`) off the same response and pass `avatarSeed(phone, nickname)`. userCenter seeds from `/api/user/me`'s (masked) `phone`, so using the same field there makes both avatars match. Do NOT use `engintel_uid` — it's set, but its seed wouldn't match userCenter's phone seed.

Two non-blocking notes in the review (UserAvatar is dead code; avatarUrl-not-wired is correctly out of scope — don't touch). Everything else passes: tsc clean, palette locked, reduced-motion guard present, click-to-close preserved, MasonryShowcase filter correct.

Ping me when fixed — I'll re-diff. Not handing to QA until 🔴 is cleared.
