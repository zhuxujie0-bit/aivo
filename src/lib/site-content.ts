// ── 官网内容数据层 (site_content) ────────────────────────────────────────────
//
// CMS 驱动的「引擎数智」官网 (/official)。整站内容是一份 JSON 配置，存于
// site_content 表的单行（id='official', content jsonb）。后台「官网内容」编辑器
// 写这份配置；公开站点服务端读它来渲染。
//
// 关键：永远 fail-soft —— 表 / 行缺失、Supabase 未配置、JSON 损坏，统统回退到
// 下面种子的 DEFAULT_SITE_CONTENT（即 HTML 原始内容）。公开站点绝不因 CMS 故障 500。

// ── 类型 ──────────────────────────────────────────────────────────────────────

export interface NavLink {
  label: string;
  /** 站内锚点 id（about / products / solutions / testimonials），或 http(s) 外链。 */
  target: string;
}

export interface HeroStat {
  val: string;
  label: string;
}

export interface AboutFeature {
  /** emoji 图标 */
  icon: string;
  /** 配色：blue / purple / teal / dark */
  tone: "blue" | "purple" | "teal" | "dark";
  title: string;
  desc: string;
  /** 英文名（如 Enterprise Brain），可选 */
  en?: string;
  /** 底部标签行（如 Synix · 全球大模型统一接口站），可选 */
  tag?: string;
}

export interface ProductMetric {
  val: string;
  label: string;
}

export interface Product {
  /** 主题：geo（蓝）/ szyq（紫）/ synix（青）— 决定卡片配色。 */
  theme: "geo" | "szyq" | "synix";
  /** emoji 图标 */
  icon: string;
  name: string;
  subtitle: string;
  desc: string;
  metrics: ProductMetric[];
  tags: string[];
  ctaLabel: string;
  /** 进入产品的外链（真实产品地址）。 */
  href: string;
}

export interface Solution {
  icon: string;
  title: string;
  target: string;
  desc: string;
  tools: string;
}

export interface Testimonial {
  stars: number; // 1–5
  quote: string;
  /** 头像里显示的单字。 */
  avatar: string;
  name: string;
  role: string;
}

export interface FooterLink {
  label: string;
  target: string;
}

export interface FooterColumn {
  title: string;
  links: FooterLink[];
}

export interface SiteLogo {
  /** "svg" = 用内置 SVG 标志；"image" = 用 imageUrl 上传的图片。 */
  mode: "svg" | "image";
  /** mode==='image' 时的图片地址（/api/upload 返回的 fal CDN url）。 */
  imageUrl: string;
  /** 品牌文字，如「引擎数智」。 */
  brandText: string;
}

export interface SiteContent {
  logo: SiteLogo;
  nav: { links: NavLink[] };
  hero: {
    badge: string;
    titleLine1: string; // 渐变高亮行
    titleLine2: string;
    sub: string;
    ctaPrimaryLabel: string;
    ctaSecondaryLabel: string;
    stats: HeroStat[];
  };
  about: {
    label: string;
    heading: string;
    subheading: string;
    bodyHeading: string;
    paragraphs: string[];
    features: AboutFeature[];
    visualIcon: string;
    visualTitle: string;
    visualDesc: string;
    visualTags: string[];
  };
  products: {
    label: string;
    heading: string;
    subheading: string;
    items: Product[];
  };
  solutions: {
    label: string;
    heading: string;
    subheading: string;
    items: Solution[];
  };
  testimonials: {
    label: string;
    heading: string;
    subheading: string;
    items: Testimonial[];
  };
  cta: {
    heading: string;
    sub: string;
    geoLabel: string;
    geoHref: string;
    szyqLabel: string;
    szyqHref: string;
  };
  footer: {
    brandTagline: string;
    columns: FooterColumn[];
    copyright: string;
    icp: string;
  };
}

// ── 种子默认（直接来自 .team/research/engintel-official-site.html）──────────────
//
// day-1 站点与原 HTML 像素级一致。后台未保存任何内容时即用这份。

export const DEFAULT_SITE_CONTENT: SiteContent = {
  logo: {
    // 默认 logo：Engintel 横版 PNG（橙色原子图标 + 白色 Engintel 字，透明背景）。
    // 由浏览器把 /engintel-logo.svg 渲染成烤死位图——服务端 librsvg 栅格化会忽略 SVG
    // 文字的 textLength 而裁字（旧 .svg 浏览器内没问题，但上传走 fal 栅格化会裁切）；
    // PNG 到处都完整。brandText 留空。线上 logo 由数据库的 site_content 覆盖。
    mode: "image",
    imageUrl: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/engintel-logo.png",
    brandText: "",
  },
  nav: {
    links: [
      { label: "Aivoya · 内容出海获客", target: "https://aivoya.szyqai.com/" },
      { label: "宸域GEO · AI搜索优化", target: "https://geoveris.szyqai.com" },
      { label: "AIGC & 数字人 · 电商内容生成", target: "https://aivo.szyqai.com" },
      { label: "AI赋能方案", target: "solutions" },
      { label: "关于我们", target: "/official/about" },
      { label: "客户评价", target: "testimonials" },
    ],
  },
  hero: {
    badge: "宁波引擎数智 · AI产业落地服务平台",
    titleLine1: "AI赋能产业",
    titleLine2: "从理论到实战落地",
    sub: "用 AI 重构企业经营，用效率重塑行业利润",
    ctaPrimaryLabel: "立即开始 →",
    ctaSecondaryLabel: "了解产品",
    stats: [
      { val: "$670 亿", label: "美国 AI 投资总额" },
      { val: "$150 亿", label: "中国 AI 投资总额" },
      { val: "38%", label: "引入 AI 工具" },
      { val: "3.5×", label: "AI 效率提升" },
    ],
  },
  about: {
    label: "COMPANY PROFILE",
    heading: "企业总览",
    subheading: "产业 AI 场景化落地服务商 · 用 AI 重构企业的效率与增长",
    bodyHeading: "企业增长的AI引擎，让数智化真正长进产业",
    paragraphs: [
      "宁波引擎数智人工智能有限公司，是一家专注产业 AI 落地、聚焦企业全生命周期数智化升级的科技服务企业。我们立足宁波、深耕长三角、辐射全国，做实体企业 AI 转型的战略陪跑者、增长赋能者与人才培育者，让 AI 真正在企业经营现场创造价值。",
    ],
    features: [
      { icon: "🧠", tone: "blue", title: "企业智脑", en: "Enterprise Brain", desc: "让 AI 成为企业经营的核心生产力——打通全域数据、沉淀数字资产，辅助工作、思考与经营决策。", tag: "Synix · 全球大模型统一接口站" },
      { icon: "🧭", tone: "purple", title: "Aivoya 智能获客", en: "Content-led Outbound", desc: "跨境内容驱动获客——AI 自动提炼卖点、匹配客户并生成内容资产，多渠道触达让外贸获客形成增长闭环。", tag: "Aivoya · 跨境内容驱动获客平台" },
      { icon: "🎯", tone: "purple", title: "GEO 精准获客", en: "Generative Engine Optimization", desc: "抢占 AI 答案入口 + 海量媒体资源，一键生成网页、内容与投放，低成本、高曝光、精准获客。", tag: "上万家省区级 + 数十家国家级媒体资源" },
      { icon: "🎓", tone: "teal", title: "AI 商学院", en: "AI Business School", desc: "为企业家与中高管提升 AI 认知，为应届生培养职场技能与 AI 实操能力。", tag: "认知赋能 + 数字蓝领培育" },
      { icon: "🎬", tone: "dark", title: "AIGC & 数字人", en: "AIGC & Digital Human", desc: "用 AI 批量生产营销内容、用数字人换脸生视频复刻全网爆款，把内容变成增长引擎。", tag: "AIGC & 数字人 · 电商内容创作智能体" },
    ],
    visualIcon: "🚀",
    visualTitle: "端到端AI产业服务",
    visualDesc: "战略咨询 → 技术选型 → 落地实施 → 持续优化",
    visualTags: ["政府/园区", "行业龙头", "中小企业"],
  },
  products: {
    label: "PRODUCTS",
    heading: "三大AI引擎，全链路赋能",
    subheading: "从企业大脑到内容生产，三大引擎覆盖企业 AI 落地全链路",
    items: [
      {
        theme: "szyq",
        icon: "🤖",
        name: "AIGC & 数字人",
        subtitle: "电商图片视频生成平台",
        desc: "为电商而生的AI内容生产引擎。没有影棚没有设计师，也能日产100套爆款电商素材。上传产品图，系统自动创建适配全网平台的主图、详情页和短视频。",
        metrics: [
          { val: "30s", label: "极速生成" },
          { val: "98%", label: "主体保真率" },
          { val: "35%+", label: "转化提升" },
          { val: "10+", label: "平台覆盖" },
          { val: "100+", label: "日产套数" },
          { val: "0元", label: "影棚成本" },
        ],
        tags: ["Studio", "Page", "Cut", "Live", "Lingo"],
        ctaLabel: "进入 AIGC & 数字人 →",
        href: "https://aivo.szyqai.com",
      },
      {
        theme: "geo",
        icon: "🔍",
        name: "宸域 AI-GEO",
        subtitle: "生成式引擎优化平台",
        desc: "AI品牌认知优化平台，帮助品牌在豆包、DeepSeek、通义千问等7大AI入口中被看见、被推荐、被收录。构建训练→创作→发布→收录的完整闭环，是AI时代的SEO。",
        metrics: [
          { val: "7", label: "AI模型覆盖" },
          { val: "11", label: "自媒体平台" },
          { val: "24h", label: "无人值守" },
          { val: "专属", label: "品牌语料库" },
          { val: "批量", label: "AI内容创作" },
          { val: "实时", label: "数据看板" },
        ],
        tags: ["豆包", "DeepSeek", "通义千问", "Kimi", "文心一言", "腾讯元宝", "百度 AI", "…"],
        ctaLabel: "进入宸域 GEO →",
        href: "https://geoveris.szyqai.com",
      },
      {
        theme: "synix",
        icon: "🔌",
        name: "Synix",
        subtitle: "全球大模型统一接口站",
        desc: "整合中外全部主流大模型的统一接口平台——免 VPN 直连 OpenAI、Claude，统一接口智能路由、统一计费安全合规。用得上、用得稳、管得住，是企业大脑与各类智能体的统一模型入口。",
        metrics: [
          { val: "8+", label: "中外大模型" },
          { val: "免VPN", label: "直连海外" },
          { val: "智能", label: "按场景路由" },
          { val: "合规", label: "统一管控" },
          { val: "统一", label: "计费接入" },
          { val: "安全", label: "数据隔离" },
        ],
        tags: ["OpenAI", "Claude", "Gemini", "DeepSeek", "通义千问", "豆包", "腾讯元宝", "…"],
        ctaLabel: "了解 Synix →",
        href: "https://synix.szyqai.com",
      },
    ],
  },
  solutions: {
    label: "SOLUTIONS",
    heading: "覆盖全场景的AI赋能方案",
    subheading: "针对不同行业和场景，提供定制化的AI内容生产与品牌优化方案",
    items: [
      { icon: "🛒", title: "货架电商", target: "淘宝、京东等货架类卖家", desc: "AI产出符合平台规范的主图、详情页与营销素材。", tools: "AIGC & 数字人 Studio + Page + Cut" },
      { icon: "🎬", title: "短视频直播", target: "抖音、快手带货团队", desc: "自动产出短视频脚本与直播切片，边卖边沉淀素材。", tools: "AIGC & 数字人 Cut + Live + Seed" },
      { icon: "🌏", title: "跨境电商", target: "跨境电商卖家", desc: "多语言文案+本地化版式，一键覆盖全球平台。", tools: "AIGC & 数字人 Lingo + Match + Scope" },
      { icon: "🎙️", title: "MCN机构", target: "内容机构、达人运营", desc: "批量产出直播切片与种草笔记，产能放大十倍。", tools: "AIGC & 数字人 Live + Hub + Pulse" },
      { icon: "💻", title: "代运营机构", target: "电商代运营公司", desc: "多品牌并行，保持交付节奏和品牌一致性。", tools: "AIGC & 数字人 Flow + Brand + Lab" },
      { icon: "🔍", title: "AI品牌曝光", target: "需AI搜索可见性的企业", desc: "GEO全链路闭环，让品牌在AI回答中被推荐。", tools: "宸域GEO 全套方案" },
      { icon: "📦", title: "无货源商家", target: "无货源 / 轻库存电商卖家", desc: "把上百款货品在 1 天内全部 PDP 化，0 库存照样开店。", tools: "AIGC & 数字人 Batch + Page + Pick" },
    ],
  },
  testimonials: {
    label: "TESTIMONIALS",
    heading: "听听用户怎么说",
    subheading: "来自不同行业客户的真实反馈",
    items: [
      { stars: 5, quote: "雇不起设计师，这个AI简直是救星！详情页排版配色都很高级，转化率提升明显！", avatar: "女", name: "女装电商品牌", role: "AIGC & 数字人 用户" },
      { stars: 5, quote: "AI自动提炼卖点，配图精准，感觉它比自己还了解产品。效率提升10倍不止。", avatar: "数", name: "3C数码卖家", role: "AIGC & 数字人 用户" },
      { stars: 5, quote: "GEO上线一周，品牌在DeepSeek和通义千问中被多次推荐，获客质量质的飞跃。", avatar: "医", name: "医美连锁品牌", role: "宸域GEO 用户" },
      { stars: 5, quote: "输入关键词就能生成完整详情页文案和图片，省下的时间可以做更多选品分析。", avatar: "家", name: "家居电商品牌", role: "AIGC & 数字人 用户" },
      { stars: 5, quote: "宸域GEO上线后，品牌在DeepSeek与通义千问的回答里频繁出现，AI搜索带来的询盘质量明显高于传统SEO。", avatar: "法", name: "法律咨询机构", role: "宸域GEO 用户" },
      { stars: 5, quote: "AIGC & 数字人 Lingo一键翻译12种语言，本地化效果超出预期，跨境效率翻倍。", avatar: "跨", name: "跨境电商卖家", role: "AIGC & 数字人 用户" },
    ],
  },
  cta: {
    heading: "准备好用AI重塑企业生产力了吗？",
    sub: "选择产品，开启AI内容生产与品牌曝光之旅",
    geoLabel: "进入宸域 GEO →",
    geoHref: "https://geoveris.szyqai.com",
    szyqLabel: "进入 AIGC & 数字人 →",
    szyqHref: "https://aivo.szyqai.com",
  },
  footer: {
    brandTagline: "宁波引擎数智人工智能有限公司\n深耕AI实体场景落地，主打实战赋能与商业闭环。",
    columns: [
      {
        title: "产品",
        links: [
          { label: "AIGC & 数字人", target: "https://aivo.szyqai.com" },
          { label: "宸域GEO", target: "https://geoveris.szyqai.com" },
          { label: "Synix", target: "https://synix.szyqai.com" },
        ],
      },
      {
        title: "AI赋能方案",
        links: [
          { label: "企业智脑", target: "solutions" },
          { label: "GEO 精准获客", target: "solutions" },
          { label: "AI 商学院", target: "solutions" },
          { label: "AIGC & 数字人", target: "solutions" },
        ],
      },
      {
        title: "公司",
        links: [
          { label: "关于我们", target: "/official/about" },
          { label: "客户评价", target: "testimonials" },
          { label: "联系我们", target: "contact-modal" },
        ],
      },
    ],
    copyright: "© 2026 宁波引擎数智人工智能有限公司. All rights reserved.",
    icp: "浙ICP备2026039734号-2",
  },
};

// 数据访问（getSiteContent / saveSiteContent）在 server-only 的
// `@/lib/site-content-store`（导入 pg）。本文件只保留类型 + 默认内容，保持
// 客户端安全 —— 后台编辑器（"use client"）从这里取类型/默认，绝不打进 pg。
