# 方案 — 无限画布「即将上线」AI工具实现计划

把单图侧边菜单里 6 个 `soon: true` 的功能做掉：**裁剪 / 局部重绘 / 智能延展 / 图片翻译 / AI超清 / 图文分离**。

## 现有模式（复用）
- 每个工具 = 一个路由 `src/app/api/ai-tool/<name>/route.ts`，里面 `fal.subscribe(model, input)` → 返回 `{ url }`（抠图额外返回 `{ bbox }`）。
- 前端 `applyAITool(endpoint, body, sourceImg, label)`：在该图上显示 loading → 调用 → 把结果图放到源图**右侧、同尺寸**落到画布。
- 需要输入的工具（换背景/换色）：弹一个小输入框（`showSceneInput`/`showRecolorInput` 模式），输入后再 `applyAITool`。
- 路由要在 `middleware.ts` 的 `PROTECTED_PREFIXES` 里（`/api/ai-tool` 已覆盖）；外链图过 `isAllowedImageHost`（fal CDN 已允许）。

## 6 个功能 · 模型 / 路由 / 交互 / 算力

| 功能 | fal 模型 / 方案 | 新路由 | 交互复杂度 | 算力 |
|------|----------------|--------|-----------|------|
| **AI超清** | `fal-ai/clarity-upscaler`（creativity .35 / resemblance 高，增强细节，区别于无损放大的 aura-sr） | `/api/ai-tool/enhance` | 一键（抄 upscale） | 5 |
| **图文分离** | `fal-ai/image-editing/text-removal`（去除画面文字、保留背景）+ 可选 GPT-4o OCR 把文字作为可编辑文字图层加回画布 | `/api/ai-tool/text-removal` | 一键（+可选文字层） | 10 |
| **图片翻译** | `openai/gpt-image-2/edit`（app 已用）提示词"把图中所有文字翻译成<目标语言>，保持版式/字体/风格不变" | `/api/ai-tool/translate` | 小面板：目标语言下拉（抄换背景输入） | 5 |
| **智能延展** | `fal-ai/image-apps-v2/outpaint`（`expand_left/right/top/bottom` 像素 0–700 + 可选 prompt，方向式外扩，天生适配方向 UI） | `/api/ai-tool/outpaint` | 小面板：方向(上/下/左/右/四周)+幅度 | 10 |
| **局部重绘** | `fal-ai/flux-pro/v1/fill`（FLUX Fill：`image_url`+`mask_url`+`prompt`，专用 inpaint） | `/api/ai-tool/inpaint` | **画笔涂蒙版** overlay + 提示词 | 10 |
| **裁剪** | 纯服务端 `sharp.extract`（无需 AI；跨域 fal 图客户端 canvas 会 CORS，放服务端切） | `/api/ai-tool/crop` | **裁剪框**拖拽 overlay + 确认 | 0/1 |

## 交互三档（决定工作量）

**A. 一键（最简，≈抄 upscale，半天）**
- **AI超清**、**图文分离**：选中图 → 点菜单项 → `applyAITool` → 结果落右侧。图文分离若做"文字回填层"：路由额外返回 OCR 的 `{text, x, y, w, h, fontSize}[]`，前端把它们 `addTextToCanvas` 成可编辑文字图层（叠在去字图上）。

**B. 小输入面板（≈抄换背景，1天）**
- **图片翻译**：复用 `showXxxInput` 模式，弹一个目标语言下拉（中/英/日/西/法/德/阿拉伯…）→ 传 `targetLang` → 路由用 gpt-image-2/edit 重绘。
- **智能延展**：弹小面板：方向按钮(↑↓←→ + 四周) + 幅度滑杆(像素/比例)，映射成 `expand_*` 像素 → outpaint。结果尺寸变大，落画布时按新尺寸放。

**C. 画布交互（最复杂，各 1–2 天）**
- **裁剪**：进入裁剪态 → 在该图上叠一个可拖 8 点的裁剪框（复用现有 transform-handle 几何）→ 确认 → 传裁剪框(归一化 left/top/w/h) → 路由 sharp.extract → 替换/新增。纯几何 + sharp，无 AI。
- **局部重绘**：进入涂抹态 → 图上叠一层 `<canvas>` 画笔（白=重绘区，黑=保留），可调笔刷大小/橡皮 → 导出蒙版 PNG → `/api/upload` 得 mask_url → 输入提示词 → FLUX Fill(image_url+mask_url+prompt)。需要：画笔 overlay 组件 + 蒙版导出 + 提示词框。

## 建议分期（小步快跑、每步可单独 PR + 浏览器实测）

- **Phase 1（一键，最快见效）**：AI超清 ✅、图文分离（先只做去字版，文字回填层放 P2）。2 个路由 + 2 行菜单接线。
- **Phase 2（输入面板）**：图片翻译（语言下拉）、智能延展（方向面板）。复用换背景输入模式 + 新增一个方向面板组件。
- **Phase 3（画布交互）**：裁剪（裁剪框）、局部重绘（画笔蒙版）。这两个要新写 overlay 组件，单独做。
- **Phase 2.5（可选增强）**：图文分离的「OCR→可编辑文字图层」回填。

## 统一改动点
1. 新增 6 个 `src/app/api/ai-tool/<name>/route.ts`（懒加载 OpenAI 客户端；fal.config）。
2. 侧边菜单 rows：把对应项的 `soon: true` 换成 `on: () => ...`（一键直接 applyAITool；面板/交互类先 set 一个状态打开 overlay）。
3. 批量栏（多选）可顺带支持 AI超清/图文分离的批量（抄现有批量抠图/批量放大）。
4. 价格：菜单已标算力（裁剪需补一个；其余沿用现标）。

## 风险 / 待确认
- **图片翻译**：gpt-image-2 重绘有时会改动非文字像素（轻微）。更稳的方案是「OCR 定位 → 逐块 inpaint 译文」，但成本/复杂度高很多。建议先用 gpt-image-2/edit 整图重绘做 MVP，效果不够再升级。
- **局部重绘蒙版**：要新写画笔 overlay（坐标要换算画布缩放/平移/旋转）。是这批里最重的，建议放最后单独做。
- **算力计费**：目前 cost 只是 UI 标签，真实扣费逻辑（如果有）需对应后端确认；本计划只接 fal 生成，不含计费。
- **maxDuration**：clarity-upscaler / outpaint / flux-fill 可能 30–120s，路由 `maxDuration` 设 120–180；Vercel Hobby 仍有 60s 上限风险（沿用 TASKS P0 的 `imageQuality: medium` 思路，必要时降配）。

---
**来源**：
- [Image Outpaint API — fal-ai/image-apps-v2/outpaint](https://fal.ai/models/fal-ai/image-apps-v2/outpaint/api)
- [Clarity Upscaler — fal-ai/clarity-upscaler](https://fal.ai/models/fal-ai/clarity-upscaler/api)
- [Text Removal — fal-ai/image-editing/text-removal](https://fal.ai/models/fal-ai/image-editing/text-removal)
- [FLUX.1 [pro] Fill (inpaint/outpaint) — fal-ai/flux-pro/v1/fill](https://fal.ai/models/fal-ai/flux-pro/v1/fill/api)
- [Bria Eraser — fal-ai/bria/eraser](https://fal.ai/models/fal-ai/bria/eraser/api)
