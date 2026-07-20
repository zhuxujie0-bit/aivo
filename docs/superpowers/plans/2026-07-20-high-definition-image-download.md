# 高清图片下载实现计划

> **供自动化开发流程使用：** 按任务顺序执行并使用清单记录进度。

**目标：** 让 AIVO 主创作页的单张图片下载和画布导出，都先生成真实 4× 高清图，再下载 PNG 文件。

**方案：** 继续使用现有的 `fal-ai/aura-sr` 作为唯一的超分服务。新增一个前端下载辅助函数：先请求超分接口，再复用现有可信下载接口保存结果。画布导出时，所有图片图层会逐张超分后再统一导出；视频图层保持原样。

**技术栈：** Next.js、TypeScript、Node 测试运行器，以及现有的 `/api/ai-tool/upscale`、`/api/download` 接口。

## 全局约束

- 不修改图片生成、登录鉴权、水印或算力扣费规则。
- 高清文件固定导出为 PNG，质量为 100。
- 详情图批量下载保持原有行为。
- 提交时仅包含本功能实际修改的文件。

---

### 任务 1：新增高清下载辅助函数

**文件：**

- 修改：`src/lib/generated-media-download.ts`
- 测试：`tests/generated-media-download-regression.test.mjs`

**接口：**

- 使用：`GeneratedImageDownloadOptions`、`/api/ai-tool/upscale` 与 `downloadGeneratedImage`。
- 产出：`downloadHighDefinitionImage(options: GeneratedImageDownloadOptions): Promise<void>`。

- [x] **步骤 1：编写失败的回归测试**

```js
test("high-definition image download upscales before saving a PNG", async () => {
  const source = await read("src/lib/generated-media-download.ts");
  assert.match(source, /export async function downloadHighDefinitionImage/);
  assert.match(source, /"\/api\/ai-tool\/upscale"/);
  assert.match(source, /format:\s*"png"/);
  assert.match(source, /quality:\s*100/);
});
```

- [x] **步骤 2：确认测试在实现前失败**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：因尚未导出 `downloadHighDefinitionImage` 而失败。

- [x] **步骤 3：实现最小可用逻辑**

```ts
export async function downloadHighDefinitionImage(
  options: GeneratedImageDownloadOptions,
): Promise<void> {
  const response = await fetch("/api/ai-tool/upscale", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl: options.url }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.url !== "string") throw new GeneratedDownloadError("高清处理失败，请稍后重试。", response.status);
  await downloadGeneratedImage({ ...options, url: data.url, format: "png", quality: 100 });
}
```

- [x] **步骤 4：确认回归测试通过**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：通过。

### 任务 2：让主创作页单张图片下载走高清流程

**文件：**

- 修改：`src/app/agent/inspiration/page.tsx`
- 测试：`tests/generated-media-download-regression.test.mjs`

**接口：**

- 使用：来自 `src/lib/generated-media-download.ts` 的 `downloadHighDefinitionImage`。
- 产出：单张图片下载前先生成 4× 高清图，并显示处理中提示。

- [x] **步骤 1：编写失败的回归测试**

```js
test("main single-image download uses the high-definition downloader", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");
  assert.match(source, /downloadHighDefinitionImage/);
  assert.match(source, /正在生成高清图/);
});
```

- [x] **步骤 2：确认测试在实现前失败**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：因页面仅调用 `downloadGeneratedImage` 而失败。

- [x] **步骤 3：实现下载行为与中文交互提示**

```ts
showToast(t("正在生成高清图...", "Preparing HD image..."));
await downloadHighDefinitionImage({
  url: selectedImage,
  filename: "aivo-image-hd",
});
```

- [x] **步骤 4：确认回归测试通过**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：通过。

### 任务 3：验证完整下载链路

**文件：**

- 测试：`tests/generated-media-download-regression.test.mjs`

**接口：**

- 使用：已完成的高清下载辅助函数和主创作页接入。
- 产出：回归测试和 TypeScript 检查结果。

- [x] **步骤 1：运行定向回归测试**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：8 项测试全部通过。

- [x] **步骤 2：运行完整测试套件**

运行：`npm test`

结果：本功能相关测试通过；项目既有的 clip、图片翻译和口型视频模块仍有 18 项历史失败，未由本次改动引入。

- [x] **步骤 3：运行 TypeScript 校验**

运行：`npx tsc --noEmit`

结果：通过。

### 任务 4：画布导出自动处理所有图片图层

**文件：**

- 修改：`src/app/agent/inspiration/page.tsx`
- 修改：`src/lib/generated-media-download.ts`
- 测试：`tests/generated-media-download-regression.test.mjs`

**接口：**

- 使用：`requestHighDefinitionImageUrl(imageUrl: string): Promise<string>`。
- 产出：画布导出会逐张处理全部图片图层，并固定输出 PNG；视频图层不重编码。

- [x] **步骤 1：编写失败的回归测试**

```js
test("canvas export upgrades every image layer before exporting PNG files", async () => {
  const source = await read("src/app/agent/inspiration/page.tsx");
  assert.match(source, /requestHighDefinitionImageUrl/);
  assert.match(source, /正在生成\s*\$\{imageLayerCount\}\s*张高清图/);
  assert.match(source, /format:\s*"png",\s*quality:\s*100/);
  assert.match(source, /canvas-hd\.zip/);
});
```

- [x] **步骤 2：确认测试在实现前失败**

运行：`node --test tests/generated-media-download-regression.test.mjs`

结果：高清 URL 辅助函数和画布导出逻辑尚不存在，因此测试失败。

- [x] **步骤 3：实现逐张超分和无选择 PNG 导出**

画布中的图片图层按顺序请求 4× 超分服务，拿到高清 URL 后再调用现有导出接口。导出格式固定为 PNG、质量固定为 100，避免 JPEG 二次压缩；进度提示显示当前需处理的图片数量。

- [x] **步骤 4：确认回归测试和类型检查通过**

运行：`node --test tests/generated-media-download-regression.test.mjs && npx tsc --noEmit`

结果：9 项定向测试全部通过，TypeScript 校验通过。
