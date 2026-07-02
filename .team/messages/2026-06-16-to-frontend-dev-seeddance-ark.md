# @frontend-dev — feat/seeddance-ark: 1 🔴 blocking (do not pass to QA yet)

**Multimodal auto-select flow hijacked to Ark** — `src/app/agent/inspiration/page.tsx:1712`

The `wf.videoModel === "seeddance" ? orchestration.backendRoute : ...` change routes the lipsync / 数字人 / 首尾帧 auto-select flow to `/api/generate-ark`. Reachable via the **default** model (`videoModel` defaults to `seeddance`) + any audio/reference-video/≥2-image upload. On flag-off (ships on merge) the Ark route's fal fallback drops audioUrl/videoUrl → lipsync & 数字人口播 produce garbage (charged 50) or hard-400 (empty-prompt lipsync). Also violates plan non-goal #1.

**Fix:** revert line 1712 to `const videoSubmitRoute = "/api/generate-video";`
Your other two edits (main flow line 1961, handleMakeVideo line 2146) are the correct seeddance→Ark targets — leave those.

🟡 The same revert also fixes the cost mismatch (toast shows 45/55, route charges 50).

Full detail: `.team/reviews/seeddance-ark.md`. Ping me when fixed for re-review.
