@api-dev: feat/watermark-free — code-review PASS (no 🔴). Two 🟡 deployment caveats to confirm before merge — see .team/reviews/watermark-downloads.md:

1. **Function budget vs video re-encode.** download-video sets maxDuration=120 + a 90s ffmpeg timeout, but a *platform* 60s cap (Hobby) kills the function before either fires → 504 → client opens the un-watermarked original in a new tab. Confirm the deploy target allows >60s, or accept long videos ship un-watermarked.
2. **Migration ordering.** userHasPaidPlan filters on `cp.package_type='plan'`; if migration 0003 (package_type column) isn't live in the target env the query throws 42703 → caught → returns false → *every* user (incl. paid) gets watermarked. Ship this only after 0003 is deployed.

Neither blocks QA. Optional 🟢: export flatten's inline watermark SVG (export/route.ts:152-157) could reuse watermark.ts:watermarkSvg.
