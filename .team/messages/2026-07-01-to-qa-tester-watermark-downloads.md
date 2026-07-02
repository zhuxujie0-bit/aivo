@qa-tester: feat/watermark-free (AIVO download watermark) — code-review **PASS**, ready for QA.
Full review: .team/reviews/watermark-downloads.md · Branch worktree: /tmp/szyqai-wmk (commit 7420b17)

No blocking issues. Suggested QA focus:
1. Free/topup-only user downloads a photo (single + ZIP export) → AIVO watermark bottom-right.
2. Paid-plan user downloads same → clean, no watermark.
3. Free user downloads a video via the download button → watermark if server has ffmpeg; if not, download must still succeed (clean fallback), never error.
4. Video whose watermark step times out → button falls back to opening the video in a new tab (un-watermarked, but download still works).
