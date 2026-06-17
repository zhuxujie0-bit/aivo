import { getPool } from "@/lib/pg";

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
}

export interface ProductMetric {
  val: string;
  label: string;
}

export interface Product {
  /** 主题：geo（蓝）/ szyq（紫）— 决定卡片配色。 */
  theme: "geo" | "szyq";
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
    mode: "svg",
    imageUrl: "",
    brandText: "引擎数智",
  },
  nav: {
    links: [
      { label: "关于我们", target: "about" },
      { label: "宸域GEO · AI搜索优化", target: "products" },
      { label: "SZYQ AI · 电商内容生成", target: "products" },
      { label: "解决方案", target: "solutions" },
      { label: "客户评价", target: "testimonials" },
    ],
  },
  hero: {
    badge: "宁波引擎数智 · AI产业落地服务平台",
    titleLine1: "AI赋能产业",
    titleLine2: "从理论到实战落地",
    sub: "深耕AI实体场景落地，为政府、园区、行业龙头与中小企业提供从战略咨询、技术选型到落地实施的端到端AI服务。两大核心产品覆盖内容生产与品牌曝光全链路。",
    ctaPrimaryLabel: "立即开始 →",
    ctaSecondaryLabel: "了解产品",
    stats: [
      { val: "30s", label: "极速生成" },
      { val: "98%", label: "主体保真率" },
      { val: "7", label: "AI模型覆盖" },
      { val: "10+", label: "电商平台" },
    ],
  },
  about: {
    label: "ABOUT US",
    heading: "宁波引擎数智人工智能有限公司",
    subheading: "摒弃纯概念营销，主打实战赋能、产业赋能、商业闭环落地",
    bodyHeading: "AI技术从理论走向产业实用",
    paragraphs: [
      "依托海外公司布局、国际生态资源与本地产业纵深，致力于成为宁波本土标杆型AI产业服务平台。",
      "为政府、园区、行业龙头与中小企业提供端到端服务，聚焦人工智能技术的商业闭环落地。",
    ],
    features: [
      { icon: "🎯", tone: "blue", title: "实战赋能", desc: "落地可执行的AI方案" },
      { icon: "🏭", tone: "purple", title: "产业赋能", desc: "深耕实体场景应用" },
      { icon: "🔄", tone: "teal", title: "商业闭环", desc: "从投入到产出可量化" },
      { icon: "🌐", tone: "dark", title: "国际布局", desc: "海外资源+本地纵深" },
    ],
    visualIcon: "🚀",
    visualTitle: "端到端AI产业服务",
    visualDesc: "战略咨询 → 技术选型 → 落地实施 → 持续优化",
    visualTags: ["政府/园区", "行业龙头", "中小企业"],
  },
  products: {
    label: "PRODUCTS",
    heading: "两大AI引擎，全链路赋能",
    subheading: "覆盖从AI内容生产到品牌曝光优化的完整解决方案",
    items: [
      {
        theme: "szyq",
        icon: "🤖",
        name: "SZYQ AI",
        subtitle: "电商图片视频生成平台",
        desc: "为电商而生的AI内容生产引擎。没有影棚没有设计师，也能日产100套爆款电商素材。上传产品图，系统自动创建适配全网平台的主图、详情页和短视频。",
        metrics: [
          { val: "30s", label: "极速生成" },
          { val: "98%", label: "主体保真率" },
          { val: "35%+", label: "转化提升" },
          { val: "10+", label: "平台覆盖" },
        ],
        tags: ["Studio", "Page", "Cut", "Live", "Lingo"],
        ctaLabel: "进入 SZYQ AI →",
        href: "https://engintel.szyqai.com",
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
          { val: "6h", label: "轮询周期" },
          { val: "24h", label: "无人值守" },
        ],
        tags: ["豆包", "DeepSeek", "通义千问", "Kimi", "文心一言"],
        ctaLabel: "进入宸域 GEO →",
        href: "https://www.geo.yntianyun.com/",
      },
    ],
  },
  solutions: {
    label: "SOLUTIONS",
    heading: "覆盖全场景的AI赋能方案",
    subheading: "针对不同行业和场景，提供定制化的AI内容生产与品牌优化方案",
    items: [
      { icon: "🛒", title: "货架电商", target: "淘宝、京东等货架类卖家", desc: "AI产出符合平台规范的主图、详情页与营销素材。", tools: "SZYQ Studio + Page + Cut" },
      { icon: "🎬", title: "短视频直播", target: "抖音、快手带货团队", desc: "自动产出短视频脚本与直播切片，边卖边沉淀素材。", tools: "SZYQ Cut + Live + Seed" },
      { icon: "🌏", title: "跨境电商", target: "跨境电商卖家", desc: "多语言文案+本地化版式，一键覆盖全球平台。", tools: "SZYQ Lingo + Match + Scope" },
      { icon: "🎙️", title: "MCN机构", target: "内容机构、达人运营", desc: "批量产出直播切片与种草笔记，产能放大十倍。", tools: "SZYQ Live + Hub + Pulse" },
      { icon: "💻", title: "代运营机构", target: "电商代运营公司", desc: "多品牌并行，保持交付节奏和品牌一致性。", tools: "SZYQ Flow + Brand + Lab" },
      { icon: "🔍", title: "AI品牌曝光", target: "需AI搜索可见性的企业", desc: "GEO全链路闭环，让品牌在AI回答中被推荐。", tools: "宸域GEO 全套方案" },
    ],
  },
  testimonials: {
    label: "TESTIMONIALS",
    heading: "听听用户怎么说",
    subheading: "来自不同行业客户的真实反馈",
    items: [
      { stars: 5, quote: "雇不起设计师，这个AI简直是救星！详情页排版配色都很高级，转化率提升明显！", avatar: "女", name: "女装电商品牌", role: "SZYQ AI 用户" },
      { stars: 5, quote: "AI自动提炼卖点，配图精准，感觉它比自己还了解产品。效率提升10倍不止。", avatar: "数", name: "3C数码卖家", role: "SZYQ AI 用户" },
      { stars: 5, quote: "GEO上线一周，品牌在DeepSeek和通义千问中被多次推荐，获客质量质的飞跃。", avatar: "医", name: "医美连锁品牌", role: "宸域GEO 用户" },
      { stars: 5, quote: "输入关键词就能生成完整详情页文案和图片，省下的时间可以做更多选品分析。", avatar: "家", name: "家居电商品牌", role: "SZYQ AI 用户" },
      { stars: 5, quote: "天云系统让品牌在AI搜索里的排名稳步提升，GEO确实是下一代SEO。", avatar: "法", name: "法律咨询机构", role: "宸域GEO 用户" },
      { stars: 5, quote: "SZYQ Lingo一键翻译12种语言，本地化效果超出预期，跨境效率翻倍。", avatar: "跨", name: "跨境电商卖家", role: "SZYQ AI 用户" },
    ],
  },
  cta: {
    heading: "准备好用AI重塑企业生产力了吗？",
    sub: "选择产品，开启AI内容生产与品牌曝光之旅",
    geoLabel: "进入宸域 GEO →",
    geoHref: "https://www.geo.yntianyun.com/",
    szyqLabel: "进入 SZYQ AI →",
    szyqHref: "https://engintel.szyqai.com",
  },
  footer: {
    brandTagline: "宁波引擎数智人工智能有限公司\n深耕AI实体场景落地，主打实战赋能与商业闭环。",
    columns: [
      {
        title: "产品",
        links: [
          { label: "SZYQ AI", target: "https://engintel.szyqai.com" },
          { label: "宸域GEO", target: "https://www.geo.yntianyun.com/" },
          { label: "GEO 商家端", target: "https://console.geo.yntianyun.com/" },
        ],
      },
      {
        title: "解决方案",
        links: [
          { label: "货架电商", target: "solutions" },
          { label: "短视频直播", target: "solutions" },
          { label: "跨境电商", target: "solutions" },
          { label: "AI品牌曝光", target: "solutions" },
        ],
      },
      {
        title: "公司",
        links: [
          { label: "关于我们", target: "about" },
          { label: "客户评价", target: "testimonials" },
          { label: "联系我们", target: "mailto:contact@yqsz.ai" },
        ],
      },
    ],
    copyright: "© 2026 宁波引擎数智人工智能有限公司. All rights reserved.",
    icp: "浙ICP备XXXXXXXX号",
  },
};

// ── 数据访问 ──────────────────────────────────────────────────────────────────

const ROW_ID = "official";
const SELECT = "id, content, updated_at";

/**
 * 读取官网配置。表/行缺失或任何错误 → 返回种子默认（never throws）。
 * 公开站点 (/official) 与公开 GET /api/site-content 都走这里。
 */
export async function getSiteContent(): Promise<SiteContent> {
  const pool = getPool();
  if (!pool) return DEFAULT_SITE_CONTENT;
  try {
    const { rows } = await pool.query(
      `SELECT ${SELECT} FROM site_content WHERE id = $1`,
      [ROW_ID],
    );
    // node-postgres parses jsonb → already a JS object (no JSON.parse needed).
    const raw = (rows[0] as { content?: unknown } | undefined)?.content;
    if (!raw || typeof raw !== "object") return DEFAULT_SITE_CONTENT;
    // 与默认浅合并，保证后台旧配置缺新字段时不报错（新增 section 自动用默认）。
    return mergeWithDefaults(raw as Partial<SiteContent>);
  } catch (err) {
    console.error("[site-content] read threw, using defaults:", String(err));
    return DEFAULT_SITE_CONTENT;
  }
}

/**
 * 覆盖式保存整份配置（后台 PUT 用）。upsert 单行。返回是否成功。
 * 不做深度校验（编辑器只发结构化对象），但保证 content 是普通对象。
 */
export async function saveSiteContent(content: SiteContent): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    // jsonb param: stringify so PG casts text → jsonb (node-postgres would
    // otherwise mis-serialize a top-level object). updated_at = now() server-side.
    await pool.query(
      `INSERT INTO site_content (id, content, updated_at)
         VALUES ($1, $2::jsonb, now())
       ON CONFLICT (id) DO UPDATE
         SET content = EXCLUDED.content, updated_at = now()`,
      [ROW_ID, JSON.stringify(content)],
    );
    return true;
  } catch (err) {
    console.error("[site-content] save failed:", String(err));
    return false;
  }
}

/**
 * 顶层逐 section 合并默认值：保存的配置缺哪个 section / 顶层 key，就用默认补上。
 * 仅做一层（section 级）合并 —— 足够覆盖「代码新增了 section、DB 里还是旧配置」。
 */
function mergeWithDefaults(saved: Partial<SiteContent>): SiteContent {
  const out = { ...DEFAULT_SITE_CONTENT } as SiteContent;
  const sink = out as unknown as Record<string, unknown>;
  (Object.keys(DEFAULT_SITE_CONTENT) as (keyof SiteContent)[]).forEach((k) => {
    const v = saved[k];
    if (v !== undefined && v !== null) {
      // 直接采用保存值（已是完整 section 对象 / 数组）。
      sink[k as string] = v;
    }
  });
  return out;
}
