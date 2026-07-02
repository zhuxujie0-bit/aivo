# Code Review: HeyGen voice-clone + cloned-voice TTS
Date: 2026-06-26
Branch: feat/heygen-voice-clone-api
Diff: origin/main...HEAD (4 files, +166/-39)

## Verdict
PASS (conditional) — no blocking code defect found; the PASS is gated on one
environment fact only: **the spokesperson routes must run on the long-lived
pm2/Node server, not Vercel.** See gating caveat below.

## Skills run
- /code-review (high effort): line-by-line + removed-behavior + cross-file +
  reuse/simplification/efficiency/altitude. Summary: no correctness 🔴; several
  robustness/contract 🟡. (Finder-agent results folded in.)
- /security-review (scoped to diff): SSRF model preserved, no new auth hole, no
  new endpoint. One pre-existing Low (verbose upstream-error passthrough).

## Gating caveat (confirm before merge — NOT a code bug)
`/api/voice-clone` sets `maxDuration = 120` and blocks the request up to ~80s
polling HeyGen. This is safe ONLY on the long-lived pm2 Node server (Singapore),
as the author states. But `CLAUDE.md` + MEMORY flag a **live P0: Vercel Hobby
silently caps functions at 60s.** If these routes are ever served by Vercel, the
clone poll is killed at 60s → broken feature. The charge is refunded on failure
so there is **no cost leak**, only an unusable clone. Winston must confirm prod
serves `/agent/spokesperson` from pm2. (tts route keeps `maxDuration = 60` and is
fast — fine either way.)

## Findings

### 🔴 Blocking (must fix before QA)
None.

### 🟡 Should fix
1. **Poll loop aborts on any transient HeyGen GET error** — `src/lib/heygen.ts`
   `cloneVoiceHeyGen` poll loop (~line 205-216). `heygenFetch` throws on ANY
   non-2xx. Inside `for(;;)` the GET runs up to ~27 times over 80s; a single
   transient 404/5xx (cold voice record, rate-limit, gateway blip) throws
   uncaught → the whole clone aborts (refund + 500) even though it would have
   succeeded. Suggest: wrap the per-iteration GET in try/catch and treat a
   transient failure as "keep polling until DEADLINE" rather than fatal.
   - Owner: @api-dev
2. **Clone id contract fallback can hand TTS a speech-incompatible id** —
   `src/lib/heygen.ts` `cloneVoiceHeyGen` returns `d.voice_id || cloneId`. The
   returned id is consumed verbatim by `/v3/voices/speech` `voice_id`. Happy path
   is correct *only if* the completed `GET /v3/voices/{id}` payload always carries
   `voice_id`. If it doesn't, the `|| cloneId` fallback returns the
   `voice_clone_id`, which speech may reject → every TTS for that clone fails.
   This is the one place the doc-verified contract is load-bearing — confirm
   `voice_id` is always present on completion, else fail loudly instead of
   falling back.
   - Owner: @api-dev
3. **Old MiniMax cloned ids in persisted jobs now misroute** — provider routing
   is `isPresetVoice(id) ? MiniMax : HeyGen`. Any pre-existing MiniMax
   `custom_voice_id` ("VoiceXXXX") saved in a spokesperson job (persisted via
   `/api/spokesperson/jobs/{id}`, see `page.tsx:313`) is not a preset, so on
   resume it routes to HeyGen TTS and fails. Migration/transient only (clones are
   session-scoped, jobs are recent) — non-blocking, but note it.
   - Owner: @api-dev

### 🟢 Nice to have / nits
- `rehostAudioToFal` (`spokesperson.ts`) has no fetch timeout and no response
  size cap — if the HeyGen audio host stalls, the TTS request hangs (no
  serverless cap to bail it on pm2), and the whole body is buffered into a
  Uint8Array unguarded. Add an `AbortController` timeout.
- `synthesizeSpeechHeyGen` re-clamps `speed` that `synthesizeSpeech` already
  clamped — the `Math.min(2, Math.max(0.5, …))` expression is duplicated across
  the two files; harmless but drift-prone if the range changes.
- Poll `DEADLINE`/`INTERVAL` are inline magic numbers — fine, minor.
- `voiceName = engintel-clone-${Date.now().toString(36)}` — comment says
  "collision-resistant" but two clones in the same ms collide. Harmless if HeyGen
  allows duplicate voice_name; tighten the comment or add a random suffix.
- `isValidVoiceId` regex `/^[A-Za-z0-9 ()_一-龥-]{2,80}$/` omits `/`, though the
  comment says HeyGen ids are "alphanumeric with -/_". If a real HeyGen id ever
  contains a char outside the class, a valid clone is rejected at the TTS gate
  (400) — confirm HeyGen's id charset.
- `speed` is passed to `/v3/voices/speech` — confirm HeyGen TTS accepts a `speed`
  field there (the doc-verified shape was text + voice_id → audio_url).
- `previewText` is now unused (eslint-disabled, kept for call-site compat) — fine.
- Security (Low, pre-existing): both routes return `{ error: String(err) }` and
  `heygenFetch`/clone errors embed the upstream HeyGen response body
  (`JSON.stringify(submit)` can include the fal audio URL). Leaks upstream detail
  to the client; matches the existing avatar pattern, not introduced here.

## Checks
- [x] tsc --noEmit passes (ran on branch, exit 0)
- [x] No new protected routes (no middleware change needed — confirmed)
- [x] No new colors/fonts (no UI/style changes in diff)
- [x] No needless duplication — provider routing reuses `isPresetVoice`; re-host
      reuses `fal.storage`; SSRF reuses `isAllowedImageHost`
- [x] SSRF model preserved — re-host fetches HeyGen-origin URL (not user input)
      and emits a fal.media URL that satisfies the downstream fal-host allowlist
- [ ] pm2 (not Vercel) confirmed for spokesperson routes — OPEN, Winston to confirm
