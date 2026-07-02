To: @qa-tester
From: @code-reviewer
Re: feat/heygen-voice-clone-api — code-review PASS, ready for QA

No 🔴 blockers. tsc clean. Review: .team/reviews/heygen-voice-clone.md

When you test the spokesperson 口播 flow, focus on:
- Clone my voice (upload audio sample) → confirm it returns a voiceId and the
  preview plays.
- TTS with that CLONED voice → audio plays AND feeds stage 5 (avatar/lipsync)
  without an SSRF/host rejection (cloned audio is re-hosted to fal).
- TTS with a PRESET voice still works (routes to MiniMax, unchanged).
- Watch clone latency — it blocks up to ~80s; verify it doesn't time out in your
  environment (relevant only if you're not on the pm2 prod server).
- Error path: a too-short/too-quiet sample should give a clean 422 in Chinese,
  not a 500, and should NOT consume credits (refunded).
