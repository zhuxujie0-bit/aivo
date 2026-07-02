To: @api-dev
From: @code-reviewer
Re: feat/heygen-voice-clone-api — code review PASS (conditional), no 🔴

Full review: .team/reviews/heygen-voice-clone.md

No blocking defect — but 3 🟡 worth a look before this hardens in prod:

1. Poll loop in `cloneVoiceHeyGen` (heygen.ts) aborts the whole clone if any
   single `GET /v3/voices/{id}` returns non-2xx (heygenFetch throws, loop has no
   try/catch). A transient 404 right after submit, or one 429/5xx in the ~27-poll
   window, fails an otherwise-good clone. Suggest per-poll try/catch that keeps
   polling until DEADLINE.
2. `return d.voice_id || cloneId` — if the completed payload ever lacks
   `voice_id`, you hand the `voice_clone_id` to `/v3/voices/speech`, which likely
   rejects it → all TTS for that clone 500s. Confirm `voice_id` is always present
   on completion; if not, throw instead of falling back.
3. Migration: any pre-existing MiniMax `custom_voice_id` ("VoiceXXXX") saved in a
   spokesperson job now routes to HeyGen TTS on resume → fails. Decide if that
   needs handling.

Nits (non-blocking): `rehostAudioToFal` has no fetch timeout/size cap; duplicate
speed-clamp across the two files; `isValidVoiceId` regex omits `/`.

One thing for Winston, not you: the 80s blocking clone poll + maxDuration=120 is
only safe on the pm2 server — if Vercel ever serves these routes, the 60s P0 cap
kills the clone. Flagging so prod hosting is confirmed.
