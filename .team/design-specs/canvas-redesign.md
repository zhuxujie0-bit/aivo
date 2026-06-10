# 无限画布重构 — Canvas Redesign Spec

> Owner: frontend-dev territory (`src/app/agent/inspiration/page.tsx`, canvas block only)
> Brand: LOCKED — dark cards `#1a1a2e` / panel `rgba(16,16,26,.94)` / primary `#6B4EFF` / Noto Sans SC. Additive only.
> Date: 2026-06-10

## Context / 为什么

当前无限画布([page.tsx](../../src/app/agent/inspiration/page.tsx) 第 2991–3337 行)是一套临时实现:工具栏固定在画布顶部居中、没有右键菜单、没有"图片旁工具菜单"、底部只有缩放/清空/重置、而且**画布平移根本没接通**(`canvasDragRef` 定义了 `"pan"` 类型但从未触发)。目标是改成一套 Canva/Figma 式的设计器交互,对齐用户提供的 4 张截图。

## 锁定的决策

1. **范围 = 全部对齐截图**:侧边工具菜单 + 右键菜单 + 底部工具栏(选择/抓手/添加图片/文字/撤销/重做)+ 右下角图层/全选 + 右上角导出/队列/邀请。
2. **未上线工具置灰**:有后端的接通,没后端的按截图显示但点不动(标"即将上线")。**算力数字纯展示,暂不真实扣减。**
3. **布局已定**:保留左侧生成控制台,**可折叠**(复用现有 `leftPanelCollapsed`,状态机无需新建)。折叠/展开按钮按用户参考图重做(详见实现项 6)。控制台默认展开,折叠是用户主动操作。

## 当前结构(复用清单)

| 现有资产 | 行 | 复用于 |
|---|---|---|
| `CanvasImage` 类型 | 39 | 升级为 `CanvasItem` 联合(图片 \| 文字) |
| `canvasImages` / `canvasSelectedIds` / `canvasOffset` / `canvasZoom` | 350–353 | 保留;`canvasImages`→`canvasItems` |
| `canvasDragRef`(含未用的 `"pan"`) | 360 | 抓手模式接通 pan |
| 键盘 Delete/Ctrl+A/Esc | 423–444 | 扩展 Ctrl+Z/Y、Ctrl+C/V |
| `addImageToCanvas()` | 457 | 添加图片 / 复制 / AI 结果落画布 |
| `applyAITool()` | 473 | 侧边菜单工具调用 |
| `uploadFile` + `/api/upload` | ~518 | 添加图片(传图进画布) |
| `handleExport()` | ~511 | 右上角"导出图片" |
| onMouseDown/Move/Up | 3018–3093 | 加工具模式分支 |
| 顶部居中 AI 工具栏 | 3229–3289 | **替换**为图片侧边菜单 |
| 底部浮动工具栏 | 3321–3336 | **扩展**为设计器底栏 |

## 工具 → 后端映射(侧边菜单 8 项)

| 菜单项 | 算力(展示) | 后端 | 状态 |
|---|---|---|---|
| AI抠图 | 5 | `/api/ai-tool/cutout` | ✅ 接通 |
| 裁剪 | — | 客户端裁剪 | 🔒 即将上线(置灰) |
| 局部重绘 | 10 | inpaint(无) | 🔒 即将上线 |
| 智能延展 | 10 | outpaint(无) | 🔒 即将上线 |
| 无损放大 | 10 | `/api/ai-tool/upscale` | ✅ 接通 |
| 图片翻译 | 5 | translate(无) | 🔒 即将上线 |
| AI超清 | 5 | `/api/ai-tool/upscale`(mode=enhance) | ✅ 接通 |
| 图文分离 | 10 | (无) | 🔒 即将上线 |
| 重新生成 | 30 | `/api/generate-stream`(需存原始 prompt) | ⚠️ 后端有,需把生成 prompt 存到 CanvasItem 上 |
| (保留)换色/换背景 | — | recolor / scene | ✅ 已有后端,保留可用 |

## 实现项

### 1. 图片侧边工具菜单(替换 3229–3289 顶部栏)
- 选中单图时,把图片右缘换算到屏幕坐标:`x = canvasOffset.x + (img.x+img.width)*canvasZoom + 12`,`y = canvasOffset.y + img.y*canvasZoom`;贴右渲染,近右缘则翻左。
- 竖排 9 项:图标 + 名称 + 算力角标(末项 `重新生成 30算力`)。置灰项 `disabled` + hover 提示"即将上线"。
- 已接通项调 `applyAITool(endpoint, body, img)`;结果作为新图入画布(现有行为)。
- **运行中=源图原地遮罩**(关键交互):点击工具后,在源图上盖半透明遮罩 + 居中彩色动画点 + "「工具名」中..." 文案(例:"AI抠图中...")。增强现有 `aiToolLoading` 遮罩([3204–3208](../../src/app/agent/inspiration/page.tsx#L3204))——把单一 spinner 换成 点动画 + 工具名文案,且要能区分是哪个工具在跑(state 从 `string|null` 改成 `{id, label}|null`)。
- **重新生成**:重跑产出此图的生成(`/api/generate-stream`),需在图片入画布时把其来源 prompt 存进 `CanvasItem`(新增 `sourcePrompt?`)。
- 拖动/平移时隐藏;多选时改为简化批量栏(抠图/放大,沿用现逻辑)。

### 2. 右键上下文菜单(复制/置顶/置底/删除)
- 画布加 `onContextMenu`(`preventDefault`),新状态 `contextMenu:{x,y,id}|null`。
- 复制=克隆 + 偏移 24px;置顶/置底=数组移末/首(渲染按数组序,z 序天然);删除=复用现删除。
- 点空白 / Esc / 选中其它 关闭。

### 3. 底部工具栏(扩展 3321–3336)
- 新状态 `canvasTool:"select"|"hand"`。
  - **选择**:空白拖拽=框选(现状)。
  - **抓手**:onMouseDown 空白处设 `canvasDragRef.type="pan"`(move 处理 3063 已就绪)→ **修好平移**。空格键临时抓手。
- **添加图片**:文件选择 → `/api/upload` → `addImageToCanvas(url)`。
- **文字 (T)**:见架构;点画布落一个文字元素。
- **撤销/重做**:见架构。
- 视觉:左中浮动 pill = [选择][抓手][加图][T] | [撤销][重做];缩放 ±/% 并入或保留右侧。

### 4. 右下角:图层 + 全选
- **全选/取消全选**:复用 Ctrl+A 逻辑加按钮。
- **图层面板**:点"图层"滑出面板,倒序列 `canvasItems`(顶层在上),行=缩略图/文字标签,点选、拖拽重排(改数组序)、显隐(给 item 加 `hidden?`)。

### 5. 右上角浮条(对齐截图)
- 画布上方浮 [队列任务][邀请好友领算力][导出图片],触发现有动作(`setShowQueuePanel` / 邀请链接 / `handleExport`)。左面板头部的同款先保留,后续可去重。

### 6. 控制台折叠/展开按钮(按参考图重做,复用现有状态机)
- 状态机已存在:`leftPanelCollapsed`(339)、面板宽 `0↔420`(1393)。**不重建,只换皮。**
- **折叠按钮**:把头部 1428 的 ▼ chevron「收起」换成侧栏折叠图标(矩形+左向箭头),放头部右上,hover tooltip「收起创作栏」。
- **展开按钮**:把左缘 1362–1388 的细窄「›」竖条,换成画布左上的圆角方块浮动按钮(深色卡片 + 侧栏展开图标),hover tooltip「展开对话栏」。
- 加一个轻量 tooltip(`title` 或自绘 hover 气泡,匹配截图的深色圆角气泡)。
- (可选,对齐截图头部)项目名 + `ID: …` 头部:当前只有「新对话」;可显示 `detailProductName`/会话名 + 短 ID。非核心,留作收尾微调。

### 7. 多选对齐工具栏 + 合并图层(第二批参考图)
- 选中 **≥2 项**时,画布顶部居中浮出对齐栏:合并图层 / 左对齐 / 右对齐 / 水平居中 / 顶对齐 / 底对齐 / 垂直居中。
- 对齐 = 纯几何:取选中项包围盒,改各项 `x/y` 到 left/right/top/bottom/centerX/centerY 对齐。
- **合并图层** = 把选中项合成一张新图(见「待决:导出实现」的合成引擎),替换原选中项为一个新 image item。
- 多选时显示**整组包围盒**:单一外框 + 八向缩放手柄 + 旋转手柄(组内各项按比例变换)。

### 8. 旋转 + 完整变换手柄
- `CanvasItem` 增加 `rotation:number`(度);渲染 `transform: rotate()`。
- 选中项/选中组下方浮出旋转手柄(↻);四角+四边**八向缩放手柄**(现仅右下一个)。
- 旋转影响命中测试与框选:鼠标点需反旋转到元素本地坐标再判定。中等复杂度,建议先于文字工具做(文字也复用这套变换)。

### 9. 导出设置面板(升级现有下载弹窗)
- 现状:`showDownloadModal` + `downloadFormat`(jpg/png/webp) + `/api/download`(单图 sharp 转格式)。
- 目标「导出设置」面板:
  - **图片格式**:PNG / JPG / WebP(复用现有)。
  - **导出内容**:合并为一张长图(多图纵向拼接)/ 打包为 .zip(多图打包)。
  - **导出选项**:普通导出(带水印·免费)/ 无水印导出(VIP)。
  - 确认导出。
- 实现见「待决:导出实现」。

## 待决:导出实现 & VIP 门控

- **合成/拼接引擎**:① 客户端(canvas 合成+水印,zip 用 jszip;但 fal CDN 图可能**污染 canvas**导致导出报错,需经 `/api/download` 代理取同源 blob);② 后端(扩展 `/api/download` 或新建 `/api/export`,复用现有 **sharp** 做合成/拼接/水印 + zip,**天然无 CORS**,少量图很快)。**推荐 ②**——复用已有 sharp、绕开 CORS;注意 Vercel 60s,大批量需分批。
- **VIP / 水印门控**:当前**没有真实用户分级系统**(`useGenerationQuota` 未接、支付是 stub)。**推荐**:无水印 VIP 先按截图展示标签、**暂不真实门控**(与"算力纯展示"一致),等用户系统就绪再接。
- **新依赖**:zip 需加库(后端 `archiver` 或客户端 `jszip`)——需确认可加依赖。

## 架构决策(较重的两项)

**元素模型(为文字工具)**
```ts
type CanvasItem =
  | { kind:"image"; id; url; x; y; width; hidden? }
  | { kind:"text";  id; text; x; y; width; fontSize; color; hidden? }
```
`canvasImages` → `canvasItems`,渲染循环(3156)按 `kind` 分支;选择/拖拽/框选/复制/图层共用一个有序数组。文字:双击进入编辑(input 覆盖层),拖拽移动,右缘拖拽改宽。

**撤销/重做**
- `past: CanvasItem[][]`、`future: CanvasItem[][]`,**仅在操作结束时**快照(加/删/拖完/重排/改文字/缩放完),非每次 mousemove。封顶 ~50 步。Ctrl+Z / Ctrl+Shift+Z。

## 建议落地顺序(可分多次 commit / review)

- **C1 基础**:工具模式 + 抓手平移修复 + 底栏(选择/抓手/加图)+ 全选 + 右键菜单(复制/置顶/置底/删除)。— 纯交互,风险低。
- **C2 侧边菜单**:图片右侧 8 项菜单,接通 cutout/upscale/enhance,其余置灰。
- **C3 旋转 + 八向变换手柄**(项8):transform 基础,后续文字/对齐都复用。
- **C4 多选整组包围盒 + 对齐工具栏 + 合并图层**(项7)。
- **C5 文字工具**(项3):`CanvasItem` 联合重构 + 文字增改拖。— 改动最大。
- **C6 撤销/重做**(项4):历史栈。
- **C7 导出设置面板**(项9):格式 / 合并长图 / zip / 水印 —— 依赖「待决:导出实现」拍板。
- **C8 收尾**:图层面板 + 右上角浮条 + 折叠/展开按钮重做(项5、6)。

## 验证
- 每轮 `npx tsc --noEmit` 必过。
- `npm run dev` → 浏览器冒烟:加图/拖动/平移(抓手)/缩放、右键四项、侧边菜单接通项出图、置灰项点不动、文字增改、撤销重做、图层重排、全选、导出。
- 分支:`feat/canvas-redesign`(或并入 `fix/video-async-poll` 之外的新分支),走 code-review 后 PR。
