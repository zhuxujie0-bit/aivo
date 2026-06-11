# Flyelep 灵感页(创意) + 发起沟通跳转 — 深度调研报告

调研时间：2026-06-11 · 工具：Kimi WebBridge（实时操控用户浏览器，已登录态）+ 前端 bundle 静态分析
目标：复刻 `https://www.flyelep.cn/agent/inspiration` 的 UI、按钮、展示作品、以及"发起沟通跳转"逻辑。

---

## 0. 最关键结论 — 架构与跳转逻辑

Flyelep 是 **Vue3 + Vite SPA**（单 bundle `assets/js/index.a0373d19.js` ≈1.9MB，Vue Router）。它把**落地页和工作区拆成两个路由**，这正是我们的应用和它最大的结构差异：

| 角色 | 路由 | 可见性 | 组件 | 说明 |
|------|------|--------|------|------|
| **落地/创意页** | `/agent/inspiration` | 侧栏可见 | `inspiration/index.vue`（单文件） | Hero + 图片/视频创作切换 + **多素材合成器** + AI工具画廊。**没有画布、没有对话。** |
| **生成工作区** | `/agent/posterGeneration` | **隐藏(hidden:!0)** | `posterGeneration/index.vue` + 17 个子组件 | **这就是"发起沟通跳转"的目的地** —— 对话 + 无限画布 + 全部 AI 工具。 |

**"发起沟通跳转" = 在 `/agent/inspiration` 落地页填写合成器并点【生成】 → 路由跳转到隐藏路由 `/agent/posterGeneration`（携带 prompt/参数）→ 在工作区发起对话、流式出图、落到画布。**

> 对照：**我们的 `/agent/inspiration` 已经把"落地 + 工作区"合并在一个路由里**（聊天面板 + 无限画布同屏）。Flyelep 是"落地页 → 跳转 → 工作区"两段式。复刻时需要决定：是做成两段式（更贴近竞品），还是保留我们的一体式但补齐落地页的合成器/画廊体验。

完整路由表（从 bundle 的 Vue Router 配置解出）：
`/agent/inspiration`(创意,可见) · `/agent/aiTool`(可见) · `/agent/brand`+`/brandModel`+`/brandTemplate` · `/agent/asset`(我的资产,可见) · `/agent/posterGeneration`(隐藏·工作区) · `/agent/userCenter` · `/agent/invite`+`/distribution` · `/agent/team` · `/agent/subscription`+`orderPanel`+`orderHistory`+`orderPayPanel` · `/agent/aiRecognition`。
顶层：`/home` `/landing` `/login` `/agreement` `/controlboard` `/openPlatform`。
注意：**`/agent/detailPage` 实测 404**（页脚那个链接是失效的），真正的详情页能力在工作区内的工具里。

---

## 1. 创意页 `/agent/inspiration` — 完整 UI 拆解

截图：`.team/research/flyelep2/inspiration-full.jpeg`（视频创作态）

### 顶栏（全局，所有 /agent/* 共用）
- 左：Logo（Flyelep飞象Agent）
- 右：**队列任务**、**邀请好友**（带"领算力"小红标）
- 顶部促销条：`重磅上新 Flyelep AI 视频公测 · 主图 ✦ 种草视频零门槛一键生成`（可关闭 ×）

### 左侧竖向导航栏（≈85px 竖条）
图标+文字：**创意**(当前) · **AI工具** · **品牌** · **我的资产** → 中部：`35 / 开会员`（算力余额+会员）→ 用户头像 → `领100算力` → **反馈** → 消息铃铛（红点 6）→ **API** → 底部汉堡菜单（更多）。
（我们的 Sidebar.tsx 已高度一致：创意/AI工具/品牌/我的资产 + 开会员 + 领算力 + 反馈 + API。）

### 中部主区
1. **Hero 标题**：`flyelep 超级卖家首选AI设计师`（大字，带顶部光线/特效装饰）
2. **创作模式切换 Tab**：`图片创作` / `视频创作`（视频态带彩色吉祥物图标 + 光效）
3. **多素材合成器（核心）**：一个大卡片
   - 左侧 `文件` 上传块（+ 图标）
   - 占位文案：`上传1-6个参数素材、输入文字，自由组合图、文、音，视频多元素，定义精彩互动。`（contenteditable DIV，不是 textarea）
   - 右上 `查看示例 ›`
4. **合成器下方的控制 pills**（视频态）：`电商内容`(下拉) · `主图视频`(带"视频上新"标) · `国际电商` · `视频参数` · `人脸素材` · 右侧 **【生成 255算力】** 主按钮
   - 图片态 pills（既往快照）：`电商内容 · Image 2 · 详情图 · 跨境设计 · 图片参数 · 参考风格 · 上传文件` + 【生成 150算力】
5. **AI工具画廊**（标题"AI工具"，横向卡片，每张是产品实拍 demo 图 + 工具名 + 角标）：
   `爆款图片复刻`(New) · `爆款视频复刻`(New) · `场景替换`(批量操作) · `局部重绘` · `商品替换` · `AI抠图`(批量操作) …
   - 这些卡片点击 → 跳转到 `posterGeneration` 工作区并激活对应工具（对应工作区里的 `cutoutTool/replaceTool/extensionTool/partialRepaintTool/...`）
6. 右下角浮动 **客服** 二维码挂件

---

## 2. 发起沟通跳转的目的地 — `/agent/posterGeneration` 工作区

隐藏路由，是真正的"对话+生成+画布"工作台。从 bundle 解出的 **17 个子组件**（即工作区的完整能力地图）：

| 组件 | 作用（推断/对照我们） |
|------|------|
| `agentGenerator.vue` | 生成器/对话输入面板（左侧 composer，≈我们的 Console 卡片） |
| `agentResult.vue` | 生成结果展示（聊天气泡/结果流） |
| `canvasContent.vue` | **无限画布**（≈我们刚做的 canvas redesign） |
| `generateCard.vue` | 单条生成任务卡片（进度/结果） |
| `designSchemePopup.vue` | **设计方案/风格选择弹窗**（≈我们的 风格一/二/自定义 prompt-select） |
| `brandModePop.vue` | 品牌模型选择弹窗 |
| `hitReissue.vue` | 爆款复刻（hit reissue） |
| `shareCase.vue` | 分享案例 |
| `cutoutTool.vue` | AI抠图 |
| `aiUpScaleTool.vue` | 无损放大 |
| `aiUltraClearTool.vue` | AI超清 |
| `translationTool.vue` | 图片翻译 |
| `extensionTool.vue` | 智能延展（outpaint） |
| `partialRepaintTool.vue` | 局部重绘（inpaint） |
| `replaceTool.vue` | 商品替换 |
| `aiTool.vue` / `aiToolResult.vue` | 工具入口 / 工具结果 |

> 即：Flyelep 的工作区 = 我们 `/agent/inspiration` 现状（对话 + 画布 + 侧边工具菜单）的能力集。我们已经有了抠图/放大/换背景/换色/重新生成；缺：局部重绘、智能延展、商品替换、图片翻译、AI超清、爆款复刻、设计方案弹窗、品牌模型弹窗、分享案例。

**跳转载荷（handoff）**：bundle 高度混淆，未能直接 grep 出 `router.push` 的精确 query；机制推断为 **Pinia store 暂存 prompt/mode/素材 + `router.push({name:'PosterGeneration'})`**（落地页 `setItem("_routerNavigated"...)` 有出现）。需在放行一次真实提交时实测确认（见 §4）。

---

## 3. 我的资产 `/agent/asset`（展示作品）

截图：`.team/research/flyelep2/page-asset.jpeg`
- Tab：**我的项目** / 人脸资产 / 我的收藏
- 过滤：搜索框`请输入名称` · `全部`下拉 · `时间筛选` · 右侧`5 条`计数
- 项目卡片网格：左上角 **图片/视频 类型角标** + 缩略图 + 标题 + `上次修订日期: YYYY-MM-DD HH:mm:ss`，外加一张 `新建项目(+)` 卡。
  实测作品：`水杯`(图片) · `米白大容量保温杯15秒电商广告`(视频,带播放键) · `通勤稳连真无线耳机`(图片) · `闪迪2TB移动固态详情页方案`(视频) · `中文问候`(图片)。
- 点击项目卡 → 打开该项目对应的工作区（即 posterGeneration 工作区的"恢复会话"形态）。

> 对照：**我们上一步刚做的 `/agent/asset` 我的项目网格几乎是同一形态**（类型角标/缩略图/标题/时间/新建项目卡），方向已对齐。

---

## 2.1 工作区活态实测（已补 — 用户协助加载后抓取）

截图：`.team/research/flyelep2/workspace-live.jpeg`（`/agent/posterGeneration` 活态空状态）

**实测布局 = 左对话面板 + 右无限画布，几乎就是我们现在的 `/agent/inspiration`：**
- 左面板顶部：`新对话` + 三个图标按钮 = **新建对话(+)** · **历史记录(时钟)** · **收起(折叠)**
- 问候语：`Hi, oLZbboVX~` / `我能帮助你什么呢?`（紫色渐变）
- 底部合成器：`文件`上传(+) · 占位"上传1-6个参数素材…" · `查看示例 ›` · **【生成 255算力】**
- pills（两行）：`视频生成`▾ · `电商内容`▾ · `主图视频`(视频上新标) · `国际电商` ‖ `视频参数` · `人脸素材`
- 右侧：**整片无限画布**（点阵网格，空）；右上角 `队列任务` `邀请好友`(领算力)；右边缘浮动客服/表情挂件
- `hasCanvas:true, 新对话:true` 已通过 evaluate 确认。

> **结论收敛**：Flyelep 的 `posterGeneration` 工作区 ≈ **我们已经做好的 `/agent/inspiration`**（对话面板 新对话/历史/收起 + 合成器 pills + 右侧无限画布 + 右上 队列任务/邀请好友）。也就是说**"发起沟通跳转"的目的地我们已经复刻了**。
> **真正缺的是它前面那张独立的「创意」落地页**（Hero + 图片/视频创作 Tab + 多素材合成器 + AI工具画廊），以及落地页合成器→工作区的跳转。

## 2.2 真实提交实测（已授权·消耗30算力，余额 35→5）

图片创作模式真实跑通了"发起沟通跳转"全链路，已确证：

**跳转链路**：`/agent/inspiration` 填合成器 → 点【生成 30算力】 → **`router.push` 到 `/agent/posterGeneration`** → 后端依次调用：
- `POST /prod-api/poster-design/agent/poster/createConversation`（**发起沟通**：建会话）
- `POST /prod-api/poster-design/agent/poster/generateV3`（发起生成）
- `POST /prod-api/poster-design/agent/poster/getSseConnectStatus`（SSE 流式状态）
- `POST /prod-api/poster-design/agentMessage/list`（消息列表）
- API base：`https://www.flyelep.cn/prod-api/poster-design/agent/`，以 `customerId` 鉴权。

**工作区生成态 → 结果态**（截图 `gen-inprogress.jpeg` / `gen-result2.jpeg`）：
1. 左面板出现**用户气泡**（紫色渐变，上方 meta 行：`产品主图 ｜ 英文 ｜ Flyelep Image 2 ｜ 智能比例`）
2. **思考状态卡**：`深度思考中` + 旋转图标 + "感谢您的需求，正在努力获取结果..." + **实时秒表**（24秒→1分53秒…）
3. 生成完成 → **结果卡**：标题 `产品主图宣传图 ｜ 1:1`，卡内中部一个 **【设计方案】** 白色按钮（= designSchemePopup 入口，152×36 r10 白底）
4. 结果卡下方 **【重新生成（30算力）】** 按钮
5. 右上角出现 **【导出图片】**（紫色渐变按钮）
6. 右侧画布渲染结果图（落到 `canvasContent` 画布；同时进 我的资产）

> 画布底部工具栏（select/抓手/图片/T/撤销/重做）+ 右下 `图层`/`全选` = **与我们已做的画布完全一致**，无需改。

## 3.5 一比一复刻 · 像素级规格表（创意页，实测 computed style）

视口 1470 宽（缩放比按需换算）。颜色/圆角/字号均为实测值。

| 元素 | 尺寸(px) | 圆角 | 内边距 | 背景 | 边框 | 字号/字重 | 字色 |
|------|---------|------|--------|------|------|----------|------|
| 合成器大卡片 | 1108×159 | 20 | — | `rgba(72,72,80,.3)` | `1px rgba(255,255,255,.1)` | — | — |
| 创作模式 Tab(图片/视频创作) | 146×44 | 999(全圆) | 0/15 | 透明(选中态有紫蓝光晕渐变) | 无 | 16/300 | #fff |
| 合成器 pills(电商内容/产品主图/跨境设计/图片参数/参考风格/上传文件) | h34, 宽86–101 | 10 | 0/11 | `rgba(255,255,255,.1)` | 无 | 11/300 | #fff |
| 【生成 30算力】 | 119×34 | 全圆 | — | 紫色渐变 | 无 | 13/400 + 算力小字 | #fff |
| 查看示例 › | 88×36 | 8 | 6/6 | 透明 | 无 | 11/400 | rgba(255,255,255,.8) |
| 队列任务(顶栏) | 104×34 | 17 | 0/14 | `rgb(47,47,51)` | 无 | 13/500 | #fff |
| 邀请好友(顶栏,含领算力标) | ~161×34 | 17 | — | 透明/渐变 | 无 | 13/500 | #fff |
| AI工具卡片 | 203×125 | 16 | 29/19 | `rgb(24,24,27)` | `1px rgba(255,255,255,.1)` | 标题14/500 | #fff |
| 设计方案(工作区) | 152×36 | 10 | — | `#fff`(白底) | — | — | 深色 |
| 侧栏导航(创意/AI工具/品牌/我的资产) | 图标+文字竖排 | — | — | 透明(选中=创意高亮) | — | 12 | 选中亮/未选灰 |

**合成器占位文案（图片态）**：`请输入产品名、卖点和场景；如：无线耳机，主动降噪，地铁上使用`
**图片态 pills 顺序**：`电商内容▾ · 产品主图(Image 2红标) · 跨境设计 · 图片参数 · 参考风格 · 上传文件 · 【生成 30算力】`
**视频态 pills**：`电商内容▾ · 主图视频(视频上新红标) · 国际电商 · 视频参数 · 人脸素材 · 【生成 255算力】`

## 3.6 AI工具画廊（创意页底部"展示的作品/工具"）

6 张横向卡片（可横滑），每张 = 产品实拍 demo 图(满铺) + 左下角图标+工具名 + 角标：
| 工具 | 角标 | demo 图 CDN |
|------|------|------|
| 爆款图片复刻 | New | `agent-1404002717.cos.ap-guangzhou.myqcloud.com` |
| 爆款视频复刻 | New | 同上 |
| 场景替换 | 批量操作 | `dy-yuan-gu.obs.cn-south-1.myhuaweicloud.com` |
| 局部重绘 | — | 华为 OBS |
| 商品替换 | — | 华为 OBS |
| AI抠图 | 批量操作 | 腾讯 COS |

> 角标样式：`New` 红底白字小标在卡片右上；`批量操作` 深色半透明标在图上右侧。

## 4. 仍需实测确认的点（本轮被限制/未覆盖）

1. **跳转精确载荷**：点【生成】后 `router.push` 到 posterGeneration 携带了什么 query/store 字段。
   —— 触发真实【生成】会消耗算力（255，且余额≈35 会触发付费墙），已被安全策略拦截，**未擅自消费你的算力**。需你授权放行一次，或你亲自点一次我在旁观测。
2. **工作区实时 UI**：posterGeneration 直接访问会因缺会话上下文而白屏；需要从"创意页提交"或"打开我的项目"进入才会渲染，故未截到活态工作区图。
3. **designSchemePopup（设计方案弹窗）**的具体交互（几种方案、字段）。
4. **AI工具画廊卡片**点击后的具体跳转参数（带 toolType?）。

---

## 5. 复刻策略（映射到我们的代码，待你确认后再落地）

我们当前 `/agent/inspiration` = 一体式（对话+画布同屏）。Flyelep = 落地页 → 工作区两段式。两条路线：

- **方案 A（贴近竞品·两段式）**：新建落地页（Hero + 图片/视频 Tab + 多素材合成器 + AI工具画廊），点生成跳转到现有的画布工作区。改动大、最像竞品。
- **方案 B（增强·一体式，推荐先做）**：保留我们一体式工作区，把竞品落地页的**合成器体验 + AI工具画廊 + Hero**作为空状态/入口层叠加进来；补齐缺失工具（局部重绘/智能延展/商品替换/图片翻译/AI超清/爆款复刻）和 designSchemePopup。改动可控、复用现有画布与项目体系。

**团队并行分工（待批准后启动）**：
- `flyelep-scraper`：放行后实测跳转载荷 + 工作区活态 + designSchemePopup（补 §4）。
- `graphic-designer`：依据截图产出落地页/合成器/画廊的设计规范（锁定品牌色）。
- `frontend-dev`：落地页 + 合成器 + 画廊 UI（读设计规范）。
- `api-dev`：缺失工具的后端路由（局部重绘/智能延展/商品替换/图片翻译/AI超清）。
- `code-reviewer` → `qa-tester`：闸门 + 验收。

> 浏览器单实例 = 共享状态，**浏览器实测不可并行**（由 scraper 串行做）；UI/后端/设计可并行。

---

## 附：本轮已落盘的素材
- `inspiration-full.jpeg` — 创意页整页截图
- `inspiration-snapshot.txt` — 创意页 a11y 树（JSON）
- `page-asset.jpeg` — 我的资产（项目网格）
- `page-detailPage.jpeg` — 证明 detailPage 为 404
- `page-posterGeneration.jpeg` — 直访工作区白屏（需会话上下文）
- 路由表 / 组件清单 — 见本文 §0、§2
