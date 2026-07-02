# Code Review: SeedDance → Volcengine Ark (direct), flag-gated
Date: 2026-06-16
Branch: feat/seeddance-ark
Diff: origin/main...feat/seeddance-ark (6 files, +477/-9)

## Verdict
**CHANGES REQUESTED** — one reachable regression lands ON MERGE (flag-off): the multimodal auto-select flow (lipsync / 数字人 / 首尾帧) is now hijacked to `/api/generate-ark`, which silently drops audio/video inputs (or hard-400s) and violates the plan's non-goal #1. Everything else (auth, secrets, SSRF, charge/refund, flag-off byte-equivalence on the single-image/text paths, tsc) is clean.

## Skills run
- /code-review: full dimensional pass — correctness, reuse, pattern adherence, brand lock, the two deliberately-different frontend endpoint patterns. One 🔴 (item 4), two 🟡, two 🟢.
- /security-review: 0 Critical / 0 High / 0 Medium / 2 Low. `ARK_API_KEY` env-only and never logged/returned; SSRF allowlist applied to images+audio+video; charge-once+refund correct. No secret leakage. PASS.

## Findings

### 🔴 Blocking (must fix before QA)

1. **Multimodal auto-select flow hijacked to Ark — breaks lipsync / 数字人 / 首尾帧 on flag-off** — `src/app/agent/inspiration/page.tsx:1712`
   - Owner: **@frontend-dev**
   - **What:** `handleGenerateMultiModalVideo` previously always POSTed to `/api/generate-video` (the fal auto-select route). The new line makes it route to `orchestration.backendRoute` (= `/api/generate-ark`) whenever `wf.videoModel === "seeddance"`:
     ```
     const videoSubmitRoute = wf.videoModel === "seeddance" ? orchestration.backendRoute : "/api/generate-video";
     ```
   - **Reachable — not an edge case.** `videoModel` defaults to `'seeddance'` (`useWorkflow.ts:22`) and is orthogonal to `useGenerateVideo`, which is purely input-driven (`videoRouting.ts` / `deriveVideoRoute`: video+audio → lipsync, 1img+audio → talkingAvatar, ≥2img → firstLastFrame). So the **default** model + any audio / reference-video / ≥2-image upload enters this branch. The user does not even have to pick seeddance.
   - **Why it matters (flag-off = the state that ships on merge, before any flag flip):** `/api/generate-ark`'s fal fallback builds its input from `images` only — it **drops `audioUrl` and `videoUrl` entirely** (route.ts:106-114, no audio/video keys). Two failure flavors:
     - **Charged-for-garbage:** lipsync (视频配音/对口型) and 数字人口播 lose their core audio/video inputs → user is charged 50 算力 and gets an unrelated seeddance text/image clip instead of the requested feature.
     - **Hard 400:** `/api/generate-video` requires no prompt (`generate-video/route.ts:48` — any input suffices), so empty-prompt lipsync works today. `/api/generate-ark` requires `prompt?.trim()` (route.ts:43) → returns `400 "Prompt is required"` for a text-less lipsync request, killing the feature outright.
   - **Plan conflict (escalated to Winston):** plan §5 asked seeddance to "carry image + reference video + reference audio into Ark," but non-goal #1 explicitly says "Do NOT consolidate the other fal multimodal models (lipsync / hedra avatar / kling / Veo3 first-last-frame) into Ark — they keep working as-is." Line 1712 is frontend-dev's literal §5 attempt colliding with non-goal #1. Non-goal #1 ("avoid breakage") is the stronger constraint → the safe fix wins, but "seeddance multimodal → Ark" is thereby **deferred**, which is Winston's product call, not a silent reviewer decision.
   - **Fix:** revert line 1712 so the multimodal auto-select flow always targets the fal route:
     ```
     const videoSubmitRoute = "/api/generate-video";
     ```
     (The provider plumbing added in this handler at 1730-1733/1747 is then harmless: `/api/generate-video` returns no `provider`, so `providerParam=""` and the poll infers fal from the model id. Leave it or remove it — cosmetic.) The intended seeddance→Ark switch is fully delivered by the *other two* edited paths (main generate flow `page.tsx:1961` and `handleMakeVideo` `page.tsx:2146`), which are single-image/text and correct — see Checks.

### 🟡 Should fix
1. **算力 charge ≠ displayed cost on the hijacked path** — `page.tsx:1734` vs `route.ts:78` — the multimodal toast shows `videoRoute.cost` (45 lipsync / 55 avatar / 50 firstLastFrame) but `/api/generate-ark` always charges `SEEDANCE_COST = 50`. Also `/api/generate-ark` returns no `cost`, so the "已提交" toast silently no-ops on that path. **Reverting the 🔴 fixes this too** (path returns to `/api/generate-video`, which returns the matching cost). Owner: @frontend-dev.
2. **Verbose error passthrough** — `src/app/api/generate-ark/route.ts:127` returns `String(err)`, which on an Ark failure can surface the upstream Ark response body to the client. No secret (key lives only in the header), but it leaks upstream internals. Pre-existing pattern across the generate routes; tighten to a generic message if touched. Owner: @api-dev.

### 🟢 Nice to have / nits
1. `getArkTask` JSON typing (`ark-video.ts:155`) hand-narrows `content.video_url`; fine, but a malformed `content` (e.g. array) would just yield `IN_PROGRESS`/no-url rather than throw — acceptable, noting for future hardening.
2. `clampArkDuration` clamps to 3–12 while the fal fallback's `toSeedDuration` treats <4 or >15 as `"auto"` — minor cross-path duration drift between ark/fal, invisible to users. No action.

## Checks
- [x] `tsc --noEmit` passes — clean (exit 0) on the branch.
- [x] New protected route registered — `/api/generate-ark` is covered by the existing `/api/generate` prefix in `src/proxy.ts:5` (`startsWith('/api/generate')` matches `/api/generate-ark`). `proxy.ts` is Next 16's renamed middleware convention (exports `proxy()` + `config.matcher`), is **unchanged by this branch**, and the app runs auth-gated in prod — so the route inherits the working gate. Unauthenticated → 302 `/login`. **PASS.** (If `proxy.ts` were ever found not-live, that's a pre-existing app-wide hole, not introduced here.)
- [x] No new colors/fonts outside brand lock — frontend diff adds only logic + comments; the one new UI nudge (3592-3602) reuses `rgba(107,78,255,...)` (the locked `#6B4EFF`) and `'Noto Sans SC'`. PASS.
- [x] No needless duplication — the fal SeedDance block duplicated into `generate-ark` is the **sanctioned safety anchor** (api-dev's deliberate choice; `generate-seeddance/route.ts` kept untouched as source of truth). Acceptable per plan.
- [x] Edits to shipped files don't break existing callers:
  - `video-status/route.ts` — provider discriminator (`provider==="ark"` OR model-without-`/`) leaves the fal path byte-for-byte; fal model ids contain `/` so they never mis-route. PASS.
  - `workflow.ts` — `deriveOrchestration` stays pure/client-safe; seeddance→`/api/generate-ark` in both flag states (route picks ark vs fal). Veo3 unchanged. PASS.
  - main generate flow (`page.tsx:1961`) + `handleMakeVideo` (`page.tsx:2146`) — single-image/text seeddance; bodies (`prompt`/`imageUrl`/`imageUrls`/`duration`/`ratio`/`resolution`) are the exact superset `/api/generate-ark` normalizes, and under flag-off produce byte-for-byte the old fal seeddance call. **These two are the correct seeddance→Ark targets.** PASS.

## Security (focused on diff)
- `ARK_API_KEY` read only from `process.env` (`ark-video.ts:99,145`); never logged (logs: taskId / status / sliced requestId only), never in any response. PASS.
- SSRF: every reference URL (images + audioUrl + videoUrl) checked via `isAllowedImageHost` before charge/branch (`route.ts:63-72`; allowlist = https + fal-suffix, `url-allowlist.ts:15-24`). PASS.
- Credit: charged once before the branch (`route.ts:78`); refunded on submit failure in both ark (98) and fal (120) paths. PASS.
- LOW: no per-user ownership check on `requestId` in `/api/video-status` (authed user could poll another Ark/fal task id) — pre-existing for fal too; `id` is encodeURIComponent'd onto a fixed env base URL → no host-escape. Not introduced here.

## Re-review
Re-diff after @frontend-dev reverts line 1712; confirm the multimodal flow targets `/api/generate-video` again and nothing else regressed, then flip verdict to PASS and hand to @qa-tester.
