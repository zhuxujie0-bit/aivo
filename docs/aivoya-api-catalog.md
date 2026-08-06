# AIVO 媒体能力 API 目录（供 AIVOYA 接入）

更新日期：2026-08-05

## 1. 先说结论

本文件列出两层接口，不能混用：

1. **当前 AIVO 内部路由**：已经被 AIVO 网页使用，但依赖浏览器登录 Cookie、AIVO 用户算力和页面数据结构。它们不能直接暴露给 AIVOYA，也不能把 Fal、OpenAI、Ark、HeyGen 密钥交给 AIVOYA。
2. **AIVO 账号 Key 媒体 API**：AIVOYA 应调用这一层。统一使用 AIVO 账号生成的 `aivo_live_...` Key、异步 Job、任务查询和稳定错误码。第一批图片任务已在 AIVO 的 `/api/v1/media/*` 落地。

推荐职责边界：

```text
AIVOYA：用户、租户、执笔 Agent、内容资产、业务配额与界面
    -> AIVO 服务间媒体 API
AIVO：供应商路由、供应商密钥、媒体 Job、结果标准化
    -> Fal / OpenAI / Ark / HeyGen
```

## 2. 当前可复用能力总览

| 模块 | 当前 AIVO 内部路由 | 当前供应商/模型 | 建议 AIVO API `operation` | 任务模式 |
| --- | --- | --- | --- | --- |
| 海报生成 | `POST /api/generate` | OpenAI GPT Image 或 Seedream 5 | `poster` | 当前同步；封装后异步 |
| 商品图生成 | `POST /api/generate`、`POST /api/generate-platform-main` | OpenAI GPT Image 或 Seedream 5 | `product_image` | 当前混合；封装后异步 |
| 商品图编辑 | `POST /api/ai-tool/regenerate` | Seedream 5 Edit，OpenAI 兜底 | `image_edit` | 异步 |
| 场景替换 | `POST /api/ai-tool/scene` | Fal Bria Background Replace | `scene_replace` | 异步 |
| 智能抠图 | `POST /api/ai-tool/cutout` | Fal EVF-SAM / BiRefNet | `cutout` | 异步 |
| AI 超清 | `POST /api/ai-tool/upscale` | Fal Aura SR | `upscale` | 异步 |
| 商品换色 | `POST /api/ai-tool/recolor` | Seedream 5 Edit，OpenAI 兜底 | `recolor` | 异步 |
| 产品图翻译 | `POST /api/ai-tool/translate` | Seedream 5 Edit，OpenAI 兜底 | `image_translate` | 异步 |
| 局部重绘 | `POST /api/ai-tool/inpaint` | 图片编辑 Provider | `inpaint` | 异步 |
| 扩图 | `POST /api/ai-tool/outpaint` | 图片编辑 Provider | `outpaint` | 异步 |
| 去文字 | `POST /api/ai-tool/text-removal` | 图片编辑 Provider | `text_remove` | 异步 |
| AI 拆图/裁剪 | `POST /api/ai-tool/crop` | AIVO 图像处理 | `image_crop` | 异步 |
| 爆款图复刻 | `POST /api/ai-tool/viral-image` | OpenAI / Fal 图片链路 | `viral_image` | 异步 |
| 文生/图生视频 | `POST /api/generate-video` | Fal / Ark，按模型配置路由 | `video_generate` | 异步 |
| 爆款视频复刻 | `POST /api/ai-tool/viral-video` | 视频 Provider | `viral_video` | 异步 |
| AI 编剧分镜 | `POST /api/video-storyboard` | LLM | `storyboard` | SSE / 短任务 |
| 分镜首帧 | `POST /api/storyboard-frames` | 图片 Provider | `storyboard_frames` | SSE / 异步 |
| 分镜视频与合成 | `POST /api/storyboard-video` | Fal / Ark / FFmpeg | `storyboard_video` | SSE / 异步 |
| TTS | `POST /api/tts` | 预置音色、Qwen 克隆音色或历史 HeyGen 音色 | `tts` | 异步 |
| 音色克隆 | `POST /api/voice-clone` | Fal Qwen Voice Clone | `voice_clone` | 异步 |
| 数字人任务 | `POST /api/spokesperson/jobs` | AIVO Job 编排 | `digital_human` | 异步 |
| 数字人对口型 | `POST /api/generate-video` | HeyGen Lip Sync | `digital_human_lipsync` | 异步 |
| 数字人背景图 | `POST /api/spokesperson/background/generate` | Seedream 5 | `digital_human_background` | 异步 |
| 数字人二次合成 | `POST /api/spokesperson/recompose` | FFmpeg 本地合成 | `digital_human_recompose` | 异步 |
| 长视频切片 | `POST /api/clip`，`GET /api/clip-status` | HeyGen AI Clipping / 本地剪辑链路 | `video_clip` | 异步 |
| 画幅重构 | `POST /api/clip-reframe` | FFmpeg / 本地处理 | `video_reframe` | 异步 |
| 资源上传 | `POST /api/upload` | Fal Storage / 本地降级 | `upload` | 同步 |
| 生成资产查询 | `GET /api/generations` | AIVO 数据库 | `assets_list` | 同步 |
| 项目查询 | `GET /api/projects` | AIVO 数据库 | 不建议由 AIVOYA 调用 | 同步 |

## 3. 当前内部接口的使用说明

### 3.1 图片与商品图

| 路由 | 最小请求字段 | 当前响应重点 |
| --- | --- | --- |
| `POST /api/generate` | `prompt`, `imageUrl?`, `ratio?` | 同步返回 `imageUrl`；当前不创建 `assetId`，不适合与 `/api/generate-status` 配对 |
| `POST /api/ai-tool/cutout` | `imageUrl`, `prompt?` | `url`, `subject`, `bbox` |
| `POST /api/ai-tool/upscale` | `imageUrl` | `url` |
| `POST /api/ai-tool/scene` | `imageUrl`, `prompt` | `url` |
| `POST /api/ai-tool/recolor` | `imageUrl`, `prompt` | `url` |
| `POST /api/ai-tool/translate` | `imageUrl`, `targetLang`, `mode?`, `protectedTerms?` | `url` |
| `POST /api/ai-tool/inpaint` | `imageUrl`, `maskUrl`, `prompt?` | `url` |
| `POST /api/ai-tool/outpaint` | `imageUrl`, `direction`, `amount` | `url` |
| `POST /api/ai-tool/text-removal` | `imageUrl` | `url` |
| `POST /api/ai-tool/regenerate` | `imageUrl` | `url` |

图片编辑类路径会先做 URL 白名单校验，并以 AIVO 当前用户为扣费主体。返回的媒体 URL 通常是 AIVO 的 `/api/m/...` 代理地址或 Fal Storage URL。

注意：`POST /api/generate` 是旧页面路由，当前不调用统一扣费守卫，也不写入 `generated_assets`。它会消耗 AIVO 服务端配置的图片供应商账户（`OPENAI_IMAGE_API_KEY` 或 `OPENAI_API_KEY`，以及需要托管结果时的 `FAL_KEY`），因此绝不能作为 AIVOYA 的对外接入接口。`GET /api/generate-status` 只服务于由 `POST /api/generate-stream` 创建并持久化的图片资产，不能查询 `POST /api/generate` 的结果。

### 3.2 视频、分镜与营销视频

| 路由 | 最小请求字段 | 当前响应/过程 |
| --- | --- | --- |
| `POST /api/generate-video` | `prompt`, `images?`, `model?`, `ratio?`, `duration?`, `requestKey?` | 创建或恢复视频任务，需继续查状态 |
| `POST /api/video-status` | 视频任务标识 | 任务进度、成功视频 URL 或失败信息 |
| `POST /api/video-storyboard` | `brief`, `language?`, `platform?`, `durationS?`, `presenter?` | SSE 输出计划和候选分镜 |
| `POST /api/storyboard-frames` | `shots`，以及项目/语言等上下文 | SSE 输出各镜首帧进度与图片 |
| `POST /api/storyboard-video` | `shots`，以及音频/语言/模型等上下文 | SSE 输出镜头生成、拼接和成片进度 |
| `POST /api/ai-tool/viral-video` | 商品/参考图与视频复刻参数 | 返回视频复刻任务或结果 |
| `POST /api/clip` | `videoUrl` 或 `videoUrls` 或 `assetId`，以及 `prompt`、比例、片段数等 | 返回切片 Job；随后查询状态 |
| `GET /api/clip-status` | `id` | 切片任务状态与视频结果 |
| `POST /api/clip-reframe` | 视频来源和画幅参数 | 画幅重构结果 |

### 3.3 音色与数字人

| 路由 | 最小请求字段 | 当前响应/过程 |
| --- | --- | --- |
| `POST /api/spokesperson/jobs` | 可选 `inputs` | 创建数字人 6 步工作流 Job |
| `GET /api/spokesperson/jobs` | 无 | 当前用户数字人 Job 列表 |
| `GET /api/spokesperson/jobs/:id` | Job ID | 当前 Job 与各阶段结果 |
| `POST /api/voice-clone` | `jobId`, `requestKey`, `audioUrl` 或 `videoUrl`, `consent` | 克隆音色任务与状态 |
| `POST /api/tts` | `jobId`, `requestKey`, `text`, `voiceId`, `speed?`, `targetLang?` | 配音任务与音频 URL |
| `POST /api/generate-video` | 数字人 Job 相关字段、音频/视频输入、`requestKey` | 对口型任务 |
| `POST /api/spokesperson/background/generate` | 背景描述和 Job 上下文 | Seedream 背景图片 |
| `POST /api/spokesperson/recompose` | Job ID、人物大小/位置/柔化等合成参数 | 本地 FFmpeg 二次合成结果 |

数字人流程依赖 AIVO 的用户会话、算力账本、Job 归属和供应商回调，绝不能把现有网页路由直接暴露为外部接口。

### 3.4 文件、资产与下载

| 路由 | 用途 | 重要限制 |
| --- | --- | --- |
| `POST /api/upload` | 上传图片、音频、视频 | `multipart/form-data`；当前需 AIVO 登录；图片单个上限 25 MB、视频单个上限 100 MB、请求总上限 200 MB |
| `GET /api/generations` | 当前用户最近已完成生成资产 | 当前基于 AIVO 用户，不是 AIVOYA tenant |
| `POST /api/generations` | 资产保存兜底 | 正常生成流程一般由服务端自动保存 |
| `PATCH /api/generations` | 把 pending 视频资产标为完成 | 仅内部流程使用 |
| `POST /api/download` | 图片下载和 jpg/png/webp 转码 | AIVO 订阅/水印规则会参与 |
| `GET /api/projects` | 当前 AIVO 用户项目列表 | 应由 AIVOYA 自己维护项目，不建议跨系统复用 |

## 4. AIVOYA 应调用的统一 API 契约（第一批已实现）

### 4.1 认证和共用 Header

```http
Authorization: Bearer aivo_live_...
Content-Type: application/json
Idempotency-Key: <aivoya-tenant-and-request-unique-key>
X-AIVO-Workspace: aivoya
```

- AIVO 账号持有人在 AIVO 账号设置中创建或轮换自己的 Key，把完整 Key 交给 AIVOYA 后端/Worker 保存；Key 不允许下发给浏览器或 Agent。
- 新创建或轮换的 Key 应包含 `media.jobs.write` 和 `media.jobs.read`。`media.jobs.write` 可创建首批全部七个图片 operation；旧 Key 如果只有 `media.poster.write`，只能创建 `poster`，要创建 `product_image`、`scene_replace`、`cutout`、`upscale`、`recolor`、`image_translate` 必须轮换 Key。查询状态和 SSE 必须有 `media.jobs.read`。
- AIVO 不需要 AIVOYA 共享服务 Token；AIVO 不返回 Fal、OpenAI、Ark、HeyGen 的原始字段、供应商密钥、供应商 Job ID 或供应商原始错误。
- `X-AIVO-Workspace: aivoya` 只作为审计、事件隔离和幂等命名空间，永远不是扣费主体，也不能选择或冒充被扣费账号。
- 计费主体只来自 `Authorization` 中 Key 所属 AIVO 账号的有效算力余额（个人余额或企业有效权益）。AIVO 服务端按 operation 计算成本，在调度供应商前扣费；失败或取消进入终态的已扣费 Job 会退回原扣费来源。
- 每次 `POST` 必须带唯一 `Idempotency-Key`。同一个 Key、工作区、键和请求体会返回同一个 Job；同键但不同请求体返回 `409 IDEMPOTENCY_CONFLICT`。
- 图片输入 URL 必须是公开 HTTPS 地址，并且主机名须与 AIVO 的 `AIVO_SERVICE_ALLOWED_INPUT_HOSTS` 环境变量白名单**精确匹配**；配置 `aivoya-cdn.example` 不会自动允许它的子域名。
- 为兼容既有 AIVO 公开 API Key，未携带 `X-AIVO-Workspace` 的旧任务查询和取消请求仍走旧接口；AIVOYA 请求必须携带该 Header，因此只会进入本节的账号 Key 媒体 Job 账本。

### 4.2 创建统一媒体任务

```http
POST /api/v1/media/jobs
```

请求：

```json
{
  "operation": "poster",
  "request": {
    "prompt": "为德国工业展生成精冲齿板海报，突出 IATF16949 和 ±0.01mm 精度",
    "input_urls": ["https://aivoya-storage.example/gear.png"],
    "aspect_ratio": "4:5",
    "language": "de-DE",
    "options": {
      "quality": "hd"
    },
    "metadata": {
      "tenant_id": "tenant_123",
      "content_plan_id": "plan_456",
      "source": "aivoya.zhibi"
    }
  }
}
```

首批 operation 的最小 `request` 字段如下。所有请求都可附加 `aspect_ratio`（默认 `1:1`）和 `metadata`；输入图片都使用 `input_urls` 数组。

| operation | 必填字段 | 可选字段 |
| --- | --- | --- |
| `poster` | `prompt` | `input_urls`（参考图）、`language`、`options.quality`（`standard` / `hd`） |
| `product_image` | `prompt` | `input_urls`（参考图）、`language`、`options.quality` |
| `scene_replace` | `prompt`、一个 `input_urls` | `aspect_ratio` |
| `cutout` | 一个 `input_urls` | `prompt`（当前保留给后续主体选择） |
| `upscale` | 一个 `input_urls` | 无 |
| `recolor` | `prompt`、一个 `input_urls` | 无 |
| `image_translate` | `target_language`、一个 `input_urls` | `options.mode`（`faithful` / `commerce`）、`options.protected_terms` |

`input_urls` 只能填已在 AIVO 白名单中的公开 HTTPS 域名；AIVOYA 应先把上传素材写进自己的对象存储/CDN，再提交 URL。

成功必须立即返回 `202 Accepted`：

```json
{
  "id": "smj_01JPOSTER",
  "state": "queued",
  "operation": "poster",
  "created_at": "2026-08-03T08:00:00.000Z",
  "status_url": "/api/v1/media/jobs/smj_01JPOSTER"
}
```

### 4.3 查询、取消和事件

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `/api/v1/media/jobs/:id` | 查询 `queued`、`running`、`succeeded`、`failed`、`cancelled` |
| `POST` | `/api/v1/media/jobs/:id/cancel` | 取消未进入终态的任务 |
| `GET` | `/api/v1/media/jobs/:id/events` | SSE 读取任务进度，支持 `Last-Event-ID` 断线续传 |

成功终态示例：

```json
{
  "id": "smj_01JPOSTER",
  "state": "succeeded",
  "operation": "poster",
  "result": {
    "output_urls": ["https://aivo-output.example/smj_01JPOSTER/01.jpg"],
    "mime_type": "image/jpeg",
    "generation_parameters": {
      "operation": "poster",
      "aspect_ratio": "4:5"
    }
  }
}
```

失败终态必须是稳定错误码，不把供应商原文直接透给前端：

```json
{
  "id": "smj_01JPOSTER",
  "state": "failed",
  "error": {
    "code": "PROVIDER_REQUEST_FAILED",
    "message": "Image provider rejected the request"
  }
}
```

稳定错误码如下：`AIVO_API_KEY_INVALID`（401，账号 Key 无效、过期或已撤销）、`AIVO_API_SCOPE_DENIED`（403，Key 缺少所需 scope）、`AIVO_INSUFFICIENT_CREDITS`（402，Key 所属账号算力不足）、`VALIDATION_ERROR`、`INPUT_URL_NOT_ALLOWED`、`PROVIDER_NOT_CONFIGURED`、`PROVIDER_RATE_LIMITED`、`PROVIDER_REQUEST_FAILED`、`JOB_NOT_FOUND`、`JOB_NOT_CANCELLABLE`、`IDEMPOTENCY_CONFLICT`。

SSE 只发送 `progress` 事件。事件数据的固定外层字段为 `id`、`state`、`type`、`data`、`created_at`；`type` 目前可能为 `queued`、`started`、`succeeded`、`failed` 或 `cancelled`。例如：

```text
id: sme_01HXYZ
event: progress
data: {"id":"smj_01JPOSTER","state":"running","type":"started","data":{"operation":"poster"},"created_at":"2026-08-06T08:00:00.000Z"}
```

## 5. AIVOYA 接入顺序

### 第一批：图片能力

1. `poster`
2. `product_image`
3. `scene_replace`
4. `cutout`
5. `upscale`
6. `recolor`
7. `image_translate`

原因：输入和输出都是图片，统一 Job 模型最简单；AIVOYA 生成完成后下载 `output_urls` 到自己的 MinIO/S3，再创建 `ContentAsset`。

### 第二批：视频内容能力

1. `storyboard`
2. `storyboard_frames`
3. `video_generate`
4. `storyboard_video`
5. `video_clip`

视频必须统一采用异步任务；AIVOYA Worker 轮询或监听 SSE，不能在 HTTP 请求中等待视频成片。

### 第三批：语音和数字人

1. `voice_clone`
2. `tts`
3. `digital_human_lipsync`
4. `digital_human_background`
5. `digital_human_recompose`

这部分要增加素材授权记录、克隆音色归属、失败退款和供应商回调验签，不能只复制图片 API。

## 6. 当前实施状态

| 项目 | 状态 |
| --- | --- |
| AIVO 内部媒体能力 | 已存在，可复用 |
| AIVO 用户 API Key 的生成/哈希验证函数 | 已接入外部媒体路由；新 Key 支持 `media.jobs.write` / `media.jobs.read` |
| AIVO 账号 Key 鉴权 | 已实现：`Authorization: Bearer aivo_live_...` + `X-AIVO-Workspace`，与浏览器会话隔离 |
| `/api/v1/media/jobs` 创建接口 | 已实现：入队后返回 `202` |
| AIVO 媒体 Job 表、幂等记录、事件表 | 已实现：先运行 `sql/0032_service_media_jobs.sql`，再运行 `sql/0033_service_media_account_billing.sql` |
| AIVO 统一查询、取消、SSE 接口 | 已实现：状态、取消、`Last-Event-ID` 续传 |
| AIVOYA `AivoApiProvider` | 未实现 |
| AIVOYA Worker 下载结果并创建 `ContentAsset` | 未实现 |
| MCP Server | 未实现，且应在 REST API 稳定后再做 |

### 6.1 AIVO 部署配置

1. 不配置 AIVOYA 共享服务 Token，也不配置共享服务账号；AIVOYA 保存 AIVO 账号持有人提供的 `aivo_live_...` Key。
2. 设置 `AIVO_SERVICE_ALLOWED_INPUT_HOSTS`，例如 `aivoya-storage.example,aivoya-cdn.example`；不要写入 `*`，每个域名均为精确匹配。
3. 对目标 PostgreSQL 依次执行：`psql "$DATABASE_URL" -f sql/0032_service_media_jobs.sql`，再执行 `psql "$DATABASE_URL" -f sql/0033_service_media_account_billing.sql`。
4. AIVOYA 创建任务后轮询 `status_url` 或订阅 SSE；AIVO 工作区字段只写审计和幂等命名空间，扣费只扣 Key 所属账号的有效算力。

### 6.2 OpenAPI 和 Swagger

服务 API 的机器可读合同和交互式测试界面默认关闭，只有在对应环境明确设置
`AIVO_OPENAPI_DOCS_ENABLED=true` 后才可访问：

| 地址 | 用途 |
| --- | --- |
| `GET /api/v1/openapi.json` | OpenAPI 3.1 JSON。AIVOYA 可导入 Postman、Apifox 或自己的 SDK 生成器。 |
| `GET /api/v1/docs` | 同源 Swagger UI。仅供已获授权的后端开发者输入 AIVO 账号 Key 后调试，不可嵌入 AIVOYA 前端。 |

Swagger UI 不会预填、保存或返回 AIVO 账号 Key。AIVOYA 的生产代码应从自己的服务端环境变量读取 Key，使用 `Authorization: Bearer aivo_live_...`、`X-AIVO-Workspace: aivoya` 和每次创建任务的唯一 `Idempotency-Key` 调用 API。

### 6.3 DEV 安全启用步骤

合并到 `dev` 后，如需启用 DEV 文档和白名单，只使用现有 ECS SSH 部署密钥手动运行 `Provision AIVOYA Service DEV` workflow；本任务不部署。

| Secret | 用途 |
| --- | --- |
| `ECS_KNOWN_HOSTS` | DEV 服务器的固定 SSH `known_hosts` 公钥行，用于阻止中间人攻击。 |
| `ECS_HOST`、`ECS_USER`、`ECS_SSH_KEY` | 已有 DEV 部署连接信息。 |

该 workflow 只能从 `dev` 分支手动运行。它应按 `0032`、`0033` 的顺序执行迁移；`allowed_input_hosts` 为空时会保留原白名单；只有显式启用 `clear_allowed_input_hosts` 才会清空它。运行成功后，DEV 可访问 `/api/v1/openapi.json` 和 `/api/v1/docs`。生产环境必须单独配置主机白名单、文档开关和部署流程。

相关实施计划见：[AIVO Media API 与 MCP Gateway 计划](./superpowers/plans/2026-07-24-aivo-media-api-mcp.md)。

## 7. 给 AIVOYA 开发者的最低接入规则

1. AIVOYA 只从自己的服务端/Worker 调用 AIVO，不允许 Vite 前端直接请求 AIVO。
2. AIVOYA 不保存 Fal、OpenAI、Ark、HeyGen 的密钥；所有供应商密钥只留在 AIVO，AIVO 也不会返回供应商 Job ID 或供应商原始错误。
3. AIVOYA 创建任务后只保存 `aivo_job_id`，持续查询状态或消费 SSE；成功后立即下载并归档结果，不能长期依赖供应商临时 URL。
4. 每一个创建请求都必须带幂等键；同一业务动作重复提交只能得到同一个 Job。
5. AIVOYA 自己保存 tenant、用户、内容计划和业务配额；AIVO 只保存为媒体执行、审计和成本归属所必需的关联信息，扣费主体始终是 Key 所属 AIVO 账号。
