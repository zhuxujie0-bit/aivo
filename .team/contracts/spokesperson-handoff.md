# 口播数字人 (spokesperson) — 交接文档

**分支**: `feat/spokesperson` · **最后更新**: 2026-06-17 · 交接给后续负责人继续(火山迁移 + 补全链路)。

---

## 1. 这是什么
「一键复刻」口播数字人:**抖音链接 → 提取口播文案 → 改写 → 配音(克隆音色)→ 数字人对口型 → 成片**。
对标竞品 **中神通爆款口播智能体 / @神通直播号**(见 `.team/research/`,竞品截图流程)。

## 2. 已完成(本分支 5 个提交)
- `a4f9890` pipeline backbone(整条流水线骨架 + 向导前端)
- `fa7a1a6` 抖音提取接入 `/api/extract-video`(短链→`_ROUTER_DATA`→`play_addr`,`playwm→play` 去水印,re-host 到 fal.storage)
- `7b8327e` 修:从粘贴的整段分享文案里抽 URL(不只是裸链接)
- `a995073` 修:ASR 语言**强制 zh**(Whisper 自动检测把中文误判成英文 → 转写出英文。已 default `zh`)
- `d965095` 提速:re-host 改用**最小码率**变体(只为 ASR,音频一样;HD ~28MB → 常 1/5–1/8,跨境上传快很多)

**关键文件**:`src/app/api/extract-video/route.ts`(抖音解析+转存)、`src/app/api/extract-script/route.ts`(ASR)、`src/lib/spokesperson.ts`(transcribe / voice-clone / TTS 的 fal 调用)、口播向导前端(`src/app/agent/**` 内的数字人板块)。

## 3. ⚠️ 分支状态(接手必读)
- **领先 main 5、落后 main 14** —— 基于**旧 main**,不含 PG 迁移 / 官网 / 玻璃登录 / 火山 Ark。
- 接手第一步:**把 main 同步进来**(`git merge origin/main`),解冲突。大概率冲突点:注册新路由的 `src/proxy.ts`、主应用页面/导航。
- **和 `feat/postgres-migration` 的关系**:那条分支把数据层从 Supabase 换成了自建 PG(`src/lib/pg.ts` / `getPool()`),并已**手动部署到生产**(engintel.szyqai.com 现在跑 PG)。本分支用的是**共享的** `@/lib/credit-guard`(扣费),所以 postgres-migration 合并后、credit-guard 变 PG,本分支扣费会**自动走 PG**,无需改。**建议合并顺序:postgres-migration 先进 main,再合本分支**(或接手时一起理顺)。

## 4. 🔴 下一步重点:迁移到火山引擎(字节自家,国内)
**为什么**:现在慢的根因是**跨境传 fal**;火山 API 在国内 = CN→CN 无跨境,**根治慢** + 中文质量最佳 + 对齐竞品栈。同事已接 **火山方舟 Ark**(`src/app/api/generate-ark/route.ts`,在 main 上),鉴权有底子。

| 环节 | 现在(fal) | 迁到火山 | 备注 |
|---|---|---|---|
| 视频转存 | fal.storage | **火山 TOS(对象存储)** | 国内托管,杀跨境(最大提速) |
| 文案提取 ASR | wizper | **火山 ASR(录音文件识别)** | 中文最强、国内快、顺带根治英文 bug |
| 文案改写 | GPT | 留 GPT 或 豆包 | 非延迟敏感 |
| 配音(克隆+TTS) | minimax | **火山 声音复刻 + 大模型 TTS** | 声音复刻 5s 即可,卡「用户录 5–15s」 |
| 对口型/数字人 | sync-lipsync | **火山 即梦 / OmniHuman-1.5 或 数字分身** | 唇形 98.5%;两种模式见下 |
| 视频生成 | — | **火山 Ark/即梦 Seedance** | 已接 |

**资质/合规**:火山声音复刻 + 数字人通常要**企业实名 + 申请开通 + 被克隆人/肖像授权**。公司有营业执照,认证可办;语音/数字人这两块有合规闸。**语音 / 即梦 / 方舟是三套不同鉴权,不是一个 key 通用。**

**数字人两种模式(影响「选形象」素材规格)**:
- **即梦 / OmniHuman**:`图/短片 + 音频 → 出片`,每次现生成,简单;音频上限约 35s。→ 短片(10–30s)够用。
- **数字分身(模板)**:`上传 ~5 分钟源片 → 训练可复用高质量分身`(= 中神通 IMG_0174 那种模板)。质量最高可复用,但**每个形象要 ~5 分钟素材** + 可能申请。

## 5. 完整链路 roadmap(对标竞品 6 段)
| 段 | 我们 | 怎么做 | 难度 |
|---|---|---|---|
| ① 文案仿写 | ✅ | ASR 换火山 | 🟢 |
| ② 标题话题 | ❌ | 纯 LLM,复用改写 | 🟢 |
| ③ 音频视频 | ✅(fal) | 全换火山(③核心) | 🟡 迁移 |
| ④ 视频剪辑 | ❌ | 字幕:ASR 时间轴→SRT;烧录/画中画/成片=**视频合成** | 🔴 |
| ⑤ 封面 | ❌ | 取视频帧+标题 overlay(有 `add-overlay`)或图像生成 | 🟡 |
| ⑥ 发布 | ❌ | 竞品是**浏览器自动化驱动登录态**(非官方 API),需无头浏览器/本地 agent + 有 ToS/封号风险;v1 可先「下载+手动发」 | 🔴 |

**视频合成是最大工程坎**:生产按约束**未装 ffmpeg** → 选 (a) 火山/fal 视频工具,(b) 独立渲染 worker(容器跑 ffmpeg,和主站隔离),(c) 即梦原生字幕。

## 6. 待决策(交给接手人 + Winston 拍)
1. **数字人模式**:即梦/OmniHuman(短片,简单)vs 数字分身(5 分钟源片,高质量可复用)。
2. **预置形象(选形象)素材**:Winston 出真人口播片;按模式定时长(短片 10–30s / 分身 ~5min)。放 `public/avatars/`。
3. **视频合成方案**:火山/fal vs 独立 ffmpeg worker。
4. **发布**:自动化(快,有风险)vs v1「下载+手动发」(稳)。

## 7. 参考
- 竞品研究:`.team/research/`(中神通流程截图)
- 设计稿:`.team/design-specs/spokesperson-digital-human.md`
- 火山:声音复刻 / 大模型 TTS、录音文件识别 ASR、即梦数字人(volcengine.com/docs/85621/1810471)、OmniHuman-1.5(BytePlus)
