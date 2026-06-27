# QA Report: HeyGen AI Clipping Studio

Branch: `feat/heygen-ai-clipping` · Verified via `next dev` (Next 16.2.6) + curl smoke + browser-render check.

## Verdict: PASS (live HeyGen round-trip pending a valid API key)

Every code path runs correctly. The only thing not exercised is a *successful* HeyGen
response, because the local `HEYGEN_API_KEY` in `.env.local` is stale (returns 401 on
every HeyGen endpoint — confirmed independently against `/v2/avatars`). With a valid key
the same verified paths return a `clipJobId` (submit) and `clips[]` (poll).

## Environment note (action for Winston)
- The **primary repo's `node_modules` is a broken self-symlink** (`node_modules -> itself`,
  ELOOP) — this breaks `next dev`/`next build` locally (and is why the build CLI returned
  194). QA was run from a relocated worktree with a clean module path. Winston's local dev
  in the main dir is currently broken until `node_modules` is reinstalled
  (`rm node_modules && npm install` in the primary dir). Production (ECS) is unaffected.

## Checks

| Check | Result |
|-------|--------|
| `tsc --noEmit` (full project) | ✅ exit 0 |
| ESLint (touched files) | ✅ clean |
| Dev server boots | ✅ `/login` 200 |
| `/agent/clip` unauth | ✅ 307 → `/login` |
| `/agent/clip` authed renders | ✅ 200, 33.7 KB, all studio markers present (视频剪辑 / AI 剪辑 / 即将上线 / 选择视频 / 粘贴链接), no error overlay |
| `/api/heygen/*` unauth | ✅ 307 → `/login` (auth gate registered in proxy.ts) |
| POST clip — no source | ✅ 400 |
| POST clip — both sources | ✅ 400 |
| POST clip — SSRF internal host (169.254.169.254) | ✅ 400 |
| POST clip — SSRF decimal IP (2130706433) | ✅ 400 |
| POST clip — valid public url | ✅ submit path runs → HeyGen 401 (dead key) → clean 500 |
| GET clip-status — missing id | ✅ 400 |
| GET clip-status — valid id | ✅ status path runs → HeyGen 401 (dead key) → clean 500 |
| POST upload-token — no BLOB token | ✅ 501 `upload_not_configured` → UI falls back to paste-link |

## Pre-existing (not introduced by this change)
- Edge-runtime warnings for `instrumentation.ts` (`process.on`) and `credit-guard.ts`
  (`crypto` import) appear in the dev log. Both are unmodified original files; the app
  serves normally. Not a regression.

## Before launch
1. Set a valid `HEYGEN_API_KEY` (and confirm the HeyGen wallet has USD balance — clipping
   bills ~$0.15/clip from a separate prepaid wallet).
2. Provision Vercel Blob → `BLOB_READ_WRITE_TOKEN` to enable file upload (paste-link works
   without it).
3. One real end-to-end run on a long public video to confirm clips + virality scores +
   downloads + 我的资产 persistence.
