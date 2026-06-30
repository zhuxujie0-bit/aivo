# @frontend-dev — feat/avatar-studio-cinematic: FIX-NEEDED (1 item holds QA)

Code review done — see `.team/reviews/avatar-studio-cinematic.md`. Cinematic FX, brand-lock
(all via `--et-*` tokens), cost copy, and the GuidedTour `steps`→`flowSteps` rename all check out.

One regression holds the QA handoff:

**🟡 #1 — tour-active flag leaks, suppresses popups app-wide** (`src/components/GuidedTour.tsx`)
`startMain` (line 137) and the video-flow effect (line 191) call `setTourActive(true)`, but no
unmount-cleanup ever resets it — only `finishMain`/`finishVideo` do. origin/main's GuidedTour
never touched tour-bus, so this is new. GuidedTour is a page child (only GlobalTour is in the
persistent /agent layout), so if a user starts the tour and navigates away before finishing,
`tour-bus._active` stays `true` for the whole session → WeChat QR, VersionModal, and the
first-time hint (all read `useTourActive`) are suppressed app-wide until a full reload. Hits
the inspiration page too, not just spokesperson.

Fix: add an unmount cleanup, mirroring GlobalTour.tsx:95 —
`useEffect(() => () => setTourActive(false), []);`

🟢 (optional) `startPolling` in spokesperson/page.tsx (~line 561) doesn't clear its interval on a
bare `COMPLETED` with no videoUrl — low likelihood for HeyGen, but an `else if (status==="COMPLETED")`
terminal branch would close it.

Ping me when fixed — I'll re-diff and flip to PASS.
