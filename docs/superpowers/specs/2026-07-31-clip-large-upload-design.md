# AI 视频剪辑 10GB 上传与视频直链导入设计

**日期：** 2026-07-31  
**状态：** 已确认设计，待实施  
**范围：** 仅 `AI 视频剪辑/混剪`（`/agent/clip`）

## 目标

让已登录用户可为 AI 视频剪辑上传最大 10GB 的本地视频，或粘贴最大
10GB 的公开视频直链。大文件不再经过 Next.js 应用、Fal Storage 或现有的
通用 `/api/upload` 路由。上传应显示真实进度，支持分片重试与恢复；视频处理
应显示真实阶段，失败不能显示为 100% 成功。

本次不更改数字人、AI 工具箱、海报、图片生成、普通素材上传或其大小限制。

## 选定方案

使用项目现有的 S3 兼容对象存储作为剪辑输入的私有源文件存储，并新增剪辑
专用的 multipart 上传会话。

1. 浏览器向 Aivo 创建上传会话，只提交文件元数据。
2. Aivo 在对象存储创建 multipart upload，并返回短时有效的分片上传 URL。
3. 浏览器将文件切为 64 MiB 分片，最多 3 路并发直传对象存储。
4. 浏览器将每个分片 ETag 回传 Aivo；Aivo 完成 multipart upload 并记录私有
   `objectKey`。
5. 剪辑任务只引用 `objectKey`。工作进程使用服务端对象存储凭证读取源视频，
   执行现有 FFmpeg/本地剪辑流程，再保存既有生成资产。

视频直链导入复用同一个输入对象格式：Aivo 的受控后台任务从 URL 流式读取，
将数据写入对象存储；不会将完整文件放入 Next 的内存。

## 接口与数据流

### 本地文件

`POST /api/clip/uploads/init`

- 需要现有用户会话。
- 输入：`name`、`size`、`contentType`。
- 校验：视频 MIME、正数大小、`size <= CLIP_MAX_UPLOAD_BYTES`。
- 创建 `clip_upload`，状态为 `uploading`，并返回 upload id、object key、分片
  大小和 multipart upload id。

`POST /api/clip/uploads/part-url`

- 需要上传所有者会话。
- 输入：upload id、part number。
- 返回该分片的短时 PUT 预签名 URL。

`POST /api/clip/uploads/complete`

- 需要上传所有者会话。
- 输入：upload id、已上传分片的 `{partNumber, etag}` 列表。
- 服务端完成 multipart upload、HeadObject 校验实际大小，并将状态置为 `ready`。

`POST /api/clip/uploads/abort`

- 允许用户取消未完成上传；服务端终止 multipart session。

浏览器在 IndexedDB 保存 upload id、文件特征、已完成 part 与 ETag。刷新页面或
短暂断网后，选择同一个文件可续传未完成分片；文件特征不一致时创建新会话。

### 公开视频直链

`POST /api/clip/import-url`

- 需要现有用户会话。
- 输入：`https` 视频直链与可选文件名。
- 创建状态为 `importing` 的 `clip_upload`，交由后台导入。
- 导入器仅允许 HTTP(S)；在每次跳转后解析并拒绝 loopback、私网、链路本地及
  保留地址，最多 3 次跳转。
- 优先通过 `HEAD` 预检查 `Content-Length` 与 MIME；无 `Content-Length` 时仍可
  流式导入，但超过上限立即中止。
- 只接受可公开直接下载的媒体 URL。网盘分享页、登录页、挑战页和过期 URL
  将返回明确错误，且不会创建可剪辑输入。
- 下载数据流式写入私有对象存储，完成后与本地上传一样成为 `ready` 状态。

### 剪辑任务

`/api/clip` 接受经验证的 ready upload id，服务端解析为私有 object key；禁止
直接将客户端任意 URL 交给工作进程。工作进程使用对象存储凭证下载到工作目录，
调用现有的视频校验、分析、剪辑、导出和资产保存流程。

状态接口返回明确阶段：

1. `uploading`：已上传字节、总字节、速度、预计剩余时间。
2. `importing`：已导入字节、总字节（可用时）。
3. `validating`：媒体探测与格式校验。
4. `analyzing`：识别与剪辑规划。
5. `rendering`：FFmpeg 合成与导出。
6. `saving`：保存生成资产。
7. `completed` 或 `failed`：失败时保持真实的最后阶段与可理解消息，绝不将
   失败伪装为 100%。

## 配置与部署要求

新增或复用以下服务端配置，浏览器不接触任何对象存储密钥：

- `CLIP_LARGE_UPLOAD_ENABLED=true`
- `CLIP_MAX_UPLOAD_BYTES=10737418240`（10 GiB；可配置提高）
- 现有 `OBJECT_STORAGE_*` 配置必须启用并指向支持 S3 multipart 的私有 bucket。
- `CLIP_WORK_DIR_MIN_FREE_BYTES=32212254720`（至少 30 GiB 空闲工作磁盘）。
- `CLIP_LARGE_JOB_CONCURRENCY=1`（首版避免多个大文件同时耗尽磁盘）。

此方案要求剪辑工作进程运行在具备持久磁盘的 VPS/worker 环境；不能把 10GB
视频的下载和 FFmpeg 处理部署在无持久磁盘、执行时长受限的 serverless function。

上传对象为私有对象。播放或下载通过短期签名 GET URL 或受鉴权的服务端代理提供，
避免将用户原始素材公开。

## 可靠性与清理

- 每个分片最多重试 3 次，指数退避；上传 UI 可手动暂停、继续、取消。
- 初始化与完成接口幂等，防止刷新或重复点击重复扣费/重复创建对象。
- 定时清理 24 小时未完成的 multipart session 和孤儿对象。
- 导入、校验、渲染失败时保留可诊断状态和安全错误码；不泄露存储凭证或内部 URL。
- 大任务入队前检查磁盘空闲空间与并发槽位；资源不足立即排队或明确拒绝。

## 验收标准

1. 仅 `/agent/clip` 的上传上限变为 10 GiB；其它模块保留现状。
2. 1GB 以上本地视频不经过 `/api/upload`，Network 中可见浏览器直接 PUT 到对象
   存储的分片请求。
3. 断开网络后恢复，选择同一文件可继续已完成分片之后的上传。
4. 公开 HTTPS 直链可在页面离开后完成导入；私网、非直链、超限链接被拒绝。
5. 完成上传/导入的视频能进入现有 AI 剪辑工作流，结果仍保存到“我的资产”。
6. 错误状态不显示 100% 成功，并明确标明上传、导入、校验、分析或渲染失败。
7. 新增单元/回归测试覆盖：权限、大小校验、分片完成、重试/恢复状态、URL
   SSRF 防护、直链超限中止、剪辑输入解析与无回归。
8. QA 在本地完整跑通两条路径：本地文件上传剪辑、公开视频直链导入剪辑。

## 非目标

- 本次不实现跨浏览器/跨设备的上传续传。
- 本次不支持需要登录、Cookie、验证码或第三方网盘分享页的视频导入。
- 本次不改变现有 AI 剪辑算法、成片模板、算力计费规则或数字人流程。
