// ============================================================================
// Bilingual FALLBACK prompt fragments (中文 / English) — single source of truth
// ----------------------------------------------------------------------------
// These power the *fallback* image/video prompt that is used when AI优化 (the LLM
// expand step) is OFF or fails. In that path the model receives only
// `buildCommercialPrompt(userText, orchestration.hiddenPromptTemplate)`, and that
// hidden template used to be English-only — so a 拼多多 + 手串 brief produced an
// all-English prompt. Here every fragment ships in BOTH languages; the
// orchestration engine (src/lib/workflow.ts) picks zh or en by market/input.
//
// The LLM/COT path (buildCOTSystemPrompt / SeedDance system prompt) is NOT driven
// by this file — it already handles language on its own.
//
// STRUCTURE NOTE (for the admin-backend agent, branch feat/admin-backend-v2):
// everything is a `Record<Key, LangText>` table, never inline in workflow.ts. To
// build template management, read these exports, let the admin edit zh/en per key,
// and override the tables ahead of deriveOrchestration. `deriveOrchestration` only
// *selects* a language — it owns no template text of its own.
//
// The `en` side of every entry is byte-identical to the strings that previously
// shipped inline in workflow.ts / prompt-framework.ts, so the English fallback is
// an exact no-op regression; only the Chinese side is new.
// ============================================================================

import type { Platform, Deliverable, StyleTag, Audience, Mood } from './workflow'

export type TemplateLang = 'zh' | 'en'

export interface LangText {
  zh: string
  en: string
}

/** Resolve a bilingual fragment to a single language string. */
export function pickLang(t: LangText | undefined, lang: TemplateLang): string {
  if (!t) return ''
  return t[lang] ?? t.en ?? ''
}

/**
 * Detect the fallback-template language from the user's brief. Returns 'zh' if the
 * text contains any CJK character, else 'en'. Used to honor the "Chinese input"
 * trigger — a Chinese brief on a Western/international platform should still read
 * Chinese. Callers pass the result as `promptLang` to deriveOrchestration (where it
 * overrides the market-derived default). Returns undefined for empty input so the
 * caller falls back to market-based selection.
 */
export function detectPromptLang(text: string | null | undefined): TemplateLang | undefined {
  if (!text) return undefined
  return /[㐀-鿿豈-﫿぀-ヿ]/.test(text) ? 'zh' : 'en'
}

// ── Market aesthetic frame (China vs Western) ───────────────────────────────
export const MARKET_RULES_I18N: Record<'China' | 'Western', LangText> = {
  China: {
    zh: '中国电商视觉美学：温暖的情感连接，生活方式向往感，种草式的发现氛围，高对比鲜艳配色，通过生活化场景建立社交信任，强烈的促销氛围，真实可共鸣的生活瞬间。',
    en: 'Chinese e-commerce aesthetic: warm emotional connection, lifestyle aspiration, 种草 (grass-planting) discovery feel, high-contrast vibrant colors, social proof through lifestyle imagery, strong promotional energy, relatable human moments.',
  },
  Western: {
    zh: '欧美电商视觉美学：信任优先，卖点导向，干净的产品摄影，充裕的留白，清晰克制的呈现，通过评分与认证建立社交信任，转化优化的版式，专业可信赖的质感。',
    en: 'Western e-commerce aesthetic: trust-first, benefit-led, clean product photography, generous whitespace, clinical clarity, social proof through ratings and certifications, conversion-optimized layout, professional credibility.',
  },
}

// ── Platform-native visual language (per platform) ──────────────────────────
// `en` mirrors PLATFORM_CONFIGS[*].promptSuffix in workflow.ts exactly.
export const PLATFORM_PROMPT_SUFFIX_I18N: Record<Platform, LangText> = {
  '小红书': {
    zh: '小红书种草生活方式美学，社交原生的情感化构图，拼贴感取景，可爱排版区域，可共鸣的博主温度，停留眼球的视觉钩子',
    en: 'Xiaohongshu 种草 lifestyle aesthetic, emotional social-native composition, collage-style framing, cute typography zones, relatable influencer warmth, scroll-stopping visual hook',
  },
  'TikTok': {
    zh: 'TikTok 爆款钩子构图，移动端优先的竖屏取景，强烈的开场视觉冲击，短视频注意力优化，激发冲动的视觉语言',
    en: 'TikTok viral hook composition, mobile-first vertical framing, bold opening visual impact, short-form attention-optimized, impulse-trigger visual language',
  },
  'Amazon': {
    zh: 'Amazon 电商标准，干净纯白背景，产品优先构图，目录级清晰布光，大面积留白的信任化版式',
    en: 'Amazon e-commerce standard, clean white background, product-first composition, catalog-grade clarity lighting, whitespace-heavy trust-optimized layout',
  },
  '抖音': {
    zh: '抖音竖屏电商，首帧画面的注意力钩子，高能量动感构图，直播电商美学，激发欲望的产品揭示',
    en: 'Douyin vertical commerce, attention hook in first visual frame, high-energy kinetic composition, live-commerce aesthetic, desire-triggering product reveal',
  },
  'Instagram': {
    zh: 'Instagram 杂志级轻奢构图，电影感高级取景，向往的生活方式美学，信息流优化的产品英雄镜头，品牌质感的视觉语言',
    en: 'Instagram editorial luxury composition, cinematic premium framing, aspirational lifestyle aesthetic, feed-optimized hero product shot, brand-elevated visual language',
  },
  'TikTok Shop': {
    zh: 'TikTok Shop 内容电商转化，移动端优先的竖屏产品展示，贴近爆款的美学，社交信任的视觉语言，激发冲动下单的构图',
    en: 'TikTok Shop commerce conversion, mobile-first vertical product showcase, viral-adjacent aesthetic, social proof visual language, impulse-buy trigger composition',
  },
  'Shopee': {
    zh: 'Shopee 东南亚电商的亲和温度，邀约感、卖点前置的构图，清晰的产品主体，带信任信号的促销氛围',
    en: 'Shopee Southeast Asia e-commerce warmth, inviting value-forward composition, clear product hero, promotional energy with trust signals',
  },
  // ── Domestic (China) marketplaces ──────────────────────────────────────────
  '淘宝': {
    zh: '淘宝促销电商氛围，产品主体搭配生活场景，醒目的折扣与价格信号，中文标题文案区，温暖、转化前置的构图',
    en: 'Taobao 淘宝 promotional e-commerce energy, product hero with lifestyle context, bold discount and price signals, Chinese headline copy zones, warm conversion-forward composition',
  },
  '京东': {
    zh: '京东干净专业的版式，产品清晰优先，蓝白信任配色，可靠与正品信号，目录级精准度',
    en: 'JD 京东 clean professional layout, product clarity first, blue and white trust palette, reliability and authenticity signals, catalog-grade precision',
  },
  '拼多多': {
    zh: '拼多多高能量、强调性价比的构图，明亮饱和配色，拼团的兴奋感，醒目的价格与价值强调，有冲击力的中文排版区',
    en: 'Pinduoduo 拼多多 high-energy value composition, bright saturated colors, group-buy excitement, bold price-value emphasis, punchy Chinese typography zones',
  },
  '1688': {
    zh: '1688 B2B 批发选品美学，多个产品款式可见，工厂与批量货源的可信度，规格前置的版式，贸易买家的信任信号',
    en: '1688 B2B wholesale sourcing aesthetic, multiple product variants visible, factory and bulk credibility, specifications-forward layout, trade-buyer trust signals',
  },
  // ── International marketplaces ─────────────────────────────────────────────
  'Temu': {
    zh: 'Temu 平价导向的电商构图，醒目的价格信号，明亮活力配色，便于比价的取景，激发冲动捡漏的视觉语言',
    en: 'Temu value-forward marketplace composition, bold pricing signals, bright energetic colors, comparison-friendly framing, impulse-deal visual language',
  },
  'AliExpress': {
    zh: 'AliExpress 面向全球买家的吸引力，多语言友好的干净版式，产品规格可见，跨境物流的信任提示，卖点前置的主体',
    en: 'AliExpress global-buyer appeal, multi-language-friendly clean layout, product specifications visible, international shipping trust cues, value-forward hero',
  },
  '阿里巴巴': {
    zh: '阿里巴巴 B2B 选品美学，批发可信度，多款式与规格可见，工厂直供的信任信号，贸易买家的专业版式',
    en: 'Alibaba 阿里巴巴 B2B sourcing aesthetic, wholesale credibility, multiple variants and specs visible, factory-direct trust signals, trade-buyer professional layout',
  },
  'OZON': {
    zh: 'OZON 俄罗斯市场电商，干净的产品镜头，适配西里尔文字的区域，季节性促销氛围，信任前置的中性构图',
    en: 'OZON Russian-market e-commerce, clean product shots, Cyrillic-friendly text zones, seasonal promotional feel, trust-forward neutral composition',
  },
  'Lazada': {
    zh: 'Lazada 东南亚电商，干净的产品呈现，醒目的优惠与折扣信号，清晰标注的产品卖点，建立信任的版式',
    en: 'Lazada Southeast Asia marketplace, clean product presentation, obvious deal and discount signals, product features clearly called out, trust-building layout',
  },
  'DHgate': {
    zh: 'DHgate 批发与大宗买家美学，多款式展示，工厂可信度，适配规格表的版式，规模化的高性价比信号',
    en: 'DHgate wholesale and bulk-buyer aesthetic, multiple variants shown, factory credibility, specification-table-friendly layout, value-at-scale signals',
  },
  'Coupang': {
    zh: 'Coupang 韩国即时电商，干净的产品英雄镜头，适配韩文的区域，火箭配送的信任信号，清脆的目录级清晰度',
    en: 'Coupang Korean marketplace, fast-commerce clean product hero, Korean-friendly text zones, rocket-delivery trust signals, crisp catalog clarity',
  },
  '11Street': {
    zh: '11Street 韩国电商，明亮的促销氛围，清晰的产品主体，适配优惠角标的构图，韩文标题区，信任前置的版式',
    en: '11Street Korean marketplace, bright promotional energy, clear product hero, deal-badge friendly composition, Korean headline zones, trust-forward layout',
  },
  'Wayfair': {
    zh: 'Wayfair 家居与生活场景，房间实景的产品摄影，向往感的室内陈设，中性温暖色调，融入场景的构图',
    en: 'Wayfair home and lifestyle context, room-setting product photography, aspirational interior staging, neutral warm tones, lifestyle-in-context composition',
  },
  'Etsy': {
    zh: 'Etsy 手作与匠人美学，自然有机的纹理，温暖私密的产品摄影，故事先行的工艺呈现，匠人的真实感',
    en: 'Etsy handmade and artisan aesthetic, natural organic textures, warm intimate product photography, story-first craft presentation, maker authenticity',
  },
  'Noon': {
    zh: 'Noon 中东电商，干净明亮的产品主体，适配阿拉伯文字的区域，高性价比的构图，区域化的信任与品质信号',
    en: 'Noon Middle East marketplace, clean bright product hero, Arabic-friendly text zones, premium-value composition, regional trust and quality signals',
  },
  'eBay': {
    zh: 'eBay 商品列表的清晰度，干净中性背景，产品充满画面，成色与细节可见，建立买家信心的构图',
    en: 'eBay marketplace listing clarity, clean neutral background, product fills frame, condition and detail visible, trustworthy buyer-confidence composition',
  },
}

// ── Deliverable structural template ─────────────────────────────────────────
// `en` mirrors DELIVERABLE_CONFIGS[*].promptTemplate in workflow.ts exactly.
export const DELIVERABLE_PROMPT_TEMPLATE_I18N: Record<Deliverable, LangText> = {
  '产品主图': {
    zh: '电商主图，转化优化的产品构图，引导视线的视觉层次，品牌质感的呈现，高级的产品展示',
    en: 'e-commerce hero image, conversion-optimized product composition, attention-directing visual hierarchy, brand-elevated showcase, premium product presentation',
  },
  '详情图': {
    zh: '产品详情多版块叙事构图，融入生活场景，卖点利益的标注式取景，温暖的展示布光，叙事性的产品版式',
    en: 'product detail multi-panel storytelling composition, lifestyle context integration, feature benefit callout framing, warm showcase lighting, narrative product layout',
  },
  '白底主图': {
    zh: '纯白背景，产品完美居中独立呈现，目录标准的无影棚拍布光，干净利落的边缘，零环境干扰，电商主图标准',
    en: 'pure white background only, perfectly centered product isolation, catalog-standard shadow-free studio lighting, clinical clean edges, zero environmental distraction, e-commerce main image standard',
  },
  '产品单图': {
    zh: '单品英雄镜头置于向往感的场景环境中，品牌一致的生活方式陈设，商业摄影的层次与立体感，高级的产品摆放',
    en: 'single product hero shot in aspirational contextual environment, brand-consistent lifestyle staging, commercial photography depth and dimension, premium product placement',
  },
  '主图视频': {
    zh: '产品揭示的运动序列，棚拍布光的动态演绎，电影节奏的卖点高光循环，电商注意力钩子的开场，商业级的节奏与韵律',
    en: 'product reveal motion sequence, studio lighting animation, feature highlight loop with cinematic timing, e-commerce attention hook opening, commercial pacing and rhythm',
  },
  '种草视频': {
    zh: 'UGC 博主生活方式美学，情感沉浸的开场镜头，小红书抖音真实钩子，真诚推荐的视觉语言，社交电商节奏，可共鸣的日常生活场景',
    en: 'UGC influencer lifestyle aesthetic, emotional immersion opening shot, Xiaohongshu Douyin authentic hook, genuine recommendation visual language, social commerce pacing, relatable everyday lifestyle context',
  },
  '品牌宣传': {
    zh: '电影级轻奢品牌片构图，高级杂志感的运动美学，商业品牌叙事弧线，向往感的品牌识别强化，高制作水准，叙事性的品牌旅程',
    en: 'cinematic luxury brand film composition, premium editorial motion aesthetic, commercial brand storytelling arc, aspirational identity reinforcement, high production value, narrative brand journey',
  },
}

// ── Audience psychology ─────────────────────────────────────────────────────
// `en` mirrors AUDIENCE_PROMPTS in workflow.ts exactly.
export const AUDIENCE_PROMPTS_I18N: Record<Audience, LangText> = {
  '精致女性': {
    zh: '向往感的女性轻奢美学，柔和的虹彩杂志布光，珍珠与胭脂玫瑰色的和谐配色，毫不费力的优雅视觉语言，高端护肤美妆大片的质感',
    en: 'aspirational feminine luxury aesthetic, soft iridescent editorial lighting, pearl and blush rose color harmony, effortless elegance visual language, premium skincare and beauty campaign sensibility',
  },
  'Z世代': {
    zh: 'Z世代大胆图形的真实感，出人意料的鲜明撞色，数字原生的低保真美学，玩梗式的视觉自信，无滤镜的社交原生能量，懂文化的构图',
    en: 'Gen Z bold graphic authenticity, unexpected vivid color combinations, digital-native lo-fi aesthetic, meme-adjacent visual confidence, unfiltered social-first energy, culture-aware composition',
  },
  '职场精英': {
    zh: '高端专业的精致美学，高对比、传递自信的构图，高级材质纹理，权威的品牌视觉语言，信任与专业能力的信号',
    en: 'sophisticated premium professional aesthetic, high-contrast confidence-signaling composition, premium material textures, authoritative brand visual language, trust and competence signals',
  },
  '宝妈群体': {
    zh: '温暖亲和、适合家庭的布光，真实可共鸣的日常瞬间，安全与呵护的视觉信号，柔和自然的有机配色，真挚的情感连接与温度',
    en: 'warm approachable family-friendly lighting, authentic relatable everyday moments, safety and nurture visual signals, soft natural organic palette, genuine emotional connection and warmth',
  },
  '潮流人群': {
    zh: '极度当下的街头潮流美学，紧扣文化时刻的取景，适合博主二次传播的构图，大胆宣言式的视觉语言，圈层认同的设计符号',
    en: 'hyper-current streetwear aesthetic, trend-forward cultural moment framing, influencer-ready composition, bold statement visual language, community-signaling design codes',
  },
}

// ── Mood / emotional arc ────────────────────────────────────────────────────
// `en` mirrors MOOD_PROMPTS in workflow.ts exactly.
export const MOOD_PROMPTS_I18N: Record<Mood, LangText> = {
  '憧憬': {
    zh: '向往感的生活方式升级，柔和电影感的焦外景深，黄金时刻的暖意，梦境般的氛围薄雾，激发欲望的情感视觉叙事，温柔的憧憬',
    en: 'aspirational lifestyle elevation, soft cinematic bokeh depth of field, golden hour warmth, dreamlike atmospheric haze, desire-triggering emotional visual storytelling, gentle aspiration',
  },
  '活力': {
    zh: '充满能量的动感斜线构图，鲜艳饱和的高对比配色，动态模糊的点缀，年轻爆发的能量，向前推进的视觉节奏',
    en: 'energetic dynamic diagonal composition, vivid saturated high-contrast palette, kinetic motion-blur accents, youthful explosive energy, momentum-forward visual pacing',
  },
  '温暖': {
    zh: '温暖金色的私密布光，舒适有机的天然材质纹理，情感共鸣的柔和氛围，浓郁的暗部暖意，居家温馨与归属感的视觉语言',
    en: 'warm golden intimate lighting, cozy organic natural material textures, emotionally resonant soft atmosphere, rich shadow warmth, home-comfort and belonging visual language',
  },
  '奢华': {
    zh: '电影级轻奢杂志布光，高级深色丝绒的浓郁背景配色，金属与玻璃的材质纹理，高定般奢华的构图，专属的欲望触发',
    en: 'cinematic luxury editorial lighting, premium dark velvet rich background palette, metallic and glass material textures, high-fashion opulent composition, exclusive desire triggers',
  },
  '极简': {
    zh: '纯粹禅意的极简构图，最大化的白色负空间，单一主体的孤立呈现，干净的几何视觉克制，无印良品式的精准与静谧',
    en: 'pure Zen minimalist composition, maximum white negative space, single hero element in isolation, clean geometric visual restraint, Muji aesthetic precision and calm',
  },
  '趣味': {
    zh: '俏皮意外的撞色瞬间，奇趣欢乐的构图元素，激发会心一笑的视觉惊喜，轻松的社交原生能量，让人微笑的构图',
    en: 'playful unexpected color pop moments, whimsical joyful compositional elements, fun delight-triggering visual surprises, lighthearted social-native energy, smile-inducing composition',
  },
}

// ── Style aesthetic overlay ─────────────────────────────────────────────────
// `en` mirrors STYLE_PROMPTS in workflow.ts exactly.
export const STYLE_PROMPTS_I18N: Record<StyleTag, LangText> = {
  '商务': {
    zh: '专业商务美学，干净的企业级视觉体系，传递信任的权威配色，专业能力前置的构图',
    en: 'professional business aesthetic, clean corporate visual system, trust-signaling authoritative palette, competence-forward composition',
  },
  '现代': {
    zh: '当代现代主义设计语言，当下的几何版式体系，利落的视觉语言，紧跟潮流的设计符号',
    en: 'contemporary modernist design language, current geometric layout system, sleek visual language, on-trend design codes',
  },
  '简约': {
    zh: '极简本质主义构图，充裕而克制的负空间，克制的配色，平静的视觉层次',
    en: 'minimalist essentialist composition, generous intentional negative space, restrained palette, calm visual hierarchy',
  },
  '可爱': {
    zh: '卡哇伊甜美美学，柔和的马卡龙配色，俏皮的圆角排版区域，可爱的插画点缀元素，欢乐而亲和',
    en: 'kawaii sweet aesthetic, soft pastel color palette, playful rounded typography zones, cute illustrated accent elements, joyful and approachable',
  },
  '科技': {
    zh: '未来科技美学，深色电影感背景基底，霓虹点缀的辉光照明，数字精度的网格，全息 UI 界面元素',
    en: 'futuristic tech aesthetic, dark cinematic background base, neon accent glow lighting, digital precision grid, holographic UI interface elements',
  },
  '复古': {
    zh: '复古怀旧美学，温暖的胶片颗粒纹理，复古衬线排版区域，怀旧的色彩调性暖意，岁月的质感与包浆',
    en: 'vintage retro aesthetic, warm film grain texture, retro serif typography zones, nostalgic color grading warmth, aged character and patina',
  },
  '时尚': {
    zh: '高定杂志大片构图，大胆高对比的戏剧化取景，秀场与设计师品牌的视觉语言，前卫的构图自信',
    en: 'high-fashion editorial composition, bold high-contrast dramatic framing, runway and designer brand visual language, avant-garde compositional confidence',
  },
  '动感': {
    zh: '动感能量构图，斜向运动线条，速度模糊元素，有冲击力的标题排版，高能量的强势节奏',
    en: 'dynamic kinetic energy composition, diagonal motion lines, speed blur elements, bold impact typography, high-energy aggressive pacing',
  },
  '西式': {
    zh: '欧美轻奢传承美学，古典的比例与平衡，高端欧洲品牌的视觉语言，隽永优雅的克制',
    en: 'Western luxury heritage aesthetic, classical proportion and balance, premium European brand visual language, timeless elegant restraint',
  },
  'pop': {
    zh: '波普艺术图形的极繁主义，大胆的原色平涂配色，高对比的半调网点图形，安迪·沃霍尔式的视觉冲击',
    en: 'pop art graphic maximalism, bold primary flat color palette, high-contrast halftone graphic, Andy Warhol-influenced visual punch',
  },
}

// ── Ratio-aware composition planning ────────────────────────────────────────
// `en` mirrors RATIO_COMPOSITIONS in workflow.ts exactly.
export const RATIO_COMPOSITIONS_I18N: Record<string, LangText> = {
  '9:16': {
    zh: '面向移动端 Stories 与 Reels 的竖屏满版构图，主体锚定在画面上三分之一并留出呼吸空间，下四分之一预留给 CTA 与文字叠加',
    en: 'vertical full-bleed composition for mobile Stories and Reels, subject anchored in upper visual third with breathing room, lower quarter reserved for CTA and text overlay',
  },
  '1:1': {
    zh: '居中方形构图，负空间对称均衡，产品作为焦点主体居中于黄金比例，信息流优化的稳定取景',
    en: 'centered square composition with symmetrically balanced negative space, product as focal hero centered in golden ratio, feed-optimized stable framing',
  },
  '4:5': {
    zh: '竖版杂志格式，主体上方留有充裕的画面头部空间，Instagram 信息流最优比例，杂志大片式的版式呼吸感',
    en: 'portrait editorial format with generous visual headroom above subject, Instagram feed-optimal proportion, editorial magazine-style layout breathing room',
  },
  '16:9': {
    zh: '电影感宽屏横向铺陈，前景—中景—背景的层次纵深叙事，横版优化的商业构图',
    en: 'cinematic widescreen horizontal sweep, environmental storytelling with foreground-midground-background depth layers, landscape-optimized commercial composition',
  },
  '3:4': {
    zh: '为小红书与 Pinterest 滚动优化的竖版生活方式格式，产品融入生活场景并带向往感，停留滚动的竖屏比例',
    en: 'vertical lifestyle portrait format optimized for 小红书 and Pinterest scroll, product in lifestyle context with aspirational integration, vertical-scroll-stopping proportion',
  },
  '4:3': {
    zh: '横向展示格式，均衡的杂志感构图，带场景纵深的产品目录比例',
    en: 'horizontal presentation format, balanced editorial composition, product catalogue proportions with context depth',
  },
  '21:9': {
    zh: '超宽电影遮幅，最大化的视觉戏剧感与纵深，高端品牌片美学，横向史诗级的环境铺陈',
    en: 'ultra-cinematic letterbox, maximum visual drama and depth, premium brand film aesthetic, horizontal epic environment sweep',
  },
}

// ── Universal commercial quality baseline (always appended) ─────────────────
// `en` mirrors COMMERCIAL_BASE in workflow.ts exactly.
export const COMMERCIAL_BASE_I18N: LangText = {
  zh: '专业商业广告摄影，高制作水准的棚拍画质，锐利对焦并带有意图的景深控制，高端产品大片美学，照片级真实的细节渲染',
  en: 'professional commercial advertising photography, high production value studio quality, sharp focus with intentional depth of field, premium product campaign aesthetic, photorealistic detail rendering',
}

// ── Photographer / director references (per style or mood, images) ──────────
// `en` mirrors PHOTOGRAPHER_REFS in workflow.ts exactly. Photographer NAMES are
// proper nouns kept verbatim; the zh side localizes only the descriptive phrasing.
export const PHOTOGRAPHER_REFS_I18N: Partial<Record<StyleTag | Mood, LangText>> = {
  '时尚': {
    zh: 'Carine Roitfeld 的杂志艺术指导，Nick Knight 的高定棚拍布光，Vogue Italia 大片美学',
    en: 'Carine Roitfeld editorial art direction, Nick Knight high-fashion studio lighting, Vogue Italia spread aesthetic',
  },
  '复古': {
    zh: 'Nan Goldin 的私密纪实凝视，William Eggleston 的冷面色彩饱和，COLORS 杂志的原生编辑感',
    en: 'Nan Goldin intimate documentary gaze, William Eggleston deadpan color saturation, COLORS Magazine raw editorial',
  },
  '奢华': {
    zh: 'Tim Walker 的超现实奢华布景，Mario Testino 的向往感暖意，AnOther 杂志的高端编辑感',
    en: 'Tim Walker surrealist luxury staging, Mario Testino aspirational warmth, AnOther Magazine premium editorial',
  },
  '简约': {
    zh: 'Juergen Teller 的原生平光美学，System 杂志的极简编辑感，Wolfgang Tillmans 的静谧客观',
    en: 'Juergen Teller raw flat-light aesthetic, System Magazine minimalist editorial, Wolfgang Tillmans quiet objectivity',
  },
  '可爱': {
    zh: '北欧童书插画的感性，Comme des Garçons 俏皮的大片能量，温暖的民间手作美学',
    en: 'Scandinavian children\'s book illustration sensibility, Comme des Garçons playful campaign energy, warm folk-art craft aesthetic',
  },
  '科技': {
    zh: 'Wired 杂志的科技编辑指导，Philip-Lorca diCorcia 的硬光闪光精度，干净的广告大片视觉语言',
    en: 'Wired Magazine tech editorial direction, Philip-Lorca diCorcia harsh strobe precision, clean advertising campaign visual language',
  },
  'pop': {
    zh: 'David LaChapelle 的极繁波普指导，i-D 杂志的图形编辑能量，安迪·沃霍尔式的视觉自信',
    en: 'David LaChapelle maximalist pop direction, i-D Magazine graphic editorial energy, Andy Warhol-adjacent visual confidence',
  },
  '西式': {
    zh: 'Herb Ritts 的古典加州光线，Irving Penn 的静物精度，Vogue Paris 的传承编辑感',
    en: 'Herb Ritts classical California light, Irving Penn still-life precision, Vogue Paris heritage editorial',
  },
  '憧憬': {
    zh: 'Petra Collins 柔焦的女性幻想感，Harley Weir 朦胧的氛围私密，梦境般的大片',
    en: 'Petra Collins soft-focus feminine reverie, Harley Weir hazy atmospheric intimacy, dreamy editorial campaign',
  },
  '温暖': {
    zh: 'Rineke Dijkstra 真挚的纪实暖意，Jamie Hawkesworth 的英国乡野光线，Apartamento 私密的家居编辑感',
    en: 'Rineke Dijkstra honest documentary warmth, Jamie Hawkesworth rural English light, Apartamento intimate domestic editorial',
  },
  '活力': {
    zh: 'Terry Richardson 高能量的闪光，i-D 杂志年轻的能量，Purple 杂志原生的生命力',
    en: 'Terry Richardson high-energy flash, i-D Magazine youthful energy, Purple Magazine raw vitality',
  },
  '极简': {
    zh: 'Wolfgang Tillmans 的静谧客观，System 杂志的克制，Takashi Homma 冷面的郊区光线',
    en: 'Wolfgang Tillmans quiet objectivity, System Magazine restraint, Takashi Homma deadpan suburban light',
  },
  '趣味': {
    zh: 'Toilet Paper 杂志荒诞的幽默，Viviane Sassen 俏皮的色彩，Ren Hang 原生欢乐的坦诚',
    en: 'Toilet Paper Magazine absurdist humor, Viviane Sassen playful color, Ren Hang raw joyful candor',
  },
}

// ── Camera + film stock specs (per style, images) ───────────────────────────
// `en` mirrors CAMERA_SPECS in workflow.ts exactly. Gear model names kept verbatim.
export const CAMERA_SPECS_I18N: Partial<Record<StyleTag, LangText>> = {
  '时尚': {
    zh: '哈苏 Hasselblad X2D 中画幅拍摄，80mm 人像镜头，富士 Pro 400H 胶片模拟，柔和棚灯从机位左侧打来',
    en: 'shot on Hasselblad X2D medium format, 80mm portrait lens, Fuji Pro 400H film emulation, soft studio strobe from camera-left',
  },
  '复古': {
    zh: '35mm 佳能 AE-1 胶片机拍摄，50mm 标准镜头，柯达 Portra 400 增感一档，真实胶片颗粒，温暖琥珀色科学',
    en: 'shot on 35mm Canon AE-1, 50mm standard lens, Kodak Portra 400 pushed one stop, authentic film grain, warm amber color science',
  },
  '商务': {
    zh: '飞思 Phase One IQ4 150MP 拍摄，110mm 长焦镜头，大画幅精度，硬侧光从左上方打来，深暗部补光',
    en: 'shot on Phase One IQ4 150MP, 110mm telephoto lens, large format precision, hard side-light from upper-left, deep shadow fill',
  },
  '科技': {
    zh: '索尼 Sony A7R V 拍摄，24mm 超锐建筑镜头，临床级数字清晰度，零颗粒，冷调日光平衡棚灯',
    en: 'shot on Sony A7R V, 24mm ultra-sharp architectural lens, clinical digital clarity, zero grain, cooled daylight-balanced studio strobe',
  },
  '简约': {
    zh: '徕卡 Leica Q3 拍摄，28mm f/1.7，柔和的阴天自然光，极少阴影，富士 Acros 风格的影调克制',
    en: 'shot on Leica Q3, 28mm f/1.7, soft overcast natural light, minimal shadow, Fuji Acros-inspired tonal restraint',
  },
  '动感': {
    zh: '佳能 Canon R3 拍摄，70-200mm 长焦，1/2000s 凝固快门，正面直闪硬光，高对比 JPG 渲染',
    en: 'shot on Canon R3, 70-200mm telephoto, 1/2000s freeze shutter, hard direct flash from camera-front, high-contrast JPG rendering',
  },
  '可爱': {
    zh: '索尼 Sony ZV-E10 拍摄，35mm f/1.8，柔光罩顶光，暖白平衡，柔和的肤质光线',
    en: 'shot on Sony ZV-E10, 35mm f/1.8, soft beauty dish overhead, warm white balance, gentle skin-smoothing light quality',
  },
  '西式': {
    zh: '玛米亚 Mamiya RZ67 中画幅拍摄，110mm 镜头，柯达 Ektar 100 饱和色彩，柔和的北向窗光漫射',
    en: 'shot on Mamiya RZ67 medium format, 110mm lens, Kodak Ektar 100 saturated color, soft north-light window diffusion',
  },
  'pop': {
    zh: '佳能 Canon 1DX 拍摄，50mm f/1.2，同轴环形闪光灯，纯白纸背景，过饱和鲜艳 JPEG 渲染',
    en: 'shot on Canon 1DX, 50mm f/1.2, ring flash on-axis, pure white paper backdrop, oversaturated vivid JPEG rendering',
  },
}

// ── Director / DOP references for video ─────────────────────────────────────
// `en` mirrors VIDEO_DIRECTOR_REFS in workflow.ts exactly. Director/film names verbatim.
export const VIDEO_DIRECTOR_REFS_I18N: Partial<Record<Deliverable | StyleTag | Mood, LangText>> = {
  '种草视频': {
    zh: 'iPhone 电影模式的 UGC 能量，Bo Burnham《Inside》一镜到底的私密感，Euphoria 时代的抓拍暖意，社交原生的纪实手持',
    en: 'iPhone Cinematic Mode UGC energy, Bo Burnham Inside one-take intimacy, Euphoria-era candid warmth, social-native documentary handheld',
  },
  '品牌宣传': {
    zh: 'Roger Deakins 精准的取景，Emmanuel Lubezki 流动自然的光线，王家卫色彩浓郁的慢电影，克制的长镜头节奏',
    en: 'Roger Deakins precision framing, Emmanuel Lubezki flowing naturalistic light, Wong Kar-wai color-saturated slow cinema, controlled long-take pacing',
  },
  '主图视频': {
    zh: 'Philip Bloom 的商业产品摄影，干净的棚灯控制，浅景深的产品独立呈现，从容的揭示节奏',
    en: 'Philip Bloom commercial product cinematography, clean studio strobe control, shallow depth-of-field product isolation, deliberate reveal pacing',
  },
  '科技': {
    zh: '《机械姬》临床的冷峻精度，《银翼杀手2049》深焦氛围薄雾（Roger Deakins），霓虹点缀的明暗对照',
    en: 'Ex Machina clinical cold precision, Blade Runner 2049 deep-focus atmospheric haze (Roger Deakins), neon-accent chiaroscuro',
  },
  '时尚': {
    zh: 'Bruno Delbonnel 去饱和的色彩科学，韦斯·安德森式缓慢的对称推镜，柔和色调中点缀一抹饱和色',
    en: 'Bruno Delbonnel desaturated color science, slow Wes Anderson symmetrical zoom, muted palette punctuated by one saturated accent',
  },
  '复古': {
    zh: 'Gordon Willis 暗部主导的低调布光，温暖的钨丝胶片（柯达 5207），Super 8 颗粒纹理，私密的纪实手持',
    en: 'Gordon Willis shadow-dominant low-key, warm tungsten film stock (Kodak 5207), Super 8 grain texture, intimate handheld documentary',
  },
  '奢华': {
    zh: 'Luca Guadagnino 感官的慢电影，Emmanuel Lubezki 魔幻时刻的自然主义，长镜头下材质的触感特写',
    en: 'Luca Guadagnino sensory slow cinema, Emmanuel Lubezki magic-hour naturalism, tactile material close-ups with long takes',
  },
  '活力': {
    zh: '动感的急速变焦能量，鲜艳过饱和的色彩，快速的手持切换，高速升格的高潮瞬间',
    en: 'kinetic crash-zoom energy, vivid oversaturated color, fast handheld alternation, high-speed slow-motion peak moments',
  },
}
