# 数字人智能构图与可重合成 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为数字人口播增加基于多帧 Alpha 边界和背景安全区的自动构图、可下载色键绿素材，以及不重复调用外部模型的结果页人物微调重合成。

**Architecture:** Bria 继续输出透明 VP9 WebM，新增纯函数模块负责合并人物边界、选择背景安全区和校验构图参数；`spokesperson-background` 负责调用 FFmpeg 分析 Alpha、生成直接 Alpha 成片与色键绿素材。结果页通过 owner-scoped 重合成接口复用已保存的 `foregroundUrl`，只运行 FFmpeg 并更新现有资产，不触发 HeyGen、Bria、TTS、LLM 或算力扣费。

**Tech Stack:** Next.js Route Handlers、React 19、TypeScript、Node 24 test runner、Fal Bria V3、`ffmpeg-static`、`libvpx-vp9`、Sharp、PostgreSQL JSONB。

## Global Constraints

- Aivo 最终成片必须直接使用 Bria Alpha 合成，禁止经过绿色二次色键。
- 色键绿素材固定使用 `#00FF00`，仅用于下载和外部剪辑。
- 人物构图必须基于人物 Alpha 边界，不能按整张透明画布使用固定比例。
- 自动构图必须对近景、半身和带手势素材保留安全边距，不裁切头发、手势和身体边缘。
- 用户重合成只能复用已完成的前景和背景，禁止重新调用或扣费 HeyGen、Bria、TTS、LLM。
- FFmpeg 对无限图片/视频背景必须显式以人物前景结束，避免无音轨素材无限编码。
- Seedream 5.0 本计划只预留背景来源，不逐帧重绘人物或视频。
- 只修改本计划列出的数字人文件，不清理或覆盖工作区中的其他历史改动。

---

## File Structure

- Create: `src/lib/spokesperson-composition.ts` — 构图类型、人物框合并、背景区域评分选择、参数校验和自动布局。
- Modify: `src/lib/spokesperson-background.ts` — Alpha 边界分析、背景安全区评分、自然边缘滤镜、动态人物布局、色键绿导出和复用前景重合成。
- Modify: `src/lib/generated-assets.ts` — owner-scoped 更新已完成资产 URL 与构图元数据。
- Create: `src/app/api/spokesperson/recompose/route.ts` — 读取用户资产、校验构图、仅运行 FFmpeg 重合成并返回新 URL。
- Modify: `src/lib/generation-capture.ts` — 将构图参数、透明人物 URL、色键绿 URL 保存在资产元数据中。
- Modify: `src/app/api/video-status/route.ts` — 返回结果资产标识和可用的构图状态。
- Modify: `src/app/agent/spokesperson/page.tsx` — 结果页人物拖动、缩放、上下位置、翻转、边缘柔化和绿色素材下载。
- Modify: `tests/spokesperson-background-regression.test.mjs` — 自动构图、FFmpeg、重合成、零外部调用和 UI 契约回归。
- Create: `scripts/test-spokesperson-composition.mjs` — 使用本地真人透明样片生成自动构图、色键绿和微调后的可视化产物。

### Task 1: 纯构图契约与自动布局

**Files:**
- Create: `src/lib/spokesperson-composition.ts`
- Modify: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Produces `AlphaBounds`, `BackdropRegionScores`, `SpokespersonComposition`。
- Produces `mergeAlphaBounds(samples, sourceWidth, sourceHeight)`。
- Produces `chooseAutomaticComposition(bounds, scores?)`。
- Produces `parseSpokespersonComposition(input, fallback?)`。

- [ ] **Step 1: 写入人物框与自动布局失败测试**

```js
test("smart composition merges motion bounds and chooses the quietest backdrop region", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const bounds = mod.mergeAlphaBounds([
    { x: 120, y: 80, width: 160, height: 500 },
    { x: 80, y: 70, width: 240, height: 510 },
    { x: 100, y: 75, width: 200, height: 505 },
  ], 360, 640);
  assert.ok(bounds.x <= 80);
  assert.ok(bounds.x + bounds.width >= 320);
  const layout = mod.chooseAutomaticComposition(bounds, { left: 80, center: 12, right: 55 });
  assert.equal(layout.mode, "auto");
  assert.ok(layout.x > 0.35 && layout.x < 0.65);
  assert.ok(layout.scale >= 0.45 && layout.scale <= 1.05);
});

test("manual composition validation clamps unsafe values", async () => {
  const mod = await import(new URL("../src/lib/spokesperson-composition.ts", import.meta.url));
  const layout = mod.parseSpokespersonComposition({
    mode: "manual", scale: 9, x: -2, y: 4, flipX: true, edgeFeather: 20,
  });
  assert.deepEqual(layout, {
    mode: "manual", scale: 1.05, x: 0, y: 1, flipX: true, edgeFeather: 2,
  });
});
```

- [ ] **Step 2: 运行测试并确认因模块不存在而失败**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `spokesperson-composition.ts`。

- [ ] **Step 3: 实现最小纯函数模块**

```ts
export interface AlphaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
}

export interface BackdropRegionScores {
  left: number;
  center: number;
  right: number;
}

export interface SpokespersonComposition {
  mode: "auto" | "manual";
  scale: number;
  x: number;
  y: number;
  flipX: boolean;
  edgeFeather: number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function mergeAlphaBounds(
  samples: Array<{ x: number; y: number; width: number; height: number }>,
  sourceWidth: number,
  sourceHeight: number,
): AlphaBounds {
  if (!samples.length) return { x: 0, y: 0, width: sourceWidth, height: sourceHeight, sourceWidth, sourceHeight };
  const minX = Math.min(...samples.map((item) => item.x));
  const minY = Math.min(...samples.map((item) => item.y));
  const maxX = Math.max(...samples.map((item) => item.x + item.width));
  const maxY = Math.max(...samples.map((item) => item.y + item.height));
  const padX = Math.round(sourceWidth * 0.025);
  const padY = Math.round(sourceHeight * 0.025);
  const x = clamp(minX - padX, 0, sourceWidth - 1);
  const y = clamp(minY - padY, 0, sourceHeight - 1);
  return {
    x, y,
    width: clamp(maxX + padX - x, 1, sourceWidth - x),
    height: clamp(maxY + padY - y, 1, sourceHeight - y),
    sourceWidth, sourceHeight,
  };
}
```

`chooseAutomaticComposition` chooses the lowest score among left/center/right, maps it to x `0.22/0.5/0.78`, keeps y at `0.56`, and calculates scale from subject aspect ratio and the selected region width, clamped to `0.45..1.05`. `parseSpokespersonComposition` clamps scale `0.45..1.05`, x/y `0..1`, and edgeFeather `0..2`.

- [ ] **Step 4: 运行构图测试与类型检查**

Run: `node --test tests/spokesperson-background-regression.test.mjs && npx tsc --noEmit --pretty false`

Expected: PASS，0 failures，TypeScript exit 0。

- [ ] **Step 5: 提交纯构图模块**

```bash
git add src/lib/spokesperson-composition.ts tests/spokesperson-background-regression.test.mjs
git commit -m "feat: add spokesperson smart composition model"
```

### Task 2: Alpha 分析、自然合成与色键绿素材

**Files:**
- Modify: `src/lib/spokesperson-background.ts`
- Modify: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Produces `analyzeForegroundBounds(foregroundPath)`。
- Produces `scoreImageBackdrop(backgroundPath)` and `scoreVideoBackdrop(backgroundPath)`。
- Produces `buildGreenScreenArgs({ foreground, bounds, output })`。
- Extends all composition builders with `bounds` and `composition`。
- Produces `recomposeForeground(foregroundUrl, background, composition)`。

- [ ] **Step 1: 写入 FFmpeg 行为失败测试**

```js
test("smart compositor crops to alpha bounds, feathers alpha and stops with foreground", async () => {
  const source = await read("src/lib/spokesperson-background.ts");
  assert.match(source, /alphaextract,bbox=min_val=16/);
  assert.match(source, /gblur=sigma=/);
  assert.match(source, /shortest=1/);
  assert.match(source, /buildGreenScreenArgs/);
  assert.match(source, /0x00FF00/);
  assert.match(source, /scoreImageBackdrop/);
  assert.match(source, /scoreVideoBackdrop/);
});
```

- [ ] **Step 2: 运行测试并确认缺少 Alpha 分析与绿色导出而失败**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: FAIL at the new compositor and backdrop scoring assertions。

- [ ] **Step 3: 实现 Alpha 边界分析**

Use bundled FFmpeg with `libvpx-vp9` and parse `bbox` lines:

```ts
const probe = await runFfmpeg([
  ...BRIA_ALPHA_DECODER_ARGS,
  "-i", foreground,
  "-vf", "alphaextract,bbox=min_val=16",
  "-an", "-f", "null", "-",
]);
const samples = [...probe.stderr.matchAll(/x1:(\d+)\s+x2:(\d+)\s+y1:(\d+)\s+y2:(\d+)/g)]
  .map((match) => ({
    x: Number(match[1]),
    y: Number(match[3]),
    width: Number(match[2]) - Number(match[1]) + 1,
    height: Number(match[4]) - Number(match[3]) + 1,
  }));
```

Read source dimensions from the FFmpeg probe output and pass samples to `mergeAlphaBounds`.

- [ ] **Step 4: 实现背景安全区评分**

For image backgrounds, use Sharp to resize the image to a small grayscale analysis frame, split it into left/center/right thirds, and calculate each third's mean absolute adjacent-pixel difference as its complexity score. For video backgrounds, extract frames at 20%, 50%, and 80% through bundled FFmpeg, score each frame with the same image helper, then average each region. Color backgrounds return equal scores so automatic composition stays centered. If analysis fails, log the reason and fall back to equal scores instead of failing the render.

Add a deterministic unit fixture with a visually busy left third and flat center/right thirds. Assert that `chooseAutomaticComposition` receives the scores and selects the quietest third. Do not send the background to any external model.

- [ ] **Step 5: 实现动态前景滤镜和绿色素材**

Build the foreground as crop → optional hflip → scale → alpha feather. Overlay with normalized x/y and `shortest=1`. The green export overlays the same processed Alpha foreground on `color=c=0x00FF00`; it never runs `chromakey`.

```ts
function foregroundFilter(bounds: AlphaBounds, composition: SpokespersonComposition): string {
  const flip = composition.flipX ? ",hflip" : "";
  const scaled = `[0:v]crop=${bounds.width}:${bounds.height}:${bounds.x}:${bounds.y}${flip},` +
    `scale=-2:trunc(${OUTPUT_HEIGHT}*${composition.scale}/2)*2`;
  if (composition.edgeFeather <= 0) return `${scaled}[fg]`;
  const sigma = composition.edgeFeather.toFixed(2);
  return `${scaled},split[fgc][fga];` +
    `[fga]alphaextract,gblur=sigma=${sigma}[mask];[fgc][mask]alphamerge[fg]`;
}
```

All overlays include `format=auto:shortest=1`. Export final MP4 and green MP4, upload both, store `foregroundUrl`, `chromaKeyUrl`, `alphaBounds`, and `composition` in `BackgroundProcessingMeta`.

- [ ] **Step 6: 运行背景回归与类型检查**

Run: `node --test tests/spokesperson-background-regression.test.mjs && npx tsc --noEmit --pretty false`

Expected: PASS，existing Bria VP9 Alpha assertions remain green。

- [ ] **Step 7: 提交视频处理实现**

```bash
git add src/lib/spokesperson-background.ts tests/spokesperson-background-regression.test.mjs
git commit -m "feat: add adaptive alpha composition and green export"
```

### Task 3: Owner-Scoped 免费重合成接口

**Files:**
- Modify: `src/lib/generated-assets.ts`
- Create: `src/app/api/spokesperson/recompose/route.ts`
- Modify: `src/lib/generation-capture.ts`
- Modify: `src/app/api/video-status/route.ts`
- Modify: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Produces `updateDoneAssetForUser(id, userId, urls, meta)`。
- API `GET /api/spokesperson/recompose?assetId=...` returns current final, green asset, background and composition.
- API `POST /api/spokesperson/recompose` consumes `{ assetId, composition }` and returns `{ videoUrl, chromaKeyUrl, composition }`。

- [ ] **Step 1: 写入 owner scope 与零计费失败测试**

```js
test("recompose is owner scoped and does not charge or call external models", async () => {
  const route = await read("src/app/api/spokesperson/recompose/route.ts").catch(() => "");
  assert.match(route, /findByIdForUser/);
  assert.match(route, /updateDoneAssetForUser/);
  assert.match(route, /recomposeForeground/);
  assert.doesNotMatch(route, /chargeForGeneration|fal\.queue|submitLipsync|synthesizeSpeech/);
});
```

- [ ] **Step 2: 运行测试并确认 route 不存在而失败**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: FAIL at `recompose is owner scoped`。

- [ ] **Step 3: 实现已完成资产的安全更新**

Add `updateDoneAssetForUser` with one parameterized query. Before the query, pass new URLs through the same `rehostAssetUrls` path used by `markDone`, so temporary provider or local URLs are never persisted directly:

```sql
UPDATE generated_assets
SET urls = $3::jsonb,
    thumbnail_url = COALESCE($4, thumbnail_url),
    meta = COALESCE(meta, '{}'::jsonb) || $5::jsonb,
    updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'done'
RETURNING <COLUMNS>
```

- [ ] **Step 4: 实现 GET/POST 重合成 route**

Resolve the current user, load the asset through `findByIdForUser`, require `kind === "video"`, `status === "done"`, `meta.foregroundUrl`, and a non-original `meta.spokespersonBackground`. Validate the submitted composition through `parseSpokespersonComposition`, call `recomposeForeground`, update the same asset, and return proxied URLs. Do not import any credit or provider submission helper.

- [ ] **Step 5: 将初次自动构图结果保存并返回**

Extend `CaptureOutcome` and `shape()` with optional `assetId`, `composition`, and `chromaKeyUrl`. `captureVideoAsset` must return the newly created asset's ID to the caller. When background processing completes, persist all returned meta before `markDone`; when polling an already-done asset, return its saved composition metadata from `asset.meta`.

- [ ] **Step 6: 运行 route 回归与类型检查**

Run: `node --test tests/spokesperson-background-regression.test.mjs && npx tsc --noEmit --pretty false`

Expected: PASS，route has no charge/provider submission imports。

- [ ] **Step 7: 提交重合成后端**

```bash
git add src/lib/generated-assets.ts src/app/api/spokesperson/recompose/route.ts src/lib/generation-capture.ts src/app/api/video-status/route.ts tests/spokesperson-background-regression.test.mjs
git commit -m "feat: add free spokesperson recomposition endpoint"
```

### Task 4: 结果页人物微调交互

**Files:**
- Modify: `src/app/agent/spokesperson/page.tsx`
- Modify: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Stores `resultAssetId`, `composition`, `chromaKeyUrl`, and `recomposing`。
- Sends only `{ assetId, composition }` to `/api/spokesperson/recompose`。

- [ ] **Step 1: 写入 UI 契约失败测试**

```js
test("result page can tune and recompose the person layer", async () => {
  const page = await read("src/app/agent/spokesperson/page.tsx");
  assert.match(page, /调整人物与背景/);
  assert.match(page, /人物大小/);
  assert.match(page, /上下位置/);
  assert.match(page, /左右位置/);
  assert.match(page, /左右翻转/);
  assert.match(page, /边缘柔化/);
  assert.match(page, /\/api\/spokesperson\/recompose/);
  assert.match(page, /下载色键绿素材/);
});
```

- [ ] **Step 2: 运行测试并确认缺少结果页控制而失败**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: FAIL at `result page can tune`。

- [ ] **Step 3: 接收初次构图元数据**

Store `assetId` from `/api/generate-video` and read `composition` plus `chromaKeyUrl` from the completed `/api/video-status` response. Keep the existing result video behavior unchanged when metadata is absent.

- [ ] **Step 4: 增加结果页调节面板**

Add range inputs with exact limits: scale `0.45..1.05 step 0.01`, x/y `0..1 step 0.01`, edge feather `0..2 step 0.1`, plus a `flipX` toggle. “恢复智能构图” restores the saved auto layout; “应用调整” calls the recompose route and swaps `resultUrl` only after success. Disable the panel while recomposing.

- [ ] **Step 5: 增加绿色素材下载**

Show “下载色键绿素材” only when `chromaKeyUrl` exists. It opens the proxied green MP4 and never replaces the final preview.

- [ ] **Step 6: 运行 UI 回归和类型检查**

Run: `node --test tests/spokesperson-background-regression.test.mjs && npx tsc --noEmit --pretty false`

Expected: PASS，existing six-step wizard behavior remains intact。

- [ ] **Step 7: 提交结果页交互**

```bash
git add src/app/agent/spokesperson/page.tsx tests/spokesperson-background-regression.test.mjs
git commit -m "feat: add spokesperson composition controls"
```

### Task 5: 真人素材脚本与完整验证

**Files:**
- Create: `scripts/test-spokesperson-composition.mjs`
- Modify: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Consumes a local Bria transparent WebM and background path from CLI arguments.
- Produces `green.mp4`, `auto.mp4`, `manual.mp4`, and representative PNG frames in a caller-provided output directory。

- [ ] **Step 1: 写入脚本存在与安全参数测试**

```js
test("visual composition harness uses bundled ffmpeg and local output paths", async () => {
  const script = await read("scripts/test-spokesperson-composition.mjs").catch(() => "");
  assert.match(script, /ffmpeg-static/);
  assert.match(script, /--foreground/);
  assert.match(script, /--background/);
  assert.match(script, /--output-dir/);
});
```

- [ ] **Step 2: 运行测试并确认脚本不存在而失败**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: FAIL at `visual composition harness`。

- [ ] **Step 3: 实现本地可视化脚本**

The script validates all input paths, imports the pure composition helpers, invokes bundled `ffmpeg-static`, and exits non-zero when any output is missing or shorter than the foreground. It never reads API keys or calls the network.

- [ ] **Step 4: 用真人样片生成四种产物**

Run:

```bash
node scripts/test-spokesperson-composition.mjs \
  --foreground /tmp/aivo-bria-person-cutout.webm \
  --background public/enterprise/v2-solution-mcn.jpg \
  --output-dir /tmp/aivo-smart-composition
```

Expected: exit 0 and outputs `green.mp4`, `auto.mp4`, `manual.mp4`, `green-frame.png`, `auto-frame.png`, `manual-frame.png`。

- [ ] **Step 5: 运行完整验证**

Run: `node --test tests/spokesperson-background-regression.test.mjs`

Expected: all spokesperson background tests pass。

Run: `npx tsc --noEmit --pretty false`

Expected: exit 0。

Run: `npm run build`

Expected: production build exits 0。

- [ ] **Step 6: 提交测试脚本**

```bash
git add scripts/test-spokesperson-composition.mjs tests/spokesperson-background-regression.test.mjs
git commit -m "test: add spokesperson visual composition harness"
```
