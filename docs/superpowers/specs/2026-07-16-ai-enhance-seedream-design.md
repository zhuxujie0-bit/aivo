# AI 超清切换 Seedream 设计

## 目标

将 AI 工具箱中的“AI 超清”从本地 `sharp` 主处理切换为现有 AI 工具箱图片编辑 provider。当前 provider 第一优先级为 FAL 托管的 `bytedance/seedream/v5/pro/edit`，因此正常请求明确由 Seedream 处理。

爆款视频复刻保持现有 Kling Motion Control 链路，不修改视频模型、请求结构或计费逻辑。

## 方案

`/api/ai-tool/enhance` 接收并解析原图地址后，调用 `editImageOnce`：

- `providerScope` 固定为 `ai-tool`，复用后台媒体模型配置。
- `size` 使用 `auto`，让 Seedream 按原图比例输出 2K 结果。
- `outputFormat` 使用 `png`，减少再次压缩。
- 提示词要求只修复清晰度、噪点、压缩痕迹和边缘，不改变产品结构、颜色、文字、Logo、构图或背景。

如果 Seedream 或已配置的图片编辑 provider 请求失败，接口退回现有本地 `sharp` 增强，保证用户仍能获得结果。AI 超清不再使用 Aura SR，避免与“无损放大”继续共享同一模型。

## 错误处理

- 缺少 `imageUrl` 时继续返回 400。
- Seedream 返回空结果时视为失败并触发本地增强。
- Seedream 和本地增强均失败时交给现有 `safeErrorResponse`。
- 返回地址继续经过 `proxify`，前端和资产保存逻辑无需改动。

## 验证

- 回归测试确认 AI 超清调用 `editImageOnce`、`providerScope: "ai-tool"` 和保真提示。
- 回归测试确认 AI 超清不再调用 `fal-ai/aura-sr`。
- 运行现有媒体 provider 测试，确认 Seedream 仍是 AI 工具箱默认模型。
- 运行现有爆款视频测试，确认 Kling 模型仍为 `fal-ai/kling-video/v3/standard/motion-control`。
