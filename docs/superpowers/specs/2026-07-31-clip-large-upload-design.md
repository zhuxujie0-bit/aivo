# AI 视频剪辑 10GB VPS 分片上传设计

**日期：** 2026-08-07
**状态：** 已确认设计，待实施
**范围：** 仅 `AI 视频剪辑/混剪`（`/agent/clip`）

## 目标

让已登录用户可为 AI 视频剪辑上传最大 10GB 的本地视频。大文件不再经过 Fal
Storage 或通用 `/api/upload` 路由；分片由同域剪辑接口写入 DEV VPS 的私有磁盘
目录。上传显示真实进度、支持分片重试和续传；视频处理显示真实阶段，失败不显示
为 100% 成功。

本次不更改数字人、AI 工具箱、海报、图片生成、普通素材上传或其大小限制。

## 选定方案

使用 DEV VPS 的私有磁盘作为剪辑输入源文件存储，并保留既有的 multipart 上传
会话与数据库记录。

1. 浏览器向 Aivo 创建上传会话，只提交文件元数据。
2. Aivo 创建一个仅属于该用户和 upload id 的 VPS 私有目录。
3. 浏览器将文件切为 64 MiB 分片，最多 3 路并发 PUT 到同域
   `/api/clip/uploads/part`；接口校验会话、分片编号和精确字节数后流式写盘。
4. 服务端返回每片 SHA-256 作为 ETag；浏览器继续把 ETag 保存在 IndexedDB。
5. 完成接口核对所有分片、合并为私有源视频并按实际字节数标记 `ready`。
6. 剪辑工作进程直接读取 VPS 私有源视频，执行现有 FFmpeg/本地剪辑流程；成片仍
   由既有生成资产存储逻辑保存。

## 接口与数据流

### 本地文件

`POST /api/clip/uploads/init`

- 需要现有用户会话。
- 输入：`name`、`size`、`contentType`。
- 校验：视频 MIME、正数大小、`size <= CLIP_MAX_UPLOAD_BYTES`。
- 创建 `clip_upload`，状态为 `uploading`，并返回 upload id 和 64 MiB 分片大小。

`PUT /api/clip/uploads/part`

- 需要上传所有者会话。
- 输入：query 中的 upload id、part number；request body 为一个分片。
- 校验分片编号、声明总大小、请求 body 精确字节数；流式写入 VPS 私有目录。
- 返回 SHA-256 ETag；不暴露任何服务器文件路径。

`POST /api/clip/uploads/complete`

- 需要上传所有者会话。
- 输入：upload id、已上传分片的 `{partNumber, etag}` 列表。
- 服务端核验连续分片和 SHA-256 ETag，按顺序合并、校验实际大小，并将状态置为
  `ready`。

`POST /api/clip/uploads/abort`

- 允许用户取消未完成上传；服务端删除该会话的私有临时目录。

浏览器在 IndexedDB 保存 upload id、文件特征、已完成 part 与 ETag。刷新页面或
短暂断网后，选择同一个文件可续传未完成分片；文件特征不一致时创建新会话。

### 剪辑任务

`/api/clip` 接受经验证的 ready upload id，服务端解析为 VPS 私有源文件路径；
禁止将客户端任意 URL 交给工作进程。工作进程仅从受控目录读取视频，调用现有的
视频校验、分析、剪辑、导出和资产保存流程。

状态接口返回明确阶段：`uploading`、`validating`、`analyzing`、`rendering`、
`saving`、`completed` 或 `failed`。失败保留真实最后阶段和可理解消息。

## 配置与部署要求

- `CLIP_LARGE_UPLOAD_ENABLED=true`
- `CLIP_MAX_UPLOAD_BYTES=10737418240`（10 GiB）
- `CLIP_UPLOAD_STORAGE_DRIVER=vps`
- `CLIP_VPS_UPLOAD_DIR=/opt/engintel-dev/clip-inputs`
- `CLIP_WORK_DIR_MIN_FREE_BYTES=32212254720`（至少 30 GiB 空闲工作磁盘）
- `CLIP_LARGE_JOB_CONCURRENCY=1`（首版避免多个大文件同时耗尽磁盘）
- Nginx 接收体上限至少 96 MiB，并关闭该上传路径的请求体缓冲，保证 64 MiB
  分片能够持续上传。

原始视频仅保存在 VPS 私有目录，不配置静态路由或公网下载地址。仅剪辑 worker 可
读取；用户只能获取既有成片下载地址。

## 可靠性与清理

- 每个分片最多重试 3 次，指数退避；上传 UI 可暂停、继续、取消。
- 初始化和完成接口幂等，防止刷新或重复点击重复创建文件。
- 未完成分片上传 1 天后自动删除；完成后的原始源视频保留 7 天，在第 8 天删除。
  最终剪辑成片不受该清理规则影响。
- 大任务入队前检查磁盘空闲空间与并发槽位；可用空间少于源视频总大小的三倍时，
  拒绝开始任务，避免挤爆 VPS。

## 验收标准

1. 仅 `/agent/clip` 的上传上限为 10 GiB；其它模块保持现状。
2. 本地视频不经过 `/api/upload`，浏览器以 64 MiB 分片上传到同域剪辑接口。
3. 断网后选择同一文件可继续已完成分片之后的上传。
4. 完成上传的视频能进入既有 AI 剪辑流程，结果仍保存到“我的资产”。
5. 错误状态不显示 100% 成功，并明确标明上传、校验、分析或渲染失败。
6. 自动清理 1 天未完成上传与 7 天前的原始视频，不删除成片。
7. 回归测试覆盖大小校验、分片写入、重试/恢复、完成、清理与剪辑输入解析。

## 非目标

- 本次不实现公开视频直链导入；后续接入 OSS 后再独立实现。
- 本次不实现跨浏览器/跨设备的上传续传。
- 本次不改变现有 AI 剪辑算法、成片模板、算力计费规则或数字人流程。
