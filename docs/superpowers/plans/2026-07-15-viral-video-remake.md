# 爆款视频复刻 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Aivo AI 工具箱中上线基于 Kling 3.0 Motion Control 的“爆款视频复刻”，完成参考动作视频与人物图片上传、服务端计费报价、异步生成、状态轮询和资产保存。

**Architecture:** 页面只调用 Aivo 专用报价与提交接口；服务端用独立领域模块生成 Kling 输入、签发报价并计算费用，再通过 `ViralVideoProvider` 适配器调用 fal。任务继续复用 `/api/video-status`、`generated_assets` 和后台 sweeper，供应商实现可在不修改页面和业务路由的情况下替换。

**Tech Stack:** Next.js 16 App Router、React、TypeScript、`@fal-ai/client`、Node `crypto`、ffmpeg-static、PostgreSQL `generated_assets`、Node test runner。

## Global Constraints

- 用户侧名称统一为“爆款视频复刻”，首版只做人物动作复刻。
- 模型固定为 `fal-ai/kling-video/v3/standard/motion-control`，输出档位为 720P。
- 参考动作视频必须为 `3-30` 秒且不超过 `100MB`；人物图片不超过 `25MB`。
- 计费为服务端探测时长向上取整后 `20 算力/秒`，不得信任客户端传入时长。
- 默认 `character_orientation="video"`、`keep_original_sound=true`。
- 所有输入 URL 必须经过媒体代理解封和现有 CDN 域名白名单校验。
- fal 模型 ID与 provider 不明文暴露给客户端，只返回密封视频 token。
- 生成任务必须创建 pending 资产，并由现有轮询/后台捕获链路完成入库或失败退款。
- 桌面端采用左右工作台，移动端上下排列，浅色和深色主题均可读。
- 不增加新的数据库表，不实现商品替换、动作素材库、多参考视频或视频时间线。

---

## File Structure

- Create `src/lib/viral-video-motion.ts`: 纯领域合同、模型常量、输入构建、时长与算力计算。
- Create `src/lib/viral-video-quote.ts`: 下载并探测远程视频时长、签发和校验 15 分钟报价 token。
- Create `src/lib/viral-video-provider.ts`: `ViralVideoProvider` 接口和 fal 实现。
- Create `src/app/api/ai-tool/viral-video/quote/route.ts`: 素材探测与报价接口。
- Create `src/app/api/ai-tool/viral-video/route.ts`: 校验、扣费、提交、pending 资产和密封轮询 token。
- Create `src/app/agent/aiTool/viral-video/page.tsx`: 专属路由外壳。
- Create `src/components/viral-video/ViralVideoWorkspace.tsx`: 上传、报价、素材体检、轮询和结果预览。
- Modify `src/lib/credit-costs.ts`: 导出爆款视频每秒费用与计算函数，保持计费单一真相来源。
- Modify `src/components/create/AIToolGallery.tsx`: 保持 `hit-video` key 并由父页面进入专属路由。
- Modify `src/app/agent/create/page.tsx`: 为各 AI 工具 key 建立明确路由映射。
- Modify `src/app/agent/aiTool/page.tsx`: 增加“爆款视频复刻”卡片和工具数量。
- Create `tests/viral-video-remake-regression.test.mjs`: 领域、接口、入口、轮询与资产合同回归测试。

---

### Task 1: Motion Control 领域合同与算力

**Files:**
- Create: `src/lib/viral-video-motion.ts`
- Modify: `src/lib/credit-costs.ts`
- Create: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Produces: `KLING_MOTION_MODEL`, `MotionOrientation`, `MotionControlInput`, `buildMotionControlInput()`, `validateMotionDuration()`, `VIRAL_VIDEO_CREDITS_PER_SECOND`, `viralVideoCost()`.

- [ ] **Step 1: Write the failing domain tests**

Add tests that load the TypeScript-only module using the existing `typescript.transpileModule` pattern and assert exact behavior:

```js
test("motion control maps Aivo inputs to Kling 3.0", async () => {
  const { buildMotionControlInput, KLING_MOTION_MODEL } =
    await loadTypeScriptModule("src/lib/viral-video-motion.ts");

  assert.equal(KLING_MOTION_MODEL, "fal-ai/kling-video/v3/standard/motion-control");
  assert.deepEqual(buildMotionControlInput({
    imageUrl: "https://v3.fal.media/person.png",
    videoUrl: "https://v3.fal.media/motion.mp4",
    orientation: "video",
    keepOriginalSound: true,
    prompt: "  keep a natural expression  ",
  }), {
    image_url: "https://v3.fal.media/person.png",
    video_url: "https://v3.fal.media/motion.mp4",
    character_orientation: "video",
    keep_original_sound: true,
    prompt: "keep a natural expression",
  });
});

test("viral video duration and cost use server billing rules", async () => {
  const { validateMotionDuration, viralVideoCost } =
    await loadTypeScriptModule("src/lib/viral-video-motion.ts");
  assert.equal(validateMotionDuration(3), 3);
  assert.equal(validateMotionDuration(30), 30);
  assert.throws(() => validateMotionDuration(2.99), /3-30/);
  assert.throws(() => validateMotionDuration(30.01), /3-30/);
  assert.equal(viralVideoCost(12.1), 260);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL because `src/lib/viral-video-motion.ts` does not exist.

- [ ] **Step 3: Implement the pure domain module**

Create the constants and functions without provider or request dependencies:

```ts
export const KLING_MOTION_MODEL = "fal-ai/kling-video/v3/standard/motion-control";
export const VIRAL_VIDEO_CREDITS_PER_SECOND = 20;

export type MotionOrientation = "video" | "image";

export interface MotionControlInput {
  image_url: string;
  video_url: string;
  character_orientation: MotionOrientation;
  keep_original_sound: boolean;
  prompt?: string;
}

export function validateMotionDuration(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 3 || seconds > 30) {
    throw new Error("参考视频时长必须为 3-30 秒");
  }
  return seconds;
}

export function viralVideoCost(seconds: number): number {
  return Math.ceil(validateMotionDuration(seconds)) * VIRAL_VIDEO_CREDITS_PER_SECOND;
}

export function buildMotionControlInput(args: {
  imageUrl: string;
  videoUrl: string;
  orientation: MotionOrientation;
  keepOriginalSound: boolean;
  prompt?: string;
}): MotionControlInput {
  const prompt = (args.prompt || "").trim().slice(0, 500);
  return {
    image_url: args.imageUrl,
    video_url: args.videoUrl,
    character_orientation: args.orientation,
    keep_original_sound: args.keepOriginalSound,
    ...(prompt ? { prompt } : {}),
  };
}
```

Re-export the per-second constant and `viralVideoCost` from `src/lib/credit-costs.ts` instead of duplicating numbers.

- [ ] **Step 4: Run the focused test**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS for model mapping, duration boundaries and `12.1s → 260` credits.

- [ ] **Step 5: Commit the domain contract**

```bash
git add src/lib/viral-video-motion.ts src/lib/credit-costs.ts tests/viral-video-remake-regression.test.mjs
git commit -m "feat: add viral video motion contract"
```

---

### Task 2: Signed Server Quote and Media Duration Probe

**Files:**
- Create: `src/lib/viral-video-quote.ts`
- Create: `src/app/api/ai-tool/viral-video/quote/route.ts`
- Modify: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Consumes: `validateMotionDuration()` and `viralVideoCost()` from Task 1; `resolveInput()`, `isAllowedImageHost()`, `downloadToTemp()`, `probeLocalDurationSec()`, `seal()` and `open()`.
- Produces: `probeMotionVideo()`, `issueViralVideoQuote()`, `verifyViralVideoQuote()` and `POST /api/ai-tool/viral-video/quote`.

- [ ] **Step 1: Write failing quote contract tests**

Add source-contract assertions for server-only behavior:

```js
test("viral video quote is server-probed, signed and expires", async () => {
  const source = await read("src/lib/viral-video-quote.ts");
  assert.match(source, /downloadToTemp/);
  assert.match(source, /probeLocalDurationSec/);
  assert.match(source, /createHash\("sha256"\)/);
  assert.match(source, /15 \* 60 \* 1000/);
  assert.match(source, /seal\(/);
  assert.match(source, /open\(/);
  assert.match(source, /viralVideoCost/);
});

test("quote route resolves proxied media and rejects untrusted hosts", async () => {
  const source = await read("src/app/api/ai-tool/viral-video/quote/route.ts");
  assert.match(source, /resolveInput/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /probeMotionVideo/);
  assert.match(source, /quoteToken/);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL because quote files do not exist.

- [ ] **Step 3: Implement the signed quote module**

Implement remote download/probe with guaranteed temporary-file cleanup, then sign only stable billing fields:

```ts
type ViralVideoQuotePayload = {
  videoHash: string;
  durationSeconds: number;
  billableSeconds: number;
  cost: number;
  exp: number;
};

export async function probeMotionVideo(videoUrl: string): Promise<number> {
  const temp = await downloadToTemp(videoUrl, "mp4");
  try {
    const duration = await probeLocalDurationSec(temp);
    if (!duration) throw new Error("无法读取参考视频时长，请更换 MP4 视频");
    return validateMotionDuration(duration);
  } finally {
    cleanup(temp);
  }
}

export function issueViralVideoQuote(videoUrl: string, durationSeconds: number, now = Date.now()) {
  const payload: ViralVideoQuotePayload = {
    videoHash: createHash("sha256").update(videoUrl).digest("hex"),
    durationSeconds,
    billableSeconds: Math.ceil(durationSeconds),
    cost: viralVideoCost(durationSeconds),
    exp: now + 15 * 60 * 1000,
  };
  return { ...payload, quoteToken: seal(JSON.stringify(payload)) };
}
```

`verifyViralVideoQuote()` must open JSON, compare the URL hash, reject expired tokens, re-run cost consistency, and throw the same safe `报价已过期，请重新获取` message for invalid tokens.

- [ ] **Step 4: Implement the quote route**

The route must parse `{ videoUrl }`, resolve `/api/m/...`, check `isAllowedImageHost`, probe duration, return quote fields, and use `safeErrorResponse` without logging tokens.

- [ ] **Step 5: Run focused tests and typecheck**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: no new error in the two quote files; any pre-existing unrelated error is recorded separately.

- [ ] **Step 6: Commit the quote flow**

```bash
git add src/lib/viral-video-quote.ts src/app/api/ai-tool/viral-video/quote/route.ts tests/viral-video-remake-regression.test.mjs
git commit -m "feat: add signed viral video quotes"
```

---

### Task 3: Provider Adapter, Submit Route and Pending Asset

**Files:**
- Create: `src/lib/viral-video-provider.ts`
- Create: `src/app/api/ai-tool/viral-video/route.ts`
- Modify: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Consumes: Task 1 input builder/model constant, Task 2 quote verifier, existing credit guard, media proxy, URL allowlist, generated assets and video token.
- Produces: `ViralVideoProvider`, `FalViralVideoProvider`, `getViralVideoProvider()`, and `POST /api/ai-tool/viral-video` returning `{requestId, model, assetId, cost}`.

- [ ] **Step 1: Write failing provider and route tests**

```js
test("provider adapter submits Kling motion control through fal queue", async () => {
  const source = await read("src/lib/viral-video-provider.ts");
  assert.match(source, /interface ViralVideoProvider/);
  assert.match(source, /fal\.queue\.submit/);
  assert.match(source, /KLING_MOTION_MODEL/);
  assert.match(source, /buildMotionControlInput/);
});

test("submit route charges, persists pending video and seals polling metadata", async () => {
  const source = await read("src/app/api/ai-tool/viral-video/route.ts");
  assert.match(source, /verifyViralVideoQuote/);
  assert.match(source, /chargeForGeneration/);
  assert.match(source, /createPending/);
  assert.match(source, /sealVideoToken/);
  assert.match(source, /charge\.refund\(\)/);
  assert.match(source, /kind:\s*"video"/);
});
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL because provider and submit route do not exist.

- [ ] **Step 3: Implement the provider adapter**

```ts
export interface ViralVideoProvider {
  submitMotionControl(input: MotionControlArgs): Promise<{
    requestId: string;
    provider: "fal" | "kling";
    model: string;
  }>;
}

export class FalViralVideoProvider implements ViralVideoProvider {
  async submitMotionControl(input: MotionControlArgs) {
    const result = await fal.queue.submit(KLING_MOTION_MODEL, {
      input: buildMotionControlInput(input),
    });
    return { requestId: result.request_id, provider: "fal" as const, model: KLING_MOTION_MODEL };
  }
}
```

Configure fal from `process.env.FAL_KEY` only on the server and export a factory so a direct Kling provider can replace it later.

- [ ] **Step 4: Implement submit validation, charge and persistence**

The route must:

1. Validate `videoUrl`, `imageUrl`, `orientation`, `keepOriginalSound`, `prompt`, `quoteToken`, `submissionId`, and `rightsConfirmed`.
2. Resolve both media URLs and allowlist them.
3. Verify the signed quote against the resolved video URL.
4. Charge `quote.cost` using reason `ai-tool:viral-video` and ref `viral-video:${submissionId}`.
5. Submit through `getViralVideoProvider()`; refund immediately if submission throws.
6. Create pending video asset with raw model/provider, request ID, actual charge ref, cost and metadata `{ orientation, keepOriginalSound, durationSeconds, source: "viral-video" }`.
7. Return `sealVideoToken(result.model, result.provider)` and never return provider or raw model.

Use this response shape:

```ts
return NextResponse.json({
  requestId: result.requestId,
  model: sealVideoToken(result.model, result.provider),
  assetId: asset?.id,
  cost: quote.cost,
});
```

- [ ] **Step 5: Confirm generic status parsing already supports the result**

Add a regression assertion that `src/lib/generation-capture.ts` reads `result.data.video.url`, and do not add a feature-specific polling route.

- [ ] **Step 6: Run focused tests**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS for adapter, charge, persistence, sealed token and generic polling contracts.

- [ ] **Step 7: Commit backend submission**

```bash
git add src/lib/viral-video-provider.ts src/app/api/ai-tool/viral-video/route.ts tests/viral-video-remake-regression.test.mjs
git commit -m "feat: submit Kling viral video jobs"
```

---

### Task 4: Viral Video Workspace UI

**Files:**
- Create: `src/app/agent/aiTool/viral-video/page.tsx`
- Create: `src/components/viral-video/ViralVideoWorkspace.tsx`
- Modify: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Consumes: `/api/upload`, `/api/ai-tool/viral-video/quote`, `/api/ai-tool/viral-video`, `/api/video-status`.
- Produces: responsive user flow with `idle | uploading | ready | submitting | polling | completed | failed` states.

- [ ] **Step 1: Write failing page contract tests**

```js
test("viral video workspace exposes the complete motion remake flow", async () => {
  const page = await read("src/components/viral-video/ViralVideoWorkspace.tsx");
  assert.match(page, /上传参考动作视频/);
  assert.match(page, /上传人物图片/);
  assert.match(page, /跟随视频方向/);
  assert.match(page, /跟随人物图片方向/);
  assert.match(page, /保留参考视频原声/);
  assert.match(page, /我已获得素材使用授权/);
  assert.match(page, /\/api\/ai-tool\/viral-video\/quote/);
  assert.match(page, /\/api\/ai-tool\/viral-video/);
  assert.match(page, /\/api\/video-status/);
});
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL because the page and workspace do not exist.

- [ ] **Step 3: Build upload and quote states**

Implement two independent file inputs. Upload each with `FormData` to `/api/upload`; use `video` metadata to reject client-known durations outside `3-30` immediately, but always call the server quote after successful video upload. Show:

- video thumbnail, filename, browser duration and replacement action;
- character image preview and replacement action;
- server-confirmed duration, `20 算力/秒`, total cost;
- four quality checks: single person, single shot, visible body, clear image.

- [ ] **Step 4: Build submission and polling states**

Generate a fresh `crypto.randomUUID()` submission ID for each intentional generation. POST the selected settings and signed quote, then poll every 2 seconds:

```ts
const response = await fetch(
  `/api/video-status?requestId=${encodeURIComponent(job.requestId)}&model=${encodeURIComponent(job.model)}`,
);
const status = await response.json();
if (status.status === "COMPLETED" && status.videoUrl) setResultUrl(status.videoUrl);
if (status.status === "FAILED") setError(status.error || "生成失败，请重试");
```

Clear the timer on unmount, preserve uploaded media on failure, and make the active submit button impossible to double-click.

- [ ] **Step 5: Build responsive, theme-safe output UI**

Desktop: 42% input rail and 58% preview area. Mobile: one column. Use `useTheme()` tokens and existing CSS variables for all surfaces, borders and muted text. Success state includes `<video controls>`, download/open, regenerate, and `/agent/asset` link.

- [ ] **Step 6: Run page tests**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS for controls, endpoints and states.

- [ ] **Step 7: Commit the workspace**

```bash
git add src/app/agent/aiTool/viral-video/page.tsx src/components/viral-video/ViralVideoWorkspace.tsx tests/viral-video-remake-regression.test.mjs
git commit -m "feat: add viral video remake workspace"
```

---

### Task 5: AI Toolbox Entry Points

**Files:**
- Modify: `src/app/agent/create/page.tsx`
- Modify: `src/app/agent/aiTool/page.tsx`
- Modify: `src/components/create/AIToolGallery.tsx`
- Modify: `tests/viral-video-remake-regression.test.mjs`

**Interfaces:**
- Consumes: existing `AIToolGallery` `onToolClick(key)` callback and new `/agent/aiTool/viral-video` page.
- Produces: both the Create-page card and AI toolbox card navigate to the feature.

- [ ] **Step 1: Write failing navigation tests**

```js
test("viral video remake is reachable from both AI tool surfaces", async () => {
  const create = await read("src/app/agent/create/page.tsx");
  const toolbox = await read("src/app/agent/aiTool/page.tsx");
  const gallery = await read("src/components/create/AIToolGallery.tsx");
  assert.match(gallery, /key:\s*'hit-video'/);
  assert.match(create, /hit-video.*\/agent\/aiTool\/viral-video/s);
  assert.match(toolbox, /爆款视频复刻/);
  assert.match(toolbox, /\/agent\/aiTool\/viral-video/);
});
```

- [ ] **Step 2: Run tests and verify navigation fails**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: FAIL because `create/page.tsx` sends all cards to `/agent/aiTool` and the toolbox has no viral-video card.

- [ ] **Step 3: Add explicit route mapping**

In `create/page.tsx`, replace the generic click handler with:

```ts
const AI_TOOL_ROUTES: Record<string, string> = {
  "hit-image": "/agent/aiTool/viral-image",
  "hit-video": "/agent/aiTool/viral-video",
  "scene-replace": "/agent/aiTool/scene",
  "partial-repaint": "/agent/aiTool/inpaint",
  "product-replace": "/agent/aiTool/product-swap",
  cutout: "/agent/aiTool/cutout",
};
```

Pass `onToolClick={(key) => router.push(AI_TOOL_ROUTES[key] || "/agent/aiTool")}`.

- [ ] **Step 4: Add the toolbox card**

Add a `New` card named“爆款视频复刻”, linked to `/agent/aiTool/viral-video`, and update the displayed online tool count to match `TOOLS.length` rather than a hard-coded number.

- [ ] **Step 5: Run focused tests**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: PASS for both entry points and dedicated route.

- [ ] **Step 6: Commit entry points**

```bash
git add src/app/agent/create/page.tsx src/app/agent/aiTool/page.tsx src/components/create/AIToolGallery.tsx tests/viral-video-remake-regression.test.mjs
git commit -m "feat: expose viral video remake in toolbox"
```

---

### Task 6: Full Verification and Local End-to-End Test

**Files:**
- Modify only if verification reveals a defect in files introduced by Tasks 1-5.

**Interfaces:**
- Consumes: complete feature.
- Produces: test evidence for type safety, regression safety, live fal submission, polling and asset visibility.

- [ ] **Step 1: Run the focused regression suite**

Run: `node --test tests/viral-video-remake-regression.test.mjs`

Expected: all tests PASS.

- [ ] **Step 2: Run the full repository tests**

Run: `npm test`

Expected: all repository regression tests PASS; any unrelated pre-existing failure is captured with its exact file and assertion.

- [ ] **Step 3: Run TypeScript verification**

Run: `npx tsc --noEmit`

Expected: no error in any viral-video file. If an unrelated old error remains, record it without changing unrelated code.

- [ ] **Step 4: Start local Aivo and verify both themes**

Run: `npm run dev`

Open: `http://localhost:3000/agent/aiTool/viral-video`

Verify desktop and mobile widths in both light and dark themes: upload cards, descriptions, switches, disabled states, quote, progress and result controls remain readable.

- [ ] **Step 5: Execute one real Kling task**

Use an authorized `3-10` second single-person action video and one clear person image. Verify:

1. Server quote equals `ceil(duration) × 20`.
2. Submit returns request ID, sealed model token and asset ID.
3. UI moves from queue to completed without page reload.
4. Result video plays and downloads.
5. `/agent/asset` lists the completed video after refresh.
6. A deliberately invalid 2-second clip is rejected before charging.

- [ ] **Step 6: Review the final diff**

Run: `git diff --check`

Expected: no whitespace errors.

Run: `git status --short`

Expected: only intentional viral-video files are modified; do not stage unrelated existing files.

- [ ] **Step 7: Commit final verification fixes**

If verification required changes:

```bash
git add <only-the-verified-viral-video-files>
git commit -m "fix: complete viral video remake verification"
```

If no changes were needed, do not create an empty commit.
