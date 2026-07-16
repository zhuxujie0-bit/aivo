# Fal Qwen 音色克隆与本地开发会话修复设计

## 目标

将 Aivo 数字人口播中的“克隆我的声音”从 HeyGen 音色克隆和 HeyGen TTS 迁移到 Fal 托管的 Qwen3-TTS 1.7B，同时继续使用 HeyGen 完成数字人口型生成。修复本地开发登录仍签发旧 Cookie 导致接口鉴权失败的问题，使本地数字人完整流程可以被稳定验证。

本次调整必须满足：

- 新克隆音色由 Fal Qwen 生成，不再占用 HeyGen 音色库名额。
- 克隆音色的配音由 Fal Qwen 生成，结果仍可进入现有 HeyGen 对口型流程。
- 预置音色继续使用现有 Fal MiniMax TTS，不改变用户选择和听感。
- 历史 HeyGen 克隆音色在迁移期内仍可用于配音，避免旧任务立即失效。
- 前端接口保持 `cloneId -> 轮询 -> voiceId` 的现有异步契约。
- 声音克隆仍按现有规则收取 `+15` 算力，TTS 仍使用现有 `TTS_COST`。
- 本地开发登录签发包含 `sessionId` 的新会话 Cookie，并能通过单设备会话校验。

## 非目标

- 不迁移 HeyGen 数字人口型接口；HeyGen 仍负责最终对口型。
- 不改动数字人背景替换、Bria 抠像或 FFmpeg 合成链路。
- 不为音色克隆新增用户可见的音色管理后台或数据库表。
- 不承诺供应商层面的“绝对无限”；Fal 仍可能存在账号额度、并发、限流和文件保存期限。
- 不使用阿里云 DashScope Key；本方案只使用服务端已有的 `FAL_KEY`。
- 不用 IP 识别本地设备；IP 和 User-Agent 只保留为会话审计信息。

## 当前问题

### 声音链路

当前 `src/lib/spokesperson.ts` 的非预置音色路径为：

```text
样本音频
  -> HeyGen voice clone
  -> HeyGen voiceId
  -> HeyGen TTS
  -> 重新上传到 fal.storage
  -> HeyGen lipsync
```

这使声音克隆受 HeyGen 音色库和 HeyGen TTS 约束。用户希望使用 Fal 上的千问音色克隆，减少对 HeyGen 音色名额的依赖。

### 本地开发登录

当前 `src/app/api/dev-login/route.ts` 仍使用旧版 `signUid(userId)` 签发：

```text
<userId>.<signature>
```

单设备登录上线后，受保护接口要求 Cookie 中同时包含 `sessionId`，并与 `users.active_session_id` 一致。旧开发 Cookie 因缺少 `sessionId` 会被判定为已被替换的会话，导致 `/api/user/me` 返回 `401`，后续扣费接口可能表现为 `user_not_found` 或无法继续生成。

## 推荐架构

### 新克隆音色流程

```text
用户上传音频或口播视频
  -> 视频素材先用现有 FFmpeg 提取 MP3
  -> Fal Qwen3-TTS clone-voice/1.7b 异步队列
  -> speaker embedding (.safetensors)
  -> 可选：复制到 Aivo 对象存储，提升持久性
  -> 编码为 Aivo 不透明 voiceId
  -> Fal Qwen3-TTS text-to-speech/1.7b
  -> Fal CDN 音频
  -> 现有 HeyGen lipsync
  -> 背景后处理与资产保存
```

使用的 Fal 模型：

- 克隆：`fal-ai/qwen-3-tts/clone-voice/1.7b`
- 配音：`fal-ai/qwen-3-tts/text-to-speech/1.7b`

两者均通过服务端 `@fal-ai/client` 和现有 `FAL_KEY` 调用，Key 不发送到浏览器。

### Provider 分工

| 能力 | 新任务 Provider | 兼容策略 |
| --- | --- | --- |
| 预置音色 TTS | Fal MiniMax | 保持现状 |
| 新音色克隆 | Fal Qwen3-TTS 1.7B | 不再提交 HeyGen voice clone |
| 新克隆音色 TTS | Fal Qwen3-TTS 1.7B | 使用 speaker embedding |
| 历史克隆音色 TTS | HeyGen | 迁移期保留兜底 |
| 数字人口型 | HeyGen | 保持现状 |
| 背景替换 | Fal Bria + FFmpeg | 保持现状 |

## Fal 请求与结果

### 克隆提交

输入：

```ts
{
  audio_url: string;
  reference_text?: string;
}
```

输出：

```ts
{
  speaker_embedding: {
    url: string;
    content_type?: string;
    file_name?: string;
    file_size?: number;
  };
}
```

克隆继续使用 Fal 队列：

1. `POST /api/voice-clone` 调用 `fal.queue.submit()`，立即返回 `{ cloneId, status: "processing" }`。
2. 前端沿用现有 GET 轮询。
3. 服务端通过 `fal.queue.status()` 判断处理中、完成或失败。
4. 完成后调用 `fal.queue.result()` 取得 speaker embedding。
5. 只有克隆成功并首次写入任务时才扣除声音克隆算力，重复轮询不得重复扣费。

### 克隆音色 TTS

输入：

```ts
{
  text: string;
  speaker_voice_embedding_file_url: string;
  reference_text?: string;
  language: "Auto";
}
```

输出：

```ts
{
  audio: {
    url: string;
    duration?: number;
    content_type?: string;
  };
}
```

现有翻译逻辑仍在 TTS 前执行。传给 Qwen 的 `language` 使用 `Auto`，由已经翻译完成的文本决定实际语言。

## Aivo 音色 ID

Fal Qwen 返回的是 embedding 文件而不是 HeyGen 风格的短音色 ID。前端和任务记录不应直接判断供应商 URL，因此新增不透明 ID：

```text
fal-qwen:<seal(embeddingUrl)>
```

`seal/open` 复用 `src/lib/seal.ts` 的 AES-256-GCM 认证加密。浏览器只能持有不可读、不可伪造的令牌，只有配置了 `MEDIA_PROXY_SECRET` 的服务端能够还原 embedding URL。相比 Base64 或仅 HMAC 签名，这同时防止读取和篡改，并且无需新增音色映射表。

新增纯函数：

```ts
encodeFalQwenVoiceId(embeddingUrl: string): string
decodeFalQwenVoiceId(voiceId: string): string | null
isFalQwenVoiceId(voiceId: string): boolean
```

规则：

- 编码前只接受 HTTPS URL。
- 解码后再次校验 URL 协议和受信任 Host。
- 允许 Fal CDN、Aivo 对象存储和现有受控媒体代理解析后的源地址。
- 缺少 `MEDIA_PROXY_SECRET`、密文被篡改、空地址、非 HTTPS 或未授权 Host 一律拒绝，不发起服务端下载或模型请求。
- `/api/tts` 针对 `fal-qwen:` ID 单独校验，不再用旧的 80 字符正则限制它。

优先将 `.safetensors` embedding 复制到 Aivo 对象存储，并以克隆请求 ID 形成稳定路径。对象存储未配置或复制失败时可暂时回退 Fal 原始 URL，但需要记录告警，因为供应商 URL 的长期有效期不属于 Aivo 控制范围。

## 历史 HeyGen 音色兼容

现有任务可能已经保存 HeyGen voiceId。迁移时采用渐进策略：

- 新克隆结果始终带 `fal-qwen:` 前缀，绝不再调用 HeyGen clone。
- 预置音色仍通过 `isPresetVoice()` 路由到 MiniMax。
- `fal-qwen:` 音色路由到 Fal Qwen TTS。
- 其他通过旧校验的短音色 ID 暂时路由到 HeyGen TTS，作为历史任务兼容。
- 旧 HeyGen 兼容路径记录 Provider 日志，后续可统计使用量并在确认无人使用后移除。

这样可以迁移新增流量，同时不破坏已经存入 `spokesperson` 任务数据的历史音色。

## 语速处理

Fal Qwen 当前 TTS 输入不提供与现有 UI 一致的 `speed` 字段。为保持用户体验：

- `speed = 1` 时直接返回 Fal 音频，不增加本地处理。
- `speed != 1` 时下载 Fal 音频，使用 FFmpeg `atempo` 在 `0.5-2.0` 范围内调整速度，再上传到 `fal.storage`。
- FFmpeg 不可用时返回明确错误并触发现有 TTS 退款，不静默忽略用户选择。
- 语速处理只改变音频播放速度，不改变音高。

## API 契约

### `/api/voice-clone`

前端契约不变：

```ts
// POST
{ cloneId: string; status: "processing" }

// GET processing
{ cloneId: string; status: "processing" }

// GET completed
{
  status: "completed";
  voiceId: string;
  previewUrl?: string;
  cost: number;
}
```

Qwen clone 接口不直接返回试听音频，因此 `previewUrl` 保持可选，不为了试听额外触发一次付费 TTS。用户点击正式生成配音时再产生 TTS 调用。

克隆状态类型改为 Provider 无关的 `VoiceCloneStatusResult`，不能继续从 `heygen.ts` 导出 `HeyGenCloneStatusResult` 作为公共类型。

### `/api/tts`

路由规则：

```text
预置音色 -> MiniMax TTS
fal-qwen:* -> Qwen TTS
历史短音色 ID -> HeyGen TTS 兼容路径
其他值 -> 400
```

响应契约继续为：

```ts
{
  audioUrl: string;
  durationMs?: number;
  translatedText: string;
  cost: number;
}
```

## 本地开发登录修复

`src/app/api/dev-login/route.ts` 只在 `NODE_ENV=development` 可用，改为：

1. 根据 `?user=a|b` 或 `DEV_USER_ID` 解析测试用户。
2. 调用 `startUserSession(userId, req)` 创建新 session 并写入 `users.active_session_id`。
3. 通过 `setUserSessionCookies(res, userId, sessionId)` 签发新格式 Cookie。
4. 测试用户不存在或数据库无法创建会话时返回明确的本地开发错误，不签发无效 Cookie。
5. 移除对旧 `signUid()` 的直接使用。

本地测试用户算力属于测试数据问题，不在生产代码中自动赠送。回归验证可通过本地 fixture 或一次性 SQL 为测试用户补充算力，禁止把本地充值逻辑带入生产登录接口。

## 错误处理

- Fal 未配置：返回 Provider 配置错误，TTS 已扣算力必须退款。
- 样本过短、无清晰人声：沿用 `audio_too_short` 及用户可理解提示。
- Fal 队列失败：任务标记 `voice-clone-failed`，不扣克隆算力。
- 克隆完成但缺少 embedding：按供应商结果异常处理，不返回伪造音色 ID。
- embedding URL 过期或不可访问：提示重新克隆，TTS 扣费退款。
- Qwen TTS 返回空音频：TTS 失败并退款。
- HeyGen 历史音色失效：提示旧音色需要重新克隆，不把错误描述成 Qwen 问题。
- 去掉“HeyGen 音色数量已满”这类仅适用于新克隆旧实现的前端提示。
- 本地 session 创建失败：返回 `503` 或明确开发错误，避免继续进入匿名扣费链路。

## 安全与隐私

- `FAL_KEY` 仅存在服务端环境变量。
- 克隆样本和 embedding 地址必须经过 URL 白名单验证。
- 服务端不得抓取用户任意输入的 URL。
- 日志记录 Provider、模型、requestId 和阶段，不记录完整样本 URL、embedding 内容或用户文案。
- 用户须确认已获授权使用样本声音；现有页面授权提示继续保留。
- embedding 是可复用的声音身份数据，应按敏感生成资产对待，不出现在公开页面或客户端日志。

## 计费

- Aivo 声音克隆继续收取 `VOICE_CLONE_SURCHARGE`，当前 UI 显示 `+15`。
- 克隆扣费发生在 Fal 成功返回可用 embedding 后，并保持任务级幂等。
- TTS 继续收取现有 `TTS_COST`，失败时沿用退款机制。
- 旧 HeyGen 兼容 TTS 和新 Qwen TTS 对用户使用同一套 Aivo 算力价格，先避免迁移期间价格不一致。
- 外部成本改为 Fal Qwen 成本；部署后通过日志统计实际字符数、时长和失败率，再评估是否调整产品算力定价。

## 可观测性

为每次声音请求记录结构化字段：

```text
provider=fal-qwen|minimax|heygen-legacy
model=<model-id>
operation=clone|tts
requestId=<provider-request-id>
jobId=<aivo-job-id>
status=processing|completed|failed
durationMs=<server-duration>
```

不得记录 `FAL_KEY`、完整 embedding URL、完整声音样本 URL 或用户完整文案。

## 测试策略

实施必须先补失败测试，再修改业务代码。

### 单元与回归测试

- 模型 ID 默认值和环境变量覆盖。
- `encodeFalQwenVoiceId()` 与 `decodeFalQwenVoiceId()` 往返一致。
- 非法协议、非法 Host、被篡改的密文和空 embedding 被拒绝。
- 新克隆使用 `fal.queue.submit()`，请求模型和字段正确。
- 轮询处理中不取结果、不扣费。
- 完成后读取 embedding、生成不透明 voiceId，并且重复轮询不重复扣费。
- Fal 克隆失败返回 Provider 无关错误，不调用 HeyGen clone。
- 预置音色仍调用 MiniMax。
- `fal-qwen:` 音色调用 Qwen TTS 并传入解码后的 embedding URL。
- 历史短音色 ID 仍调用 HeyGen TTS。
- 非 1 倍速执行 FFmpeg `atempo`，1 倍速不执行。
- TTS 失败触发退款。
- dev-login 使用 `startUserSession()` 和 `setUserSessionCookies()`，不再使用 `signUid()`。
- dev-login 测试用户不存在时不签发 Cookie。

### 本地集成验证

1. 使用 `user=a` 登录后，`/api/user/me` 返回 `200`。
2. 提交 10 秒以上清晰音频，观察 clone 请求进入 Fal Qwen 队列。
3. 轮询完成后取得 `fal-qwen:` voiceId。
4. 用该 voiceId 生成中文和英文短配音。
5. 将 Qwen 音频提交给现有 HeyGen lipsync，确认可以生成口型视频。
6. 视频完成后确认背景处理、播放、下载和“我的资产”不受影响。

真实 Fal 和 HeyGen 集成验证会产生外部费用。自动测试默认 Mock Provider；真实短样本验证只在明确允许外部调用后执行，并控制样本和文案长度。

## 发布与回滚

发布顺序：

1. 合并音色 ID、Fal Qwen Provider 和回归测试。
2. 部署 dev，验证本地/开发环境克隆、TTS 和 HeyGen 对口型。
3. 观察 Fal 请求成功率、延迟、限流和 embedding 可访问性。
4. 推送 main，保留 HeyGen 历史 TTS 兼容路径。
5. 后续确认历史使用量为零后，再单独移除 HeyGen clone/TTS 辅助函数。

回滚时只需把“新克隆”路由切回旧 Provider；已生成的 `fal-qwen:` voiceId 解析和 Qwen TTS 路径必须保留，避免回滚后新音色全部失效。

## 验收标准

1. 新声音克隆只调用 Fal Qwen，不调用 HeyGen voice clone。
2. 新克隆返回可复用的 `fal-qwen:` voiceId，页面现有轮询流程无需改版。
3. 新克隆音色的 TTS 由 Fal Qwen 生成，并能被现有 HeyGen 对口型接受。
4. 预置音色和历史 HeyGen 音色继续可用。
5. 语速选择仍生效，处理失败不会静默输出错误速度。
6. 克隆和 TTS 的现有算力扣费、幂等和退款规则保持正确。
7. 本地 dev-login 签发新会话 Cookie，`/api/user/me` 可通过单设备会话校验。
8. 代码不引入 DashScope Key，不把 `FAL_KEY` 暴露给客户端。
9. 类型检查、生产构建和新增回归测试通过。

## 参考

- Fal Qwen3-TTS Clone Voice 1.7B: https://fal.ai/models/fal-ai/qwen-3-tts/clone-voice/1.7b/api
- Fal Qwen3-TTS Text to Speech 1.7B: https://fal.ai/models/fal-ai/qwen-3-tts/text-to-speech/1.7b/api
