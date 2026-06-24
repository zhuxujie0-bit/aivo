// ── 国内 6 大电商平台配置 ────────────────────────────────────────────────────────
// 数据来源:用户的 电商平台SOP/照片生成SOP/<平台>/{产品主图,详情图}.md。
// 实测验证(2026-06-24):6 平台主图+详情图各跑过,风格区分清晰、合规、可用。
// 加平台 = 加一份配置;改规则 = 改这里。引擎在 ./engine.ts。

import {
  type PlatformConfig, type PlatformCtx, type PlatformPalette,
  keepReal, hardRules, svgSpecs, svgFaq, svgAftersale,
} from "./_shared";

// 各平台一句话调性(决定营销强度/配色/真人与否),拼进合规硬规则。
const TONE = {
  taobao: "天猫旗舰店风格:低饱和金/黑/深蓝、克制礼盒氛围、精致细字、窄幅金边、无大红爆炸贴。",
  jingdong: "京东风格:工业写实、低饱和深灰藏蓝、极少营销文字、主打正品/物流/质保/做工信任。",
  pinduoduo: "拼多多风格:高饱和红黄撞色、大字醒目接地气、突出低价/买赠/包邮/足量,价格数字无真实数据就留空。",
  xiaohongshu: "小红书风格:奶油白/雾霾蓝/莫兰迪低饱和温柔色、自然光真人场景、文艺口语、文字≤15%、无促销大字。",
  douyin: "抖音风格:真人手持/真实使用效果、深灰藏蓝浅金克制配色、只放1句体感卖点、拒绝满屏大字爆炸贴。",
  alibaba1688: "1688风格:冷静工业蓝灰、围绕工厂/现货/批量/代发的B端货源视觉、产能/MOQ数字无真实数据就留占位。",
} as const;

const PAL: Record<string, PlatformPalette> = {
  taobao:      { bg: "#f6f1e9", panel: "#ffffff", main: "#1b2a4a", accent: "#b08d57", ink: "#2a2620", inkSoft: "#6b6258", line: "#e3dac9" },
  jingdong:    { bg: "#f3f5f8", panel: "#ffffff", main: "#1f2a3a", accent: "#c8102e", ink: "#2a2e36", inkSoft: "#6b7280", line: "#dfe4ea" },
  pinduoduo:   { bg: "#fff5ec", panel: "#ffffff", main: "#d72631", accent: "#f6a609", ink: "#3a2a22", inkSoft: "#8a6f60", line: "#ffe2c8" },
  xiaohongshu: { bg: "#faf6f2", panel: "#ffffff", main: "#7a6a86", accent: "#b8927a", ink: "#4a4348", inkSoft: "#9a8f94", line: "#ece3e6" },
  douyin:      { bg: "#f4f5f7", panel: "#ffffff", main: "#1e2530", accent: "#c0a36a", ink: "#2a2e36", inkSoft: "#6b7280", line: "#e2e5ea" },
  alibaba1688: { bg: "#eef2f5", panel: "#ffffff", main: "#1d3a52", accent: "#d4691e", ink: "#2a3138", inkSoft: "#6b7682", line: "#d9e0e6" },
};

// 拼提示词:真实外观锚定 + 角色构图 + 合规硬规则(含调性)。
const P = (ctx: PlatformCtx, desc: string, plat: keyof typeof TONE) => `${keepReal(ctx)} ${desc} ${hardRules(TONE[plat])}`;

// 详情页 3 个文字模块(参数/FAQ/售后)所有平台共享,只是配色不同 → 直接引用共享 SVG。
const textModules = (startIdx: number) => [
  { index: startIdx, key: "specs", title: "规格参数", kind: "text" as const, buildSvg: svgSpecs },
  { index: startIdx + 1, key: "faq", title: "常见问题", kind: "text" as const, buildSvg: svgFaq },
  { index: startIdx + 2, key: "aftersale", title: "售后保障", kind: "text" as const, buildSvg: svgAftersale },
];

// ── 淘宝/天猫 ──────────────────────────────────────────────────────────────────
const taobao: PlatformConfig = {
  id: "淘宝", aliases: ["淘宝", "天猫"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.taobao,
  mainRoles: [
    { index: 0, key: "hero", title: "搜索首图", whiteBackground: false, buildPrompt: (c) => P(c, "天猫旗舰店搜索首图:产品C位居中占60-75%、45°俯拍、四周均匀留白,低饱和渐变浅背景柔光、少量极简道具,顶角窄幅金边细字单钩子(产地/材质或服务保障),干净克制品牌质感。", "taobao") },
    { index: 1, key: "selling", title: "卖点对比图", whiteBackground: false, buildPrompt: (c) => P(c, "天猫核心卖点图:细节特写或左右对比(本店vs市面普通款),1行短句讲体感收益、不讲专业参数。", "taobao") },
    { index: 2, key: "scene", title: "场景种草图", whiteBackground: false, buildPrompt: (c) => P(c, "天猫场景种草图:真实使用+高级礼盒送礼双场景,暖色高级,覆盖自用+送礼。", "taobao") },
    { index: 3, key: "trust", title: "信任背书图", whiteBackground: false, buildPrompt: (c) => P(c, "天猫信任背书图:中央产品,四周金/深蓝细线通用服务图标(顺丰包邮/7天无理由/坏单包赔/品质保障)。", "taobao") },
    { index: 4, key: "white", title: "纯白底图", whiteBackground: true, buildPrompt: (c) => P(c, "100%纯白背景产品图:产品完整居中、角度与首图一致,无任何文字/礼盒/道具/装饰/投影,高清还原产品本身。", "taobao") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏KV海报", kind: "image", buildPrompt: (c) => P(c, "天猫详情页首屏KV海报:全屏高级产品场景,一句Slogan(8字内)+一行痛点短句(指向市面常见问题)+底部窄幅金边利益横幅。", "taobao") },
    { index: 1, key: "pain", title: "痛点共鸣", kind: "image", buildPrompt: (c) => P(c, "天猫详情页痛点共鸣屏:左右分栏对比,左灰暗弱化市面普通款的麻烦、右明亮本店产品解决后的舒适,只讲体感痛苦。", "taobao") },
    { index: 2, key: "selling", title: "核心卖点矩阵", kind: "image", buildPrompt: (c) => P(c, "天猫详情页核心卖点矩阵:FABE三段式,顶部数字+核心收益大标题,左产品特写右金蓝细线图标短句。", "taobao") },
    { index: 3, key: "detail", title: "细节特写举证", kind: "image", buildPrompt: (c) => P(c, "天猫详情页细节特写:放大产品核心优势部位/真实纹理材质,柔光无遮挡,浅纯色背景,眼见为实。", "taobao") },
    { index: 4, key: "scene", title: "多场景种草", kind: "image", buildPrompt: (c) => P(c, "天猫详情页多场景种草:上半日常自用、下半节日送礼礼盒,暖色高级覆盖两类人群。", "taobao") },
    { index: 5, key: "compare", title: "竞品对比", kind: "image", buildPrompt: (c) => P(c, "天猫详情页竞品对比屏:表格可视化,本店产品高亮主色vs市面普通款浅灰弱化,客观陈列差异。", "taobao") },
    { index: 6, key: "trust", title: "信任背书", kind: "image", buildPrompt: (c) => P(c, "天猫详情页信任背书屏:中央产品四周金蓝通用服务图标(顺丰包邮/7天无理由/坏单包赔/原产地直采)。", "taobao") },
    ...textModules(7),
  ],
};

// ── 京东 ──────────────────────────────────────────────────────────────────────
const jingdong: PlatformConfig = {
  id: "京东", aliases: ["京东"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: true, palette: PAL.jingdong,
  mainRoles: [
    { index: 0, key: "white", title: "纯白底识别图", whiteBackground: true, buildPrompt: (c) => P(c, "京东第1张强制纯白底255识别图:只有产品本体居中占65-75%、45°标准俯拍,禁止场景/模特/礼盒/道具,光影干净细节清晰,仅可左上角极小LOGO。", "jingdong") },
    { index: 1, key: "selling", title: "核心卖点图", whiteBackground: false, buildPrompt: (c) => P(c, "京东核心差异化卖点图:1个最强价值点,放大核心部位,工业写实低饱和,体感收益不堆参数。", "jingdong") },
    { index: 2, key: "detail", title: "细节做工图", whiteBackground: false, buildPrompt: (c) => P(c, "京东细节做工图:材质/五金/接口/工艺细节放大,柔光无遮挡,浅纯色背景,突出做工品质。", "jingdong") },
    { index: 3, key: "scene", title: "使用场景图", whiteBackground: false, buildPrompt: (c) => P(c, "京东使用场景图:整洁专业的真实使用环境,克制氛围,弱化促销,突出靠谱品质。", "jingdong") },
    { index: 4, key: "trust", title: "信任质保图", whiteBackground: false, buildPrompt: (c) => P(c, "京东信任图:中央产品,金蓝细线通用服务图标(正品保障/全国联保/次日达/质保)。", "jingdong") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏KV海报", kind: "image", buildPrompt: (c) => P(c, "京东详情页首屏KV:专业产品场景,Slogan+一行痛点+底部正品保障/全国联保/次日达,工业写实极少文字。", "jingdong") },
    { index: 1, key: "pain", title: "痛点共鸣", kind: "image", buildPrompt: (c) => P(c, "京东详情页痛点共鸣:左右对比市面普通款vs本店,只讲体感痛苦,克制低饱和。", "jingdong") },
    { index: 2, key: "selling", title: "核心卖点", kind: "image", buildPrompt: (c) => P(c, "京东详情页核心卖点:放大核心部位+细线图标短句,体感收益不堆参数。", "jingdong") },
    { index: 3, key: "detail", title: "细节做工", kind: "image", buildPrompt: (c) => P(c, "京东详情页细节做工:材质/五金/工艺细节放大,柔光无遮挡浅纯背景。", "jingdong") },
    { index: 4, key: "scene", title: "使用场景", kind: "image", buildPrompt: (c) => P(c, "京东详情页使用场景:专业真实使用环境,克制突出靠谱品质。", "jingdong") },
    { index: 5, key: "compare", title: "对比图", kind: "image", buildPrompt: (c) => P(c, "京东详情页对比图:本店vs市面普通款表格可视化,客观陈列做工/材质/售后差异。", "jingdong") },
    { index: 6, key: "trust", title: "信任质保", kind: "image", buildPrompt: (c) => P(c, "京东详情页信任图:中央产品+正品保障/全国联保/次日达/质保通用服务图标。", "jingdong") },
    ...textModules(7),
  ],
};

// ── 拼多多 ─────────────────────────────────────────────────────────────────────
const pinduoduo: PlatformConfig = {
  id: "拼多多", aliases: ["拼多多", "拼夕夕"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.pinduoduo,
  mainRoles: [
    { index: 0, key: "hero", title: "低价首图", whiteBackground: false, buildPrompt: (c) => P(c, "拼多多低价首图:产品居中,红黄撞色促销标签(限时秒杀/买赠/包邮,价格留空不编造),大字醒目接地气、一眼看懂划算。", "pinduoduo") },
    { index: 1, key: "pain", title: "痛点竞品图", whiteBackground: false, buildPrompt: (c) => P(c, "拼多多痛点竞品对比图:左市面普通款的麻烦、右本店解决,大白话痛点、撞色标签。", "pinduoduo") },
    { index: 2, key: "scene", title: "大容量场景图", whiteBackground: false, buildPrompt: (c) => P(c, "拼多多大容量种草图:多场景使用,强调实惠耐用大容量,接地气。", "pinduoduo") },
    { index: 3, key: "sku", title: "规格多SKU图", whiteBackground: false, buildPrompt: (c) => P(c, "拼多多规格多SKU图:多色多规格并排平铺,标注规格(价格/数字留空不造假),撞色标签。", "pinduoduo") },
    { index: 4, key: "white", title: "纯白底图", whiteBackground: true, buildPrompt: (c) => P(c, "100%纯白背景产品图:产品完整居中、角度与首图一致,无任何文字/道具/装饰。", "pinduoduo") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏低价海报", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页首屏:红黄撞色大字Slogan+痛点+包邮/坏单包赔/足量横幅,价格留空,接地气低价感。", "pinduoduo") },
    { index: 1, key: "pain", title: "痛点竞品", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页痛点竞品对比:左普通款麻烦右本店解决,大白话撞色对比。", "pinduoduo") },
    { index: 2, key: "selling", title: "核心卖点", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页核心卖点:实惠耐用核心价值图标短句,撞色醒目。", "pinduoduo") },
    { index: 3, key: "detail", title: "细节举证", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页细节举证:核心部位放大,真实质感,接地气。", "pinduoduo") },
    { index: 4, key: "scene", title: "大容量场景", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页场景:多场景使用,强调实惠大容量,覆盖自用。", "pinduoduo") },
    { index: 5, key: "compare", title: "竞品对比", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页对比:本店vs市面普通款,直观更划算耐用,撞色,无虚假数字。", "pinduoduo") },
    { index: 6, key: "trust", title: "信任背书", kind: "image", buildPrompt: (c) => P(c, "拼多多详情页信任:中央产品+顺丰包邮/坏单包赔/足量足称/7天无理由撞色图标。", "pinduoduo") },
    ...textModules(7),
  ],
};

// ── 小红书 ─────────────────────────────────────────────────────────────────────
const xiaohongshu: PlatformConfig = {
  id: "小红书", aliases: ["小红书", "小红薯"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.xiaohongshu,
  mainRoles: [
    { index: 0, key: "hero", title: "商城首图", whiteBackground: false, buildPrompt: (c) => P(c, "小红书商城首图:精致自然光生活场景+真人手部入镜,奶油莫兰迪低饱和,仅底部纤细字一句体验式卖点,文字≤15%、无促销大字。", "xiaohongshu") },
    { index: 1, key: "test", title: "实测对比图", whiteBackground: false, buildPrompt: (c) => P(c, "小红书博主实测对比图:左右柔和分栏低饱和无灰暗滤镜,纤细字体感对比。", "xiaohongshu") },
    { index: 2, key: "scene", title: "真人种草图", whiteBackground: false, buildPrompt: (c) => P(c, "小红书真人沉浸式种草图:真人真实使用场景,温柔自然光,精致自用氛围,文艺口语短句。", "xiaohongshu") },
    { index: 3, key: "detail", title: "材质特写图", whiteBackground: false, buildPrompt: (c) => P(c, "小红书材质细节特写图:材质/原料/质地特写,低饱和柔光,纤细字。", "xiaohongshu") },
    { index: 4, key: "white", title: "纯白底图", whiteBackground: true, buildPrompt: (c) => P(c, "100%纯白背景产品图:产品完整居中、角度与首图一致,无任何文字/道具/装饰。", "xiaohongshu") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏氛围海报", kind: "image", buildPrompt: (c) => P(c, "小红书详情页首屏:真人自然光生活氛围场景,纤细字一句体验式文案,温柔文艺,文字极少。", "xiaohongshu") },
    { index: 1, key: "test", title: "实测对比", kind: "image", buildPrompt: (c) => P(c, "小红书详情页实测对比:左右柔和分栏低饱和,体感对比,纤细字。", "xiaohongshu") },
    { index: 2, key: "selling", title: "核心卖点", kind: "image", buildPrompt: (c) => P(c, "小红书详情页核心卖点:细线图标+体验式短句,温柔低饱和。", "xiaohongshu") },
    { index: 3, key: "scene", title: "真人种草", kind: "image", buildPrompt: (c) => P(c, "小红书详情页真人种草:真人沉浸使用场景,温柔自然光,文艺口语。", "xiaohongshu") },
    { index: 4, key: "detail", title: "材质特写", kind: "image", buildPrompt: (c) => P(c, "小红书详情页材质特写:材质/原料/质地特写,低饱和柔光。", "xiaohongshu") },
    { index: 5, key: "gift", title: "送礼场景", kind: "image", buildPrompt: (c) => P(c, "小红书详情页送礼场景:低饱和礼盒开箱浅金雾霾蓝布景,体面质感。", "xiaohongshu") },
    { index: 6, key: "trust", title: "信任背书", kind: "image", buildPrompt: (c) => P(c, "小红书详情页信任:中央产品+通用服务图标,温柔精致不喧闹。", "xiaohongshu") },
    ...textModules(7),
  ],
};

// ── 抖音 ──────────────────────────────────────────────────────────────────────
const douyin: PlatformConfig = {
  id: "抖音", aliases: ["抖音", "抖店", "TikTok"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.douyin,
  mainRoles: [
    { index: 0, key: "hero", title: "真人首图", whiteBackground: false, buildPrompt: (c) => P(c, "抖音首图:真人手持/真实使用效果场景,深灰藏蓝浅金克制,只放1句体感卖点,干净黑体不满屏大字、LOGO仅左上角小。", "douyin") },
    { index: 1, key: "effect", title: "痛点效果图", whiteBackground: false, buildPrompt: (c) => P(c, "抖音痛点效果举证图:可视化展示买它解决什么麻烦,真人对比,不靠文字解释。", "douyin") },
    { index: 2, key: "scene", title: "真人种草图", whiteBackground: false, buildPrompt: (c) => P(c, "抖音真人沉浸式种草图:真人真实使用效果场景,轻量短句。", "douyin") },
    { index: 3, key: "detail", title: "细节溯源图", whiteBackground: false, buildPrompt: (c) => P(c, "抖音细节材质工艺溯源图:核心部位/材质细节放大,品质感。", "douyin") },
    { index: 4, key: "white", title: "纯白底图", whiteBackground: true, buildPrompt: (c) => P(c, "100%纯白背景产品图:产品完整居中占70%+、角度与首图一致,无任何文字/道具/装饰。", "douyin") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏真人海报", kind: "image", buildPrompt: (c) => P(c, "抖音详情页首屏:真人手持真实使用场景,1句体感卖点+小字,克制不满屏大字。", "douyin") },
    { index: 1, key: "effect", title: "痛点效果", kind: "image", buildPrompt: (c) => P(c, "抖音详情页痛点效果:可视化解决麻烦,真人对比,不靠文字解释。", "douyin") },
    { index: 2, key: "selling", title: "核心卖点", kind: "image", buildPrompt: (c) => P(c, "抖音详情页核心卖点:体感收益图标短句,克制配色。", "douyin") },
    { index: 3, key: "scene", title: "真人种草", kind: "image", buildPrompt: (c) => P(c, "抖音详情页真人种草:真人真实使用效果场景,轻量短句。", "douyin") },
    { index: 4, key: "detail", title: "细节溯源", kind: "image", buildPrompt: (c) => P(c, "抖音详情页细节溯源:核心部位/材质细节放大,品质感。", "douyin") },
    { index: 5, key: "compare", title: "对比图", kind: "image", buildPrompt: (c) => P(c, "抖音详情页对比:本店vs市面普通款,体感差异,克制,无虚假数字。", "douyin") },
    { index: 6, key: "trust", title: "信任背书", kind: "image", buildPrompt: (c) => P(c, "抖音详情页信任:中央产品+通用服务图标,克制低饱和。", "douyin") },
    ...textModules(7),
  ],
};

// ── 1688 ──────────────────────────────────────────────────────────────────────
const alibaba1688: PlatformConfig = {
  id: "1688", aliases: ["1688", "阿里巴巴", "阿里"], mainSize: "1024x1024", detailSize: "1024x1536", whiteBgFirst: false, palette: PAL.alibaba1688,
  mainRoles: [
    { index: 0, key: "hero", title: "搜索封面首图", whiteBackground: false, buildPrompt: (c) => P(c, "1688搜索封面首图:产品批量堆叠/成箱直观凸显货源,冷静工业蓝灰,小红标批发钩子(工厂直供/1件代发/量大从优,数字留空不编造),B端一眼看清是什么货。", "alibaba1688") },
    { index: 1, key: "selling", title: "差异化对比图", whiteBackground: false, buildPrompt: (c) => P(c, "1688差异化卖点对比图:本店vs市面普通款,讲清为什么选你家拿货,工业蓝灰。", "alibaba1688") },
    { index: 2, key: "sku", title: "规格多SKU图", whiteBackground: false, buildPrompt: (c) => P(c, "1688规格多SKU图:多色多尺寸平铺,标注每款规格/装箱(数字留占位),采购选品清晰。", "alibaba1688") },
    { index: 3, key: "factory", title: "工厂资质图", whiteBackground: false, buildPrompt: (c) => P(c, "1688工厂实力图:车间/生产线/仓储堆叠实拍氛围,传达工厂现货实力,不出现具体证书编号/授权书,冷静工业风。", "alibaba1688") },
    { index: 4, key: "white", title: "纯白底图", whiteBackground: true, buildPrompt: (c) => P(c, "100%纯白背景产品图:产品完整居中、角度与首图一致,无任何文字/道具/装饰。", "alibaba1688") },
  ],
  detailModules: [
    { index: 0, key: "kv", title: "首屏货源海报", kind: "image", buildPrompt: (c) => P(c, "1688详情页首屏:批量堆叠货源,工厂直供/1件代发/量大从优批发钩子(数字留空),冷静工业蓝灰。", "alibaba1688") },
    { index: 1, key: "selling", title: "差异化对比", kind: "image", buildPrompt: (c) => P(c, "1688详情页差异化对比:本店vs市面普通款,讲清拿货优势,工业蓝灰。", "alibaba1688") },
    { index: 2, key: "sku", title: "规格多SKU", kind: "image", buildPrompt: (c) => P(c, "1688详情页规格SKU:多色多尺寸平铺,标注规格/装箱(数字留占位)。", "alibaba1688") },
    { index: 3, key: "detail", title: "细节做工", kind: "image", buildPrompt: (c) => P(c, "1688详情页细节做工:材质/工艺/承重等核心部位放大,工业写实。", "alibaba1688") },
    { index: 4, key: "factory", title: "工厂资质", kind: "image", buildPrompt: (c) => P(c, "1688详情页工厂实力:车间/生产线/仓储实拍氛围,传达工厂现货,不出现具体证书编号/授权书。", "alibaba1688") },
    { index: 5, key: "service", title: "代发服务", kind: "image", buildPrompt: (c) => P(c, "1688详情页代发服务:一件代发/批量定制/物流发货流程图标化,服务B端采购。", "alibaba1688") },
    { index: 6, key: "trust", title: "信任背书", kind: "image", buildPrompt: (c) => P(c, "1688详情页信任:中央产品+工厂直供/现货批发/支持定制/一件代发通用服务图标。", "alibaba1688") },
    ...textModules(7),
  ],
};

export const DOMESTIC_PLATFORMS: PlatformConfig[] = [taobao, jingdong, pinduoduo, xiaohongshu, douyin, alibaba1688];
