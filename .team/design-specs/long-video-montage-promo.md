# 长视频 / 混剪宣传片 —— 设计方案

> 目标:把一句产品/品牌简介，自动产出一支 **30s–2min 宣传片级长视频**。
> 架构定调：**结构固定的流水线**（分镜 → 关键帧图 → 并行图生视频 → ffmpeg 合成），
> **复用 agent 模式的持久化 / SSE 进度 / 断线恢复 / 成本门，但不用 agent 的模型决策循环**。

---

## 1. 目标用例

| 用例 | 时长 | 特点 |
|---|---|---|
| **宣传片**（主力） | 30s–2min | 有叙事弧、配乐、配音、字幕、品牌片头尾、转场。要"成片感"。 |
| **混剪/种草** | 15–45s | 多镜头快剪、节奏快、踩节拍卡点。 |

**输入**：产品名 + 卖点 + （可选）产品参考图 + 时长 + 平台 + 风格/情绪。
**输出**：一支成片 `.mp4`（带配乐/字幕/品牌片头尾）。

---

## 2. 为什么是流水线，不是 agent 循环

- 宣传片是**结构固定**的活（分镜→出片→拼接），不需要模型逐步动态决策 → 流水线，不是 agent 决策循环。
- agent loop **串行**（一个工具跑完才下一个）→ 10 个片串行慢到离谱；混剪片段**互相独立** → 必须**并行**。
- 但混剪是个跑几分钟的长任务，agent 模式已经有的 **PG 持久化 / SSE 进度 / 断线恢复 / timeline / 成本确认门** 正好复用。
- 结论：**固定流水线 + 套 agent 的管道基础设施**。

---

## 2.5 ⭐ 核心修订（2026-06 SeedDance 2.0 调研）—— 连贯交给 SeedDance 原生，ffmpeg 退到拼装层

**最重要一条：别用「N 个独立片段 → ffmpeg 硬拼」做长视频主体**（那是给没有续接能力的模型的下策，逐片漂移 + 硬切缝）。SeedDance 2.0（你们在用的 `doubao-seedance-2-0`）**原生为长视频设计**，有 4 个机制专门解决长度 + 一致性。下面 §3–§8 的「并行独立片段 + ffmpeg 拼接」按此修订：**视频连贯交给 SeedDance，ffmpeg 只做最后拼装层（配乐/字幕/片头尾/超分）。**

### SeedDance 2.0 硬限制
- 单次生成 **≤15s**，固定档 **4/5/6/8/10/12/15s**（中间值如 7/9/11 不接受）。
- 原生 **480p/720p**；**1080P/2K/4K = 超分后处理**（720p 生成 → 超分），非原生出。
- 成本随分辨率涨得比时长猛（~$0.07/s@480p、~$0.15/s@720p）→ **720p 出片、定稿再超分**。

### 4 个原生长视频机制
| 机制 | 作用 | 用于 |
|---|---|---|
| **Extend 续接** | 取上一段**末帧** → 再续 4–15s → 反复 → 无限长 | 连续长镜头 |
| **首尾帧 FLF2V** | 指定**首帧+末帧**，锁起止、减漂移/闪烁/跳变 | 段间**无缝拼接**（上段末帧=下段首帧）|
| **智能多帧 2.0** | video-to-video **拼接**连成长片；含「只给终点帧、AI 自己想怎么到」模式 | 长片自动衔接 |
| **多镜头叙事** | **一次生成 2–6 个关联镜头**，自动分镜+运镜，跨镜头保角色/场景/光影一致 | 短混剪/宣传片 |
- 参考输入：最多 **9 图 + 3 视频 + 3 音频**；**SeedDance 2.0 能原生出声音**（可省一层配乐）。

### 一致性（成败关键 —— 长视频最容易「产品越往后越不像」）
1. **每段重喂同一张产品参考图**（续接时尤其要再传一次，别让它飘）。
2. 产品/主体描述每段**一字不差**。
3. 续接时**创意强度调低 0.3–0.5**（优先连贯、别乱发挥）。
4. **首尾帧锁缝**：上段末帧当下段首帧 → 接口处零跳变。
5. 每 15s 当一个「镜头」规划；多镜头每镜头需 **≥8s 喘息**（<8s 多镜头易失败）。

### 两种长视频 → 两种技术
- **连续叙事 / 一镜到底感** → **首尾帧链 + Extend**（逐段续接，无缝长镜头）。
- **混剪 / 宣传片（故意切镜）** → **多镜头（一次 2–6 镜）+ 智能多帧拼接**；所有段共用同一产品参考图。

### 修订后的流水线（取代 §3 的「并行独立片段 + ffmpeg 拼」）
```
brief
 ▼ ① 分镜脚本(LLM)               → N 个镜头(每个 ≤15s) + 统一产品参考图
 ▼ ② 关键帧/首尾帧锚点(图片生成)  → 每镜头首帧(也作 FLF 锚点,共用参考图)
 ▼ ③ SeedDance 原生出片           → 连续:Extend/首尾帧链;混剪:多镜头+智能多帧
 │                                  (每段重喂参考图 + 同描述 + 低创意)
 ▼ ④ 拼装层 ffmpeg(只这一层)      → 配乐(或 SeedDance 原生音)/旁白(火山TTS)/字幕/片头尾
 ▼ ⑤ 超分                         → 720p → 1080P/2K/4K
```
**与原 §3 的核心区别：③ 不再是「并行独立片段」，而是 SeedDance 原生续接/多镜头串接（连贯由模型保证）；ffmpeg 从「拼视频主体」退到「只拼外层」。**

### 实操细节（API + 多镜头 prompt 格式 + 一致性技巧）—— 深挖

**模型 / API（火山 Ark）**
- 模型 ID：`doubao-seedance-2-0-260128`（标准，你们在用）/ `doubao-seedance-2-0-fast-260128`（更快更便宜，适合先出草样定分镜）。
- 调用：POST 提交任务 → 轮询 GET 到 `succeeded`（你们 `ark-video.ts` 已是这套）。`content[]` 数组按类型放 text/image/video；**首尾帧靠 image 的 role（首帧/末帧）区分**。
- ⚠️ SeedDance 2.0 的 Ark API 是 2026 年初才开放（早期一度只在体验中心免费额度），你们 6-16 已实测可用 —— 长视频要**批量调**时留意**配额 / 限流**。

**多镜头 prompt 格式（分镜 LLM 直接照这个输出）**
- 一次最多 **~5–6 个带编号镜头**，风格自动保持一致。
- 结构 `Shot 1: …  Shot 2: …  Shot 3: …`，每镜头写清**5 件事**（像给剧组发通告单）：①谁在画面 ②做什么（分 beat）③镜头怎么动 ④光怎么打 ⑤画面里**不要**什么。
- 配合 **@图序**：按上传顺序用 `@Image1…@ImageN` 当分镜参考帧，prompt 引用「continuous video transitioning through each frame」。

**一致性技巧（比"重喂参考图"更狠）**
- **@ 语法显式锚定**：每段写「maintain exact appearance from @Image X」（产品 = 「保持 @图X 的外观/材质/logo 完全一致」）。
- **多角度参考图**：单图只给模型 2D 信息 → 产品备**正面/侧面/3-4 角度**几张中性光参考，一致性显著更好。
- **负向锚点**：写「no 漂移项」（产品如「不改 logo、不变颜色、不多按钮」）—— SeedDance 对显式负向遵守得不错。
- **断点调试法**：某段崩了 → 先出一个更短的好片 → 从它最后稳定帧 Extend → 把"连贯问题"与"提示词问题"隔离。

**成本优化**：先用 `-fast` + 480p 出草样定分镜 → 标准模型 720p 出成片 → 超分到 1080P+。

### 落地复用 + 缺口（代码库核对）
- ✅ **旁白 TTS**：`/api/voice-clone` + spokesperson 管线（火山）现成可复用。
- ✅ **字幕 + CTA overlay**：`/api/add-overlay` 现成 —— 但**只处理单视频**，长视频的 **concat / 混音 / 转场** 要扩它。
- ⚠️→✅ **视频超分缺口 + 解法**：代码库只有**图片**超分（`aura-sr` / `clarity-upscaler`），**没有视频超分**。解法现成且贴合你们的 fal 基建：
  - **`fal-ai/seedvr/upscale/video`（SeedVR2）** —— 视频超分到 **4K**、**时序一致**（跨帧不闪/不鬼影），按 2x/4x 或目标分辨率，**~$0.001/百万像素（很便宜）**。同一个 `FAL_KEY` + 同 `fal.subscribe` 模式，接入成本极低。（备选 `fal-ai/bytedance-upscaler/upscale/video`。）
  - **SeedDance 原生分辨率厘清**：fal 官方 SeedDance 2.0 API = **480/720p**；字节原生最高 **2K**（高配档）；Ark 上你们接的 `resolution` 实测能到几要确认。**结论：SeedDance 出 720p（必要时 1080p）→ SeedVR2 超分到 2K/4K。**
  - → 加一条 `/api/ai-tool/video-upscale`（SeedVR2）即可，**V2.2.4 公告的「视频 2K/4K」就名副其实**了（图片端的 upscale/enhance 可类比迁移）。

> 调研来源：glbgpt（时长/Extend）、segmind（时长/成本/分辨率）、yiboot（多镜头/智能多帧/工作流）、seedance2-api GitHub & apidog（Ark API/模型 ID/FLF）、magichour/vmake/stensyl（一致性/@语法/多角度参考）、luma/higgsfield（多镜头 prompt 格式）、seedance-2ai（首尾帧指南）。

---

## 3. 架构总览（5 段流水线）

```
brief（产品+卖点+时长+风格+参考图）
  │
  ▼  ① 分镜脚本（1× LLM）          → storyboard JSON（N 个 scene，可被用户编辑）
  │
  ▼  ② 关键帧图（并行 图片生成）    → 每个 scene 一张 hero 关键帧（共用产品参考图，保一致性）
  │
  ▼  ③ 图生视频（并行 N clip）      → 每张关键帧动起来，得 N 段 5–8s clip
  │
  ▼  ④ 音轨（并行）                → 配乐 BGM + 配音 TTS（火山）+ 字幕时间轴
  │
  ▼  ⑤ ffmpeg 合成                 → 拼接 + 转场 + 混音 + 字幕 + 片头尾 → 成片 mp4
```

②③④ 都是 fan-out（并行），⑤ 是 barrier（等齐才合成）。

---

## 4. 宣传片的「片子语法」（分镜 LLM 必须懂）

宣传片 ≠ 随机片段拼接，是有**叙事弧**的。分镜 LLM 的 system prompt 注入这套结构：

| 段落 | 占比 | 作用 |
|---|---|---|
| 开场钩子 | 0–3s | 品牌露出 / 悬念 / 冲击画面，抓住人 |
| 场景铺垫 | ~15% | 情绪 / 使用场景 / 痛点 |
| 产品亮相 | ~15% | hero shot，产品 C 位 |
| 卖点分镜 | ~40% | 2–4 个核心卖点，每个一镜（特写/细节/演示） |
| 情感升华 | ~15% | 使用场景里的人/情绪 |
| 品牌片尾 | 末 3–5s | logo + slogan + CTA |

**分镜 LLM 输出结构化 JSON**（每个 scene）：
```json
{
  "index": 0,
  "duration": 5,                       // ≤ 模型单片上限（见 §5）
  "role": "hook|scene|hero|feature|emotion|outro",
  "keyframePrompt": "关键帧图的强提示词（产品+构图+光线+风格）",
  "motion": "推近 / 环绕 / 升降 / 静帧微动",   // 图生视频的运镜
  "subtitle": "屏幕字幕文案",
  "voiceover": "这一镜的旁白文案",
  "transition": "硬切 | 交叉淡化 | 滑动"
}
```
按总时长反推 scene 数：`N = ceil(总时长 / 平均单镜时长)`，单镜 ≤ 模型上限。

---

## 5. 一致性策略（成败关键，宣传片尤甚）

**核心原则：图生视频，不是逐镜文生视频。** 文生视频每镜产品长得都不一样 → 宣传片大忌。

1. **先出关键帧图**：用现有**图片生成**为每个 scene 做一张 hero 关键帧 —— 全部基于**同一张产品参考图** + **统一风格/色调/光线 prompt**（+ 尽量同 seed）。图片模型可控、好对齐。
2. **再图生视频**：把每张关键帧动起来（`generate-ark` / `veo3` 的图生视频路径），运镜按 scene.motion。
3. 产品在每镜里**一模一样**，因为都是同一产品图衍生。
4. 品牌统一：片头尾品牌卡 + （可选）统一调色 LUT + logo 水印。

> 单片上限：Veo3 ~8s、SeedDance ~5–10s（**上线前用真实 API 实测确认**，写进 config）。

---

## 6. 并行调度

- N 个 clip 互相独立 → **并行**生成；但受 provider 并发/配额限制，设**并发上限**（如 4–6，可配）。
- 墙钟 ≈ `ceil(N / 并发) × 单片时间`，而非 `N × 单片`（agent 串行那样）。
- 关键帧图同样并行。
- 复用 workflow 的 `parallel()` 思路或简单的 Promise 池。

---

## 7. 音轨

- **配乐 BGM**：内置曲库（按风格/情绪选）起步；ffmpeg 混音，旁白处自动 duck（压低 BGM）。
- **配音（TTS）**：**复用火山引擎 TTS / spokesperson 基础设施**，把每 scene 的 `voiceover` 转语音，按时间轴排布。
- **字幕**：`subtitle` 按 scene 时间轴生成 SRT/ASS，ffmpeg 烧入（硬字幕，电商常用）或软字幕。

---

## 8. ffmpeg 合成（⑤）

- `concat` N 段 clip。
- **转场**：`xfade`（交叉淡化/滑动）—— 宣传片常用；混剪走硬切 + 踩节拍。
- **音轨**：`BGM + 配音` 混音，旁白段 duck，对齐总时长。
- **片头/片尾**：品牌卡（logo + slogan + CTA），静帧或短动画。
- **输出**：平台比例（16:9 / 9:16 / 1:1）+ 目标码率。
- 跑在 **ECS**（`/api/add-overlay` 已有 ffmpeg 视频处理，扩展即可；**无 60s 上限**）。

---

## 9. API 设计

| 路由 | 作用 |
|---|---|
| `POST /api/montage/plan` | brief → 分镜 JSON（返回给前端**预览/编辑**） |
| `POST /api/montage/run` | （用户可能改过的）分镜 → 启动流水线，**SSE 流式进度**（每关键帧/每 clip/合成阶段） |
| `GET /api/montage/status?jobId=` | 断线重连 / 轮询（仿 video-status） |

全部注册进 `src/proxy.ts` 的 `PROTECTED_PREFIXES`。SSE 事件复用 agent 的 StepEvent 风格。

---

## 10. 数据模型

新表 `montage_jobs`（仿 `agent_runs` / `spokesperson_jobs` 的 jsonb 思路，**纯增量幂等迁移**）：
```sql
CREATE TABLE IF NOT EXISTS montage_jobs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     TEXT NOT NULL,
  brief       JSONB NOT NULL,         -- 输入参数
  storyboard  JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 分镜（可编辑后的）
  clips       JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 每 scene: {keyframeUrl, clipUrl, status}
  audio       JSONB NOT NULL DEFAULT '{}'::jsonb,  -- {bgm, voiceUrl, srt}
  status      TEXT NOT NULL DEFAULT 'planning',    -- planning|rendering|stitching|done|failed
  final_url   TEXT,
  cost        INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```
- **提交后即落库**（仿 `generated_assets` 的 persist 思路）—— 长任务跨重连不丢。
- 每段 clip 完成即写回 `clips[i]`，支持断线恢复 + 单镜重生成。

---

## 11. UI / UX

**入口**：「视频生成」下的子模式「宣传片 / 长视频」，或独立入口。

**流程**：
1. 填 brief（产品+卖点）+ 时长 + 平台 + 风格 + （可选）产品图
2. **预览 / 编辑分镜**（关键！宣传片用户要能调脚本、改某镜画面、改旁白、删/加镜）
3. 确认成本（复用 agent 的「预计 N 算力 / 继续·取消」门）
4. **流式进度**（关键帧 → clip → 合成，timeline UI 复用 agent 的）
5. 成片预览 + **导出**（复用刚加的视频导出）+ **单镜头重生成**

> **可编辑分镜 + 单镜头重生成 = 宣传片质量的命门。** 不满意某一镜，只重做那一个，不重跑全片（省钱省时）。

---

## 12. 成本 & 时长

- 成本 ≈ `N ×（关键帧图 + 图生视频）+ TTS + 合成`。**提交前展示预估 + 继续/取消门**。
- 时长：并行下约几分钟（取决于并发上限 + 单片时长）。ECS 无 60s 限制。

---

## 13. 复用清单（别重造）

| 要做的 | 复用现有 |
|---|---|
| ffmpeg 合成 | `/api/add-overlay`（已有视频处理）→ 扩展 |
| 分镜脚本 LLM | `src/lib/video-script-pipeline.ts` → 升级成多分镜 |
| 持久化/进度/恢复/成本门/timeline | agent 模式（`run-state` / loop 的 SSE / `credit-guard`）|
| 配音 | 火山 TTS / spokesperson 基础设施 |
| 关键帧 + 出片 | 图片生成 + `generate-ark` / `generate-veo3` 图生视频 |
| 长任务不丢 | `generated_assets` 的 persist + instrumentation sweeper 思路 |
| 视频导出 | 刚加的放大视图「导出」 |

---

## 14. 分期

- **MVP (P0)** —— 先端到端跑通：固定模板（开场 → 3 卖点 → CTA）、文生关键帧 → 图生视频、硬切拼接、内置 BGM（无配音）、分镜不可编辑。证明链路通。
- **V1** —— 可编辑分镜 + 单镜头重生成 + xfade 转场 + 字幕。
- **V2** —— 配音（火山 TTS）+ 踩节拍卡点 + 调色 LUT + 片头尾品牌动画 + 多比例 + 曲库扩充。

---

## 15. 风险 / 待实测

- 各视频模型**单片真实上限**（5/8/10s？）—— 上线前实测写进 config。
- **跨镜一致性**实际效果（同参考图 + 同 seed 能压到多稳）—— 出几支样片验证。
- ffmpeg 在 ECS 的资源占用（并发合成）+ TOS/CDN 出口带宽。
- provider 并发/配额上限 → 决定并行度。
