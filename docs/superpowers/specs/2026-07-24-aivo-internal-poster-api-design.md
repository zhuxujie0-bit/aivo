# AIVO 内部海报 API 设计

## 目标

让 AIVOYA 的执笔 Agent 可以通过 AIVO 生成海报，而不是直接调用 Fal。AIVO 负责供应商调用和自身任务状态；AIVOYA 负责执笔编排、自己的租户配额、对象存储和内容资产。

第一版只支持海报生成。MCP、外部客户 API Key、计费、Webhook、视频、数字人和其他图片能力都不在本次范围内。

## 最终链路

```text
执笔 Agent
  -> AIVOYA 内部 generate_poster Tool
  -> AIVOYA 创建本地媒体任务并预占自身租户配额
  -> AIVOYA Worker 调用 AIVO 内部海报 API
  -> AIVO 在自身 PostgreSQL 创建 AIVO Job
  -> AIVO 使用既有 Fal 图片能力提交生成
  -> AIVOYA Worker 每 10 秒查询 AIVO Job
  -> AIVO Job 成功并返回 output_urls
  -> AIVOYA 下载输出到自身 MinIO/S3
  -> AIVOYA 创建本租户 ContentAsset 并结算配额
  -> 执笔向用户报告成功或失败
```

## 系统职责

| 系统 | 负责 | 不负责 |
|---|---|---|
| AIVO | 海报请求校验、AIVO Job 持久化、Fal 调用和轮询、标准化任务状态与结果 | AIVOYA 产品档案、最终用户、内容资产、触达活动 |
| Fal | 根据提示词和参考图片生成海报 | AIVO/AIVOYA 任务、租户、内容资产 |
| AIVOYA | 执笔决策、本地媒体任务和租户配额、调用 AIVO、轮询、下载结果、内容资产入库 | Fal API Key、Fal 任务协议 |
| 执笔 | 读取产品/卖点/市场，生成海报提示词，调用 AIVOYA 内部 Tool，向用户解释结果 | 直接调用 AIVO、Fal、对象存储 |

## AIVO 内部 API

### 认证

第一版采用服务间 Bearer Token：

```http
Authorization: Bearer <AIVO_INTERNAL_SERVICE_TOKEN>
```

认证逻辑必须通过 `InternalCallerResolver` 接口实现：

```ts
export type InternalCaller = { id: 'aivoya' }

export interface InternalCallerResolver {
  resolve(headers: Headers): Promise<InternalCaller>
}
```

第一版实现比较传入 Token 与 `AIVO_INTERNAL_SERVICE_TOKEN`。将来外部售卖时新增 `ApiKeyCallerResolver`，从 API Key 查询客户/workspace；媒体路由和任务服务仍只依赖 `InternalCallerResolver`，不修改业务逻辑。

Token 只能存在于 AIVO 与 AIVOYA Pro 的服务端环境变量中，不能写入浏览器、数据库、日志或 API 响应。

### 创建海报任务

```http
POST /api/v1/media/image-jobs
Idempotency-Key: aivoya-poster-<uuid>
```

请求：

```json
{
  "operation": "poster",
  "request": {
    "prompt": "为德国汉诺威工业展生成精冲齿板宣传海报，强调 IATF16949 和 ±0.01mm 精度",
    "image_urls": ["https://aivoya-storage.example/temporary/product-gear.png?<signature>"],
    "aspect_ratio": "4:5",
    "language": "de-DE",
    "metadata": {
      "aivoya_product_id": "gear",
      "market": "DE"
    }
  }
}
```

规则：

- `operation` 必须为 `poster`。
- `prompt` 非空，最长 4,000 字符。
- `image_urls` 最多 8 个，均为 HTTPS URL。
- `aspect_ratio` 只允许 `1:1`、`4:5`、`16:9`、`9:16`。
- AIVO 接受 AIVOYA 生成的参考图签名 URL；该 URL 有效期 1 小时。
- AIVO 不复制、持久化或归档 AIVOYA 的参考图。
- 同一 `caller + Idempotency-Key` 返回同一个 AIVO Job；不得重复提交 Fal 任务。

新任务返回 `202 Accepted`：

```json
{
  "id": "amj_01JPOSTER",
  "state": "queued",
  "operation": "poster",
  "created_at": "2026-07-24T04:00:00.000Z",
  "status_url": "/api/v1/media/jobs/amj_01JPOSTER"
}
```

重复幂等请求返回 `200 OK` 和同一个任务。

### 查询任务

```http
GET /api/v1/media/jobs/:id
```

状态为：`queued`、`awaiting_provider`、`succeeded`、`failed`、`cancel_requested`、`cancelled`。

成功响应：

```json
{
  "id": "amj_01JPOSTER",
  "state": "succeeded",
  "operation": "poster",
  "result": {
    "output_urls": ["https://provider-output.example/poster.png"],
    "mime_type": "image/png",
    "generation_parameters": {
      "model": "openai/gpt-image-2",
      "aspect_ratio": "4:5",
      "language": "de-DE"
    }
  }
}
```

失败响应：

```json
{
  "id": "amj_01JPOSTER",
  "state": "failed",
  "error": {
    "code": "PROVIDER_REQUEST_FAILED",
    "message": "Image provider rejected the request"
  }
}
```

### 取消任务

```http
POST /api/v1/media/jobs/:id/cancel
```

`queued` 或 `awaiting_provider` 任务会转为 `cancel_requested`。AIVO 尝试调用供应商的取消能力；如果供应商不支持取消，则 AIVO 将该任务标记为 `cancelled`，并忽略之后到达的供应商结果。`succeeded`、`failed` 与 `cancelled` 任务返回 `409 JOB_NOT_CANCELLABLE`。

## AIVO Job 持久化

AIVO 在自己的 PostgreSQL 建立 `internal_media_jobs` 表。每个任务包含：

```text
id
caller
idempotency_key
operation
request_json
state
provider
provider_job_id
provider_payload_json
result_json
error_code
error_message
created_at
updated_at
completed_at
```

`(caller, idempotency_key)` 必须唯一。AIVO 重启后可从未完成任务中恢复轮询；AIVOYA 不保存 Fal 的任务 ID，只保存 AIVO Job ID。

## AIVO Provider Adapter

AIVO 复用已有实现，不复制供应商逻辑：

```text
src/lib/fal-queue.ts    -> Fal 提交与轮询
src/lib/fal-media.ts    -> poster 模型选择
src/lib/openai-image.ts -> 图片请求/结果处理参考
src/lib/url-guard.ts    -> 输入 URL 校验基础
```

公共 `poster` 操作内部固定映射至 AIVO 选择的图片模型。AIVOYA 请求中不能传 Fal 模型 ID、Fal API Key 或其他供应商专属字段。

## AIVOYA 接入方式

AIVOYA 新增 `AivoApiProvider`。它是现有媒体 Worker 的一个 Provider Adapter：

```text
operation = poster
  -> AivoApiProvider.submit()
  -> POST AIVO /api/v1/media/image-jobs
  -> provider = aivo, providerJobId = AIVO Job ID

poll
  -> AivoApiProvider.poll()
  -> GET AIVO /api/v1/media/jobs/:id
```

`poster` 迁移后，AIVOYA 不允许生产环境绕过 AIVO 直连 Fal。开发环境可保留 Fal 回退，但必须由显式环境变量控制。

AIVOYA Worker 成功后复用已有 `S3MediaAssetMaterializer`：从 AIVO 返回的 `output_urls` 下载文件，写入本租户对象路径，创建 `ContentAsset`。资产来源元数据至少记录：

```json
{
  "provider": "aivo",
  "aivo_job_id": "amj_01JPOSTER",
  "operation": "poster"
}
```

## 执笔 Tool

执笔只调用 AIVOYA 内部 `generate_poster` Tool：

```ts
type GeneratePosterInput = {
  productId: string
  prompt: string
  referenceAssetIds: string[]
  market: string
  language: string
  ratio: '1:1' | '4:5' | '16:9' | '9:16'
}
```

Tool 创建 AIVOYA 本地 `poster` 媒体任务。AIVOYA Worker 从 `referenceAssetIds` 取得临时签名 URL 并调用 AIVO。执笔得到 AIVOYA 本地 job ID，不得到 AIVO Token、Fal Key 或对象存储凭证。

## 失败处理

| 情况 | AIVO 行为 | AIVOYA 行为 |
|---|---|---|
| 服务间 Token 缺失/错误 | 返回 `401 AIVO_SERVICE_AUTH_INVALID`，不创建任务 | 标记任务失败，释放 AIVOYA 租户配额，不创建资产 |
| AIVO 未配置 Fal | 返回 `400 PROVIDER_NOT_CONFIGURED`，不创建任务 | 标记失败、释放配额、显示明确配置错误 |
| Fal 提交失败 | AIVO Job 进入 `failed` | AIVOYA 轮询到失败，释放配额 |
| Fal 生成失败 | AIVO Job 进入 `failed` | AIVOYA 释放配额，不创建资产 |
| AIVO 返回 URL 下载失败 | AIVO Job 保持 `succeeded` | AIVOYA 本地任务失败并释放配额；重试只重试下载/归档，不重跑 AIVO 海报 |
| AIVOYA Worker 重启 | AIVO Job 不受影响 | AIVOYA 依靠自身数据库任务与 AIVO Job ID 恢复轮询 |

## 验收标准

1. 执笔可以创建一条海报任务；AIVOYA 任务的 provider 是 `aivo`。
2. AIVO 在 PostgreSQL 中保存对应 AIVO Job，AIVO 重启后可继续查询或轮询。
3. 同一个幂等键不会在 AIVO 重复生成海报。
4. AIVOYA 可在任务成功后将海报写入本租户内容资产，且元数据包含 AIVO Job ID。
5. AIVO 或 AIVOYA 缺少配置、供应商失败、下载失败时都没有假结果，且 AIVOYA 配额被正确释放。
6. AIVOYA 的浏览器、执笔上下文和 API 响应中均不包含 Fal Key 或 AIVO 服务间 Token。

## 明确延后内容

- 公开 API Key、客户 workspace、客户隔离与用量计费。
- MCP Server 与 `aivo_generate_poster` 等对外 Agent Tool。
- Webhook 和公开 SSE 文档。
- `product_image`、场景替换、抠图、放大、换色、视频、TTS、数字人、长视频切片。
- `TTS -> 数字人`、`分镜 -> 视频 -> 合成` 的执笔 DAG 编排。
