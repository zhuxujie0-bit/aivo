# Build Spec — Flyelep「创意」落地页 1:1 复刻

**目标**：像素级复刻 Flyelep `https://www.flyelep.cn/agent/inspiration` 创意落地页。
**完整像素/动效规格在**：`.team/research/flyelep2/REPORT.md`（§1, §3.5–§3.11）+ 截图 `.team/research/flyelep2/*.jpeg`。每个 agent 必须先读 REPORT.md 对应小节 + 看截图，再写。

## 架构 / 路由
- 新落地页：`src/app/agent/create/page.tsx` → 路由 `/agent/create`。
- 侧栏「创意」改指向 `/agent/create`（集成者负责）。
- 提交【生成】→ `router.push('/agent/inspiration?prompt=<text>&mode=<image|video>&deliverable=...')`（现有工作区，集成者负责接线）。
- 页面用一个**可滚动容器**（`overflow-y:auto`，模拟 el-scrollbar），自上而下：Hero → 合成器 → AI工具 → 图片/视频过滤 → 瀑布流。

## 配色 / Token（实测 Flyelep 值，1:1 用这些，brand-lock 在本复刻任务让位于用户 1:1 要求）
- 页面底色 `#0d0d1a`（≈我们现有）；卡片 `rgb(24,24,27)`；下拉面板 `rgb(29,29,32)`；合成器卡 `rgba(72,72,80,.3)` + `1px solid rgba(255,255,255,.1)`。
- pill 浅底 `rgba(255,255,255,.1)`；主色紫 `#6B4EFF`；生成按钮紫色渐变 `linear-gradient(135deg,#6B4EFF,#9B6BFF)`。
- 字体 `'Noto Sans SC', sans-serif`。圆角：pill 10、面板 12、卡片 16、合成器 20、胶囊按钮 999。
- 文字：主白 `#fff`，次 `rgba(255,255,255,.8/.5/.3)`。

## 资源（已自托管在 public/）
- 工具卡图：`/create-demo/tools/scene.png` `/create-demo/tools/replace.png` `/create-demo/tools/cutout.webp`，其余用 `/enterprise/v1-hero-product.jpg`(爆款图片复刻) `/enterprise/v3-video-storyboard.jpg`(爆款视频复刻) `/enterprise/v3-tool-inpaint.jpg`(局部重绘)。
- 瀑布流图：用 `public/enterprise/*.jpg`（28 张不等比商品图，全部可用，自己挑 ~15 张混搭）。

## 组件拆分（每个 agent 各建一个**独立文件**，互不冲突）

### A. `src/components/create/CreateHero.tsx` （读 REPORT §1, §3.10）
顶部促销条(可关闭×，文案"重磅上新 Flyelep AI 视频公测…") + Hero 标题`flyelep 超级卖家首选AI设计师`(大字, flyelep 小写品牌字 + 渐变) + 其下一条 `rainbow-bg-layer` 彩色(紫→蓝)光带+星点粒子(绝对定位 z-1, width 120%, top:-140) + **创作模式 Tab**（图片创作/视频创作，146×44 r999，选中=紫蓝渐变胶囊+外发光+吉祥物图标，未选中透明灰字，16px/300）。
Props: `{ mode:'image'|'video', onModeChange:(m)=>void }`。

### B. `src/components/create/CreateComposer.tsx` （读 REPORT §3.5, §3.7, §3.8）— 最复杂
合成器大卡 1108 宽(用 max-width, 响应式)×min-h159 r20 bg `rgba(72,72,80,.3)` +1px边：左`文件/产品图`上传块(+图标) + contenteditable 占位(图片态"请输入产品名、卖点和场景；如：无线耳机，主动降噪，地铁上使用" / 视频态"上传1-6个参数素材…") + 右上`查看示例 ›` + 右下【生成 X算力】紫渐变胶囊(图片30/视频255)。
下方 **pills 行**（h34 r10 bg rgba(255,255,255,.1) pad 0/11 11px/300，图标+文字）：
- 图片态：电商内容▾ · 产品主图(Image2红标,只读指示) · 跨境设计 · 图片参数 · 参考风格 · 上传文件
- 视频态：电商内容▾ · 主图视频(视频上新红标,只读) · 国际电商 · 视频参数 · 人脸素材
**点击 pill 弹下拉面板**（宽380 r12 bg rgb(29,29,32)，淡入+上移），内容（完整见 REPORT §3.7/§3.8）：
- 电商内容▾：电商内容/广告营销/全能创作
- 跨境设计(图)/国际电商(视)：电商类型(国际/国内 或 跨境/中文电商)·语言(英文)·平台(15个:Amazon/Temu/Shopee/TikTok Shop/AliExpress/阿里巴巴国际站/OZON/Lazada/DHgate/Coupang/11Street/Wayfair/Etsy/Noon/eBay)
- 图片参数：图片张数滑杆·画面文本(有/无文本)·图片比例(智能/1:1/3:2/2:3/3:4/4:3/4:5/5:4/9:16/16:9/21:9，每项=比例形状图标+文字)
- 视频参数：视频时长滑杆(15秒)·生成方式(全能参考/首尾帧)·分辨率(480P/720P/1080P/2K/4K)·比例(智能/1:1/4:3/3:4/16:9/9:16/21:9)
- 参考风格：自定义风格/品牌模型/参考图
- 人脸素材：**居中模态 Modal**「选择人脸素材」+全部人脸资产下拉+管理人脸资产+空状态"该资产下暂无人脸素材"+×
内部用 state 管理选中值；汇总成一个 payload。Props: `{ mode, onGenerate:(payload)=>void }`。比例选项各配小比例方框 SVG 图标。

### C. `src/components/create/AIToolGallery.tsx` （读 REPORT §3.6, §3.11 — hover 是关键）
标题"AI工具" + **6 张横向滚动卡**（aspect 340/125, min-h125, pad 29/19/27.5, bg rgb(24,24,27), r16, 1px边；满铺底图+底部黑色渐隐压字+左下角图标+标题14px/500）。横向可滚(overflow-x)。
卡片数据(标题/角标/hover描述/图)：
1. 爆款图片复刻 [New] "一键复刻爆款图片" /enterprise/v1-hero-product.jpg
2. 爆款视频复刻 [New] "一键复刻爆款视频" /enterprise/v3-video-storyboard.jpg
3. 场景替换 [批量操作] "AI智能替换产品场景，快速生成不同场景展示效果" /create-demo/tools/scene.png
4. 局部重绘 [] "二次编辑调整、灵活修改内容" /enterprise/v3-tool-inpaint.jpg
5. 商品替换 [] "AI智能替换图片中的商品主体，保持背景和布局不变" /create-demo/tools/replace.png
6. AI抠图 [批量操作] "手动标记区域、精准智能抠图" /create-demo/tools/cutout.webp
**hover 特效（必须实现，§3.11）**：边框→rgba(255,255,255,.3)+box-shadow 0 8px 24px rgba(0,0,0,.3)；底图 opacity .5s 提亮；标题上移 + 隐藏描述行(默认 opacity0+下移)淡入上滑；New 角标(35×17 r50 top:-14 right:-10)有 `::before` 流光 `linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent)` `animation:3s cubic-bezier(.4,0,.2,1) infinite`(写 @keyframes 横扫)；批量操作=图上深色半透明常驻小标。Props: `{ onToolClick?:(key)=>void }`。

### D. `src/components/create/MasonryShowcase.tsx` （读 REPORT §3.9）
**图片/视频 过滤 Tab**（type-item，未选灰字 hover→#fff，选中 active=白字+高亮胶囊底）+ **瀑布流 masonry**（CSS columns 或 flex 多列，等宽不等高，统一 gutter ~16，5 列@宽屏/响应式降列）。用 `public/enterprise/*.jpg` ~15 张（不同长宽），每张卡 r12 overflow-hidden，hover 轻微放大+遮罩(可加)。图片/视频切换过滤(视频项可复用图，标个播放角标)。Props: 无。

## 硬性要求
- 全部 `'use client'`，TypeScript，内联 style（与现有代码风格一致，无 CSS module）；动画用 `<style>` 注入 @keyframes。
- 每个 agent 写完**必须** `npx tsc --noEmit` 通过（只验证自己的文件不引入类型错误）。
- 严格对照 REPORT 的尺寸/圆角/颜色/字号，**不许自由发挥配色**。对照截图自检。
- 不改其它文件（集成由主控做）。组件 export default。
