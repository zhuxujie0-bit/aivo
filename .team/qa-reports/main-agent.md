# QA Report: Static Mobile Audit — Authenticated App (`/agent/**`)
Date: 2026-06-21
Branch: origin/main (worktree `/tmp/szyqai-qa-main`, HEAD `7d5d94f`)
Type: STATIC, code-only (no dev server / browser). Mobile-focused.

## Summary
FAIL — the async/generation **core is robust** (excellent resume-poll machinery), but there are **4 Critical** issues (double-charge race in the main generator, an infinite spokesperson render-poll, a wrong-image data bug in AI tools), a **non-functional core feature** on the poster page, **dead controls** on several pages, and a real **mobile-navigation gap**: 数字人 (Avatar/spokesperson) and AI工具 have **no in-app entry point on mobile** (deep-link only).

## Coverage Checklist
Legend: ✅ deeply audited · ⚠️ mapped + spot-checked · ⬜ not reached

- ✅ `agent/inspiration/page.tsx` (6754L — full read, wiring + SSE + mobile)
- ✅ `agent/spokesperson/page.tsx` (1148L — full read)
- ✅ `agent/posterGeneration/page.tsx` (854L — full read)
- ✅ `agent/aiTool/{cutout,recolor,scene,upscale}/page.tsx` (real tools, full read)
- ✅ `agent/aiTool/page.tsx` (index/gallery) + `components/create/*` (CreateHero/Composer/AIToolGallery/MasonryShowcase)
- ✅ `agent/create/page.tsx`
- ✅ Nav shell: `components/Sidebar.tsx`, `MobileMoreSheet.tsx`, `HamburgerMenu.tsx`, `AgentMain.tsx`, `globals.css` mobile rules, `layout.tsx` viewport, `hooks/useIsMobile.ts`
- ✅ `aiTool/{inpaint,outpaint,product-swap,translate,viral-image}` — confirmed "Coming Soon" stubs (no logic)
- ⚠️ `agent/userCenter` (579L) — fetches all have `.catch`, layout `maxWidth:560`; clean spot-check
- ⚠️ `agent/asset` (458L) — `useIsMobile`, export fetch has `res.ok`+catch; auto-fill grid `minmax(240px,1fr)` reflows; clean
- ⚠️ `agent/invite` (428L) — fetch+catch; **see L5** re: `navigator.clipboard` guard
- ⚠️ `agent/pricing` → `PricingInner` (uses `useIsMobile`, grid→1col); `agent/landing` → redirect (fine)
- ⚠️ `agent/{brand,guide,support,notifications,aup,privacy,terms}` — static doc/content pages, no async, no fixed-width overflow spotted
- ⬜ `components/Pay/*` wallet panel internals, `AccountModal`, `FeedbackModal` internals (only entry points checked)

---

## Issues Found

### 🔴 Critical (blocks ship)

**C1 — Double-tap can double-charge the main generator (no synchronous in-flight latch)**
- Location: `agent/inspiration/page.tsx` `handleGenerate` L2596/2614, `handleGenerateWithPrompt` L2780, `handleMakeVideo` L2985, `handleGenerateDetailPage` L3091
- Expected: a second fire in the same frame is dropped synchronously.
- Actual: every guard is the **React state** `isGenerating` (`if (isGenerating) return`) and the button `disabled={busy}` (L5551) is state-bound. State updates are async, so two events in one frame (key-repeat / Enter+click at L5251-5253) both see `isGenerating===false` and both proceed to the charging endpoints (`generate-stream`, `generate-ark/veo3`, `generate-detail-page` charges `perSection*maxSections` upfront) → duplicate jobs / double charge.
- Root cause: no `useRef` latch; the only guard is async state.
- Fix: `const inFlightRef = useRef(false)` set/cleared synchronously at the top of each generate entry point; gate on it.
- Owner: @frontend-dev

**C2 — AI-optimization path: charging-window race + zero loading feedback**
- Location: `agent/inspiration/page.tsx` L2662-2683 (intent gate runs *before* `setIsGenerating(true)` at L2709)
- Expected: latch set + loading bubble shown before any await.
- Actual: the `await fetch("/api/chat")` intent gate + dual `expand-prompt` calls (L2728-2731) run before `isGenerating` is set and before any loading bubble — several hundred ms where the button is enabled and nothing happens. Widens the C1 race (duplicate bubbles + 2× LLM calls) and is a UX dead-zone inviting a second tap.
- Fix: set the in-flight latch + push the loading bubble before the intent-gate fetch; clear on chat-reply early return.
- Owner: @frontend-dev

**C3 — Spokesperson render poll can spin forever; non-transient errors swallowed**
- Location: `agent/spokesperson/page.tsx` `startPolling` L370-393
- Expected: poll terminates on failure / after a time ceiling and surfaces an error.
- Actual: the 4s interval only clears on `status==="COMPLETED"`/`"FAILED"`. If `/api/video-status` stays `IN_PROGRESS`, or returns a 400/500 with no `status` field, none of the terminal branches fire → polls forever, Step 5 shows "正在合成…" with no timeout, and the blanket `catch {}` (L389) eats every non-OK response.
- Root cause: terminal detection keyed on two exact strings + no max-attempt/elapsed cap + blanket catch.
- Fix: add an attempt/elapsed ceiling that clears the interval and sets an error; treat a no-`status` body / repeated HTTP errors as terminal failure.
- Owner: @frontend-dev (poll logic) — confirm @api-dev `video-status` error shape

**C4 — AI tools process the WRONG image after a failed second upload (`imageUrl` never reset)**
- Location: `aiTool/cutout/page.tsx:23-37`, `recolor:35-49`, `scene:33-47`, `upscale:28-43` (all four)
- Expected: a new upload invalidates the previous result/url.
- Actual: `handleFile()` resets `error/result/preview` but **never `imageUrl`**. Upload A succeeds (`imageUrl=A`); upload B fails → preview shows B, error shows, but `imageUrl` is still **A**, and Generate (gated on `imageUrl`) stays enabled and silently processes **A**.
- Root cause: missing `setImageUrl(null)` at top of `handleFile`.
- Fix: `setImageUrl(null)` as first line of `handleFile` (re-set only on success) in all four pages.
- Owner: @frontend-dev

### 🟠 High (should fix before ship)

**H1 — Mobile: 数字人 (Avatar) and AI工具 have NO in-app entry point**
- Location: `components/Sidebar.tsx` L199-201 (mobile nav filters `navItems` to only `/agent/create` + `/agent/asset`); `MobileMoreSheet.tsx` (account/notifications/feedback/support/theme/lang/legal only); `HamburgerMenu.tsx` (same, no feature links)
- Expected: every feature area reachable on a phone.
- Actual: mobile bottom-nav shows Create + Assets + Wallet + VIP + More. AI工具 is intentionally desktop-only (comment L197-198) and 数字人 is dropped entirely. The More sheet and desktop hamburger contain no link to either. Spokesperson + AI tools are deep-link-only on mobile.
- Fix: add 数字人 (and ideally AI工具) to the mobile bottom-nav or the More sheet.
- Owner: @frontend-dev

**H2 — Poster: "上传爆款参考内容" dropzone is non-functional (core feature broken)**
- Location: `agent/posterGeneration/page.tsx` L212-247
- Expected: the viral-reference upload (the page's whole premise) captures a file and feeds `/api/generate`.
- Actual: the first dropzone has `cursor:pointer` + a “+” icon but **no onClick and no file input**; only the second "product asset" dropzone (L253, `productFileRef`) is wired. The reference is never captured or sent.
- Fix: wire a file input + upload and pass the reference into generation.
- Owner: @frontend-dev

**H3 — Poster: multiple dead controls (no handlers)**
- Location: `posterGeneration/page.tsx` "做同款/Make Similar" L698-713; chat bar 新对话/历史记录/收起 L495-514; AiTool top-bar 队列任务/邀请好友/历史记录/下载文件 L176-191 (desktop-only)
- Expected: each `cursor:pointer` control does something.
- Actual: rendered as buttons, no `onClick` → silent no-ops.
- Fix: wire handlers or remove. Owner: @frontend-dev

**H4 — Poster: chat option failure is unrecoverable and silent**
- Location: `posterGeneration/page.tsx` `handleSelectOption` L127-150; buttons `disabled={selectedOption!==null}` L621
- Actual: no `res.ok` check; `catch` "falls through" silently (L143). On `/api/generate` failure the gen bubble shows the placeholder gradient forever (L683) and all four option buttons stay permanently locked — no retry path.
- Fix: surface error + re-enable selection / add retry. Owner: @frontend-dev

**H5 — AI超清/Enhance calls the wrong endpoint (does 4× upscale, not enhancement)**
- Location: `aiTool/upscale/page.tsx` `handleGenerate` L59-75 vs index L12 (`/agent/aiTool/upscale?mode=enhance`)
- Actual: page relabels to "去噪·锐化·细节还原" when `isEnhance`, but `handleGenerate` **hardcodes** `fetch("/api/ai-tool/upscale")` (aura-sr 4×). The purpose-built `/api/ai-tool/enhance` route (clarity-upscaler) is never called by any UI. Users get a resolution bump, not the advertised enhancement.
- Fix: `const route = isEnhance ? "/api/ai-tool/enhance" : "/api/ai-tool/upscale"`. Owner: @frontend-dev

**H6 — AI tools `handleDownload`: no try/catch, no `res.ok` check → corrupt download as "success"**
- Location: `cutout:71-83`, `upscale:77-89`, `recolor:83-95`, `scene:81-93`
- Actual: network reject = unhandled, no feedback. A 500 JSON error body still passes `res.blob()` and saves a `.png/.jpg` whose bytes are the error JSON.
- Fix: try/catch + `if(!res.ok){setError(...);return;}`. Owner: @frontend-dev

**H7 — AIToolGallery routes every card to the index (intent lost; stubs look live)**
- Location: `components/create/AIToolGallery.tsx:156` (`onToolClick?.(tool.key)`) + `create/page.tsx:79` (`onToolClick={() => router.push("/agent/aiTool")}`)
- Actual: `tool.key` is ignored — all 6 cards go to `/agent/aiTool`. Real deep-linkable tools (cutout, scene) land on the index; Coming-Soon stubs (inpaint, product-swap) show no badge then dump the user on an index that doesn't list them; 爆款图片/视频复刻 have no destination. Desktop-only (gallery hidden on mobile).
- Fix: map `tool.key → href`; mark/hide stubs. Owner: @frontend-dev

**H8 — Expired session shows raw JSON-parse error instead of re-auth (no 401 path)**
- Location: all `handleFile/handleGenerate/handleDownload` in the four tool pages; `CreateComposer.handleFiles`; spokesperson `postJSON` (shows raw `"no user"`)
- Actual: `middleware.ts` redirects expired `/api/*` to `/login` returning HTML; `await res.json()` throws → `setError(String(e))` renders `SyntaxError: Unexpected token '<'…`. No 401 handling anywhere.
- Fix: detect 401/redirect → route to `/login`; otherwise show a localized message. Owner: @frontend-dev (+ confirm middleware behavior @api-dev)

**H9 — Spokesperson: paid actions not disabled in flight → double-tap double-charge**
- Location: `agent/spokesperson/page.tsx` `handleRender` L333, `handleTTS` L300, `handleCloneVoice` L273 (+15), `handleRewrite` L245, `handleExtract*` L185/210
- Actual: none bind `disabled` to `busy`; the `<BusyOverlay>` (L472) only paints next render, so a same-frame double-tap fires the handler twice before the overlay covers it → duplicate server charge (`chargeForGeneration`).
- Fix: `disabled={busy}` on every action button in addition to the overlay. Owner: @frontend-dev

**H10 — Spokesperson: in-flight jobs not resumed on refresh; mount spams new job rows**
- Location: `agent/spokesperson/page.tsx` mount effect L125-135
- Actual: every load `POST /api/spokesperson/jobs` creates a brand-new job and never reads back an in-flight one. `jobIdRef`/`falRequestId` are memory-only, so a refresh during Step 5 loses the spinner + requestId → a charged render becomes unrecoverable. Each mount also leaves an empty job row.
- Fix: on mount list jobs; if one is `rendering` with a `falRequestId`, jump to Step 5 + `startPolling` instead of creating. Owner: @frontend-dev (+ @api-dev jobs list contract)

**H11 — Inspiration: `useIsMobile` flashes desktop layout on phones**
- Location: `hooks/useIsMobile.ts` (`useState(false)` then effect); consumed at inspiration L818, gating layout L3736/3896/5621/6488
- Actual: first client/SSR paint is always the desktop tree (420px panel + canvas), then flips to mobile after mount — visible flash / layout shift on every load at ≤360px.
- Fix: initialize from a synchronous `matchMedia` read, or render a neutral shell until `mounted`. Owner: @frontend-dev

**H12 — Inspiration: Knowledge-Base modal `width:480` overflows narrow phones**
- Location: `agent/inspiration/page.tsx` L3775 (`width:480`, no `maxWidth`); trigger not gated to desktop
- Actual: at 320/360/393px the dialog is wider than the viewport → horizontal scroll / clipped controls.
- Fix: `width: min(480px, 92vw)`. Owner: @frontend-dev

**H13 — Inspiration: multi-image result actions always target image[0] on mobile**
- Location: `agent/inspiration/page.tsx` result card L4483 (`batchSelectedUrl = … ?? msg.images[0]`); mobile grid tap L4521 sets only `mobileModalImage`, never `selectedImage`
- Actual: on a 2×2 result the "继续编辑"/"直接生成视频" buttons (L4531/4556) always act on the first image on mobile — user can't iterate/animate results 2-4. (Desktop targeting is correct.)
- Fix: on mobile thumbnail tap also `setSelectedImage(url)`. Owner: @frontend-dev

### 🟢 Medium / Minor

**M1 — Inspiration 详情图 not resumable + charged upfront for all sections** (`inspiration` L3091; route charges `perSection*maxSections` upfront, refunds only on failure). Navigate away mid-stream → later sections lost from chat while charged for the full set; the id-less loading bubble becomes a generic note (L1902-1913). Fix: persisted asset handle + resume poll, or charge per delivered section. Owner: @frontend-dev + @api-dev.

**M2 — Inspiration expand-prompt loading bubble → false "still generating" note on reload** (L2714 pushes id-less loading bubble during prompt-shaping; reload rewrites it to "上次的图片仍在后台生成…" though nothing is generating). Fix: tag pre-generation bubbles so the resume sweep drops them. Owner: @frontend-dev.

**M3 — No `env(safe-area-inset-bottom)` anywhere** — composer (`inspiration` L3736 `calc(100dvh-60px)`) and the mobile bottom-nav (`Sidebar.tsx` L182-195, `height:60`, no inset) can sit under the iPhone home indicator. `globals.css` mobile rule (L285) reserves only `padding-bottom:60px`. Fix: add safe-area padding to the nav + composer + content clearance. Owner: @frontend-dev.

**M4 — Poster: `Promise.all` discards all results on any partial failure** (`handleToolGenerate` L108-117, up to 10 parallel `/api/generate`; one reject → all successes lost). Fix: `Promise.allSettled`. Owner: @frontend-dev.

**M5 — Poster: model picker + credit cost are decorative** (`model` state L68 never sent; payload only `prompt/imageUrl/ratio` L113; button advertises `imageCount*150 算力` L425 but `/api/generate` does no `chargeForGeneration`). Fix: send `model` + charge server-side, or drop the misleading controls. Owner: @frontend-dev + @api-dev.

**M6 — Composer can generate before in-flight uploads finish** (`CreateComposer.tsx:740` disabled only on `!hasText`; `uploadedUrls` filters nulls → product image silently dropped if 生成 pressed mid-upload). Fix: also disable while any `uploads[].uploading`. Owner: @frontend-dev.

**M7 — Upload errors generic; server reason discarded** (all four `handleFile` + `CreateComposer.handleFiles` check only `data.url`, show flat "上传失败"; `/api/upload` returns specific `{error}` e.g. "image too large (max 25MB)"; no client size/type pre-check, so a 30MB file uploads fully before failing). Fix: surface `data.error` + lightweight client guard. Owner: @frontend-dev.

**M8 — Raw error strings shown to users** (`cutout:67/upscale:73/recolor:79/scene:77` `setError(String(e))`; routes return `{error:String(err)}`) → `TypeError: Failed to fetch` / raw fal SDK text in the UI (minor info leak). Fix: map to localized message, log detail to console only. Owner: @frontend-dev.

**M9 — Spokesperson: "更短/shorter" rewrite passes current length as target** (`handleRewrite` L259 sends `targetSeconds: estSeconds||undefined`; after first rewrite `estSeconds` is current length). Fix: omit `targetSeconds` for the `shorter` tone. Owner: @frontend-dev.

**M10 — Two distinct viewport/input bugs (correction to earlier reconciliation)** — `layout.tsx` L5-8 sets `maximumScale:1`. (a) **Android / non-iOS:** this disables pinch-zoom site-wide = WCAG 1.4.4 violation. (b) **iOS Safari 10+ deliberately IGNORES `maximum-scale`** for accessibility — so the lock does NOT suppress the focus-zoom, which means the <16px inputs flagged below **still zoom-on-focus on iPhone** and are real functional mobile bugs, not "readability-only." NOTE: this is a static read; the exact per-OS behavior was not browser-verified, but the fix is identical under either interpretation. Fix: remove `maximumScale:1` AND bump all sub-16px inputs to `fontSize:16`. Owner: @frontend-dev.

**M11 — Sub-16px inputs (iOS focus-zoom) + small touch targets across mobile** — Inputs/textareas <16px that focus-zoom on iOS (see M10): spokesperson `inputStyle`/`taStyle` 14px (L919/926), poster prompt textarea 13px (L386), aiTool recolor/scene prompt textareas 13px (L145/143), inspiration composer 13px (L5243) + KB `<select>` 13px (L3788). Touch targets <44px: spokesperson voice pills ~34px (L643), steppers 26px (L853), GhostBtn ~38px; poster model buttons ~30px (L303), ratio grid 5-col (L348-360); aiTool recolor/scene preset chips ~36px (L156/157). Fix: inputs→16px, tap targets→44px min-height. Owner: @frontend-dev.

**Minor / Low:**
- L1 — Inspiration: no user-facing **cancel** for in-flight generation (only AbortController on poll timeout). By-design-ish; consider a stop affordance. (`inspiration` L2897-2948)
- L2 — Dead controls (desktop): `CreateComposer` 查看示例 L449-460, 人脸资产 buttons L802/L814; `aiTool/page.tsx` floating Help L312-335 (comment admits "no action"); poster `showQueuePanel` state L71 unused.
- L3 — Download buttons not disabled during download (all four tool pages) → double-tap downloads twice.
- L4 — Drag-drop accepts any file type without feedback (cutout L105 / recolor L114 / scene L112 take `files[0]` unfiltered → broken `<img>` preview, relies on server reject).
- L5 — `invite/page.tsx:56` `navigator.clipboard.writeText(...).catch(...)` — if `navigator.clipboard` is undefined (insecure context / old mobile browser) this throws synchronously and the `.catch` won't catch it. Fix: guard `navigator.clipboard?`.
- L6 — `prefers-reduced-motion` only scoped to `[data-login-bg]` (globals.css L259); the AgentMain background `<video>` (autoplays in dark mode, `AgentMain.tsx` L30-53), inspiration spinners (L5575), and shimmer/tour pulses are not gated.
- L7 — Inspiration result `<video>` card logs verbose metadata/errors to console on every load (L4615-4634) — shipped debug noise.
- L8 — `posterGeneration` `URL.createObjectURL` preview (L87) never `revokeObjectURL`'d — minor leak.
- L9 — Sidebar desktop QR popup `showQR` defaults `true` (shows on every desktop load); Bell/API/Hamburger are clickable `<svg>`/`<span>` without `role`/keyboard (desktop-only a11y).

---

## Checked and Found CLEAN (so we know it was exercised)
- **Inspiration async core** — video/image resume-poll (`pollVideoJob` L1642, `pollImageJob` L1777, `resumeVideoJobs` L1866): per-request AbortController + timeout, consecutive-fail caps, dedup-by-id, timers cleared in `finally`, no late-event clobber (patches target by `loadingId`). SSE parsing buffers on `\n`, pops incomplete line, `JSON.parse` in try/catch. Upload flow status-checked with optimistic cleanup + `revokeObjectURL`. Download paths all try/catch with `window.open` fallback. `from=create`/sessionStorage handoff parsed in try/catch, cleared after read, query stripped via `replaceState`. localStorage + debounced Supabase persistence with `beforeunload` flush.
- **Spokesperson** — interval hygiene otherwise correct (cleared on unmount/new-poll/terminal/reset; no leak); every handler has try/catch + `finally` clearing `busy`; endpoint methods/payloads match routes; no horizontal overflow (`maxWidth:960`, `flexWrap`, video `maxWidth:100%`).
- **AI tools** — all four Generate buttons single-fire (disabled while `loading/uploading`, early-return); endpoint/method/payload parity with routes; `useIsMobile` adopted (grid→1col, fixed result panels, bottom-nav padding); composer dropdowns render as centered fixed modals on mobile with backdrop + `overscrollBehavior:contain`; aiTool index honors `prefers-reduced-motion`; all gallery/tool-demo image assets exist on disk; `MasonryShowcase` fetch has catch + unmount guard.
- **Stubs** — inpaint/outpaint/product-swap/translate/viral-image are clean "Coming Soon" placeholders.
- **globals.css** mobile rule correctly resets `.agent-main` margin via `!important` (beats the inline `marginLeft:85`) and wraps the `.pill-row`.

## Recommendation
[x] Send back to devs — fix C1-C4 + H2/H4/H5 before any mobile ship.
[ ] Ready to merge
[ ] Escalate to Winston (escalate only if the mobile-nav gap H1 is a product decision rather than a bug)

## Messages to send
- @frontend-dev: C1/C2 double-charge race (one `useRef` latch fixes both) — main-agent.md
- @frontend-dev: C3 spokesperson infinite render-poll — main-agent.md
- @frontend-dev: C4 AI-tool wrong-image after failed upload — main-agent.md
- @frontend-dev: H2 poster viral-reference dropzone non-functional; H5 Enhance wrong endpoint — main-agent.md
- @frontend-dev: H1 mobile nav has no entry for 数字人 / AI工具 — main-agent.md
- @api-dev: confirm `video-status` error shape (C3) + `spokesperson/jobs` resume contract (H10) — main-agent.md
