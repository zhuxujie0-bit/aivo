# Contract: 意图识别后端 (Claude-Code 式 intent routing)

意图路由层，挡在"生成框"前面。闲聊/提问 → 文字回答(0 算力)；生成请求 → 前端照常生成。
**非对称风险：偏向生成。** 拿不准、解析失败、LLM 报错 → 一律按 generate。

## Endpoint
- Method: **POST**
- Path: **`/api/chat`**
- Auth: 受 `szyqai_auth` 网关保护（已加入 `proxy.ts` 的 `PROTECTED_PREFIXES`），和其它 `/api/*` 一致
- **免费**：不扣算力、不接 credit-guard
- `maxDuration = 30`（单次纯文本 LLM 调用，无 vision、无 fal.ai）

## Request body
```json
{
  "userInput": "用户输入的这句话",
  "history":   [ /* 可选：HistoryTurn[]，来自 @/lib/chat-history，和 /api/expand-prompt 同一形状 */ ],
  "assetList": [ /* 可选：AssetEntry[] { label, url, prompt? }，本次会话已生成图片清单 */ ],
  "outputLanguage": "中文"
}
```
- `userInput` 为空且 `history` 也为空 → **400** `{ "error": "userInput is required" }`
- `history` / `assetList` 服务端会做防御性过滤，传不规范的也不会崩
- `outputLanguage` 仅用于 chat 回复的语言（默认中文）

## Response (普通 JSON，非 SSE)
两种之一：
```json
{ "intent": "generate" }
```
```json
{ "intent": "chat", "reply": "温暖简短的中文回答，末尾轻轻引导去描述产品" }
```
出错时：**500** `{ "error": "<message>" }`（仅在路由本身崩溃时，正常分类即使内部出错也会兜底成 generate）

## Notes for Frontend (对接要点)
1. **在调用现有生成流程之前**，先 `POST /api/chat`，把当前要发送的 `userInput`、`history`、`assetList`、`outputLanguage` 一起带上（`history`/`assetList` 可直接复用你给 `/api/expand-prompt` 的同一份）。
2. 解析返回：
   - `intent === "chat"` → 在对话里以助手气泡显示 `reply`，**不要**走生成、**不扣算力**。
   - 其它任何情况（`intent === "generate"`、字段缺失、非 200、网络失败、解析异常）→ **按 generate 兜底**，继续你原来的生成流程（`/api/expand-prompt` → `/api/generate-stream` 等）。
   - 这是有意的非对称兜底：对小白用户"漏出图"比"多出图"糟糕得多，所以一切不确定都生成。
3. 它**不**返回展开后的 prompt，也**不**触发生成——只做"答字 vs 生成"的分流。展开/生成仍由现有那条链路负责。
4. 预计耗时：通常 1–3 秒。不要在等它时显示"正在生成"，更像"正在思考/识别"。

## 复用 / 不新增依赖
- 类型与 helper 全部复用 `@/lib/chat-history`（`HistoryTurn` / `AssetEntry` / `snippet` / `buildAssetManifest`）和 `@/lib/openai-model`（`OPENAI_TEXT_MODEL`）。
- `getOpenAI` 单例同 `/api/expand-prompt`。无新 npm 依赖、无新环境变量。

## 文件
- `src/lib/intent.ts` — `routeIntent(args): Promise<IntentResult>`
- `src/app/api/chat/route.ts` — POST 路由
- `src/proxy.ts` — `/api/chat` 已加入 `PROTECTED_PREFIXES`
