import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content-store";
import { OfficialBackdrop, OfficialNav, OfficialProductCTA, OfficialAbout, CountUpStat, SolutionImage, OfficialContactCTA } from "./OfficialClient";
import { OfficialFooter } from "./Footer";
import { OfficialIcon } from "./Icon";
import "./site.css";

// CMS 驱动的「引擎数智」母公司官网。服务端读 site_content 配置（fail-soft 到种子默认）
// 并渲染。这是新增公开路由，不替换现有 `/` landing。

export const metadata: Metadata = {
  title: "宁波引擎数智人工智能有限公司 — AI产业落地服务平台",
  description:
    "深耕AI实体场景落地，为政府、园区、行业龙头与中小企业提供从战略咨询、技术选型到落地实施的端到端AI服务。两大核心产品覆盖内容生产与品牌曝光全链路。",
};

// 始终动态渲染，使后台保存后下次访问即生效（不静态缓存）。
export const dynamic = "force-dynamic";

const stars = (n: number) => "★".repeat(Math.max(0, Math.min(5, Math.round(n))));

// 在标题中给某个关键词套上「蓝紫渐变玻璃质感 + 流光变色」处理（去掉旧的下划线设计）。
// 仅做展示层包裹——逐字保留原文，命中不到关键词时原样返回，绝不改动任何文案。
function glassKeyword(text: string, keyword: string) {
  const idx = text.indexOf(keyword);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="hl-glass">{keyword}</span>
      {text.slice(idx + keyword.length)}
    </>
  );
}

// 同上，但可同时高亮多个关键词（如 hero 副标题里的「AI」「效率」）。命中不到则原样返回。
function glassKeywords(text: string, keywords: string[]) {
  const ks = keywords.filter((k) => text.includes(k));
  if (!ks.length) return text;
  const re = new RegExp(`(${ks.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text.split(re).map((p, i) => (ks.includes(p) ? <span key={i} className="hl-glass">{p}</span> : p));
}

// AI 模型品牌图标（public/brands/*.svg，来自 iconfont）。文字标签 → 真实 logo。
// 想换某个图标：替换对应 public/brands/<file> 即可，无需改代码。
const BRAND_ICONS: Record<string, string> = {
  OpenAI: "openai.svg",
  Claude: "claude.svg",
  Gemini: "gemini.svg",
  DeepSeek: "deepseek.svg",
  通义千问: "qwen.svg",
  豆包: "doubao.jpg",
  Kimi: "kimi.svg",
  文心一言: "ernie.svg",
  腾讯元宝: "yuanbao.svg",
  "百度 AI": "baidu.svg",
};

// 仅在 /official 首页展示，避免共享的 CMS 产品数据影响 /official/about 页面。
const aivoyaProduct = {
  theme: "aivoya",
  icon: "",
  name: "Aivoya",
  subtitle: "跨境内容驱动获客平台",
  desc: "从产品资料到多渠道触达，AI 自动提炼卖点、匹配客户并生成内容资产，让外贸获客形成增长闭环。",
  metrics: [
    { val: "AI卖点", label: "智能提炼" },
    { val: "线索池", label: "精准筛选" },
    { val: "多渠道", label: "内容生成" },
    { val: "Email", label: "自动触达" },
    { val: "WhatsApp", label: "即时跟进" },
    { val: "复盘", label: "持续优化" },
  ],
  tags: ["Content", "Leads", "Email", "LinkedIn"],
  ctaLabel: "进入 Aivoya ↗",
  href: "https://aivoya.szyqai.com",
};

export default async function OfficialPage() {
  const c = await getSiteContent();
  const productEntries = [aivoyaProduct, ...c.products.items];

  return (
    // data-theme="light" pins the official site to the light palette even when a
    // logged-in app user's global theme is dark (the /agent app defaults dark).
    <div className="official-root" data-theme="light">
      {/* 字体 Inter 由 site.css 的 @import 加载（仅 /official）；Noto Sans SC 由全局 layout 提供。 */}
      {/* 浅色等距「AI 电路世界」Canvas + 细网格 + 柔光 + 滚动揭示观察器。 */}
      <OfficialBackdrop />

      {/* eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图 */}
      <OfficialNav
        brand={<img src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/logo.jpg" alt="引擎数智" className="nav-logo-img" />}
        links={c.nav.links}
      />

      <main>
        {/* Hero */}
        <section className="hero" id="top">
          <div className="hero-glow hero-glow-1" />
          <div className="hero-glow hero-glow-2" />
          <div className="container">
            <div className="hero-content reveal">
              <div className="hero-badge">
                <span className="hero-badge-dot" />
                {c.hero.badge}
              </div>
              <h1>
                <span>{c.hero.titleLine1}</span>
                <br />
                {glassKeyword(c.hero.titleLine2, "实战落地")}
              </h1>
              <p className="hero-sub">{glassKeywords(c.hero.sub, ["AI", "效率"])}</p>
              {/* 企业使命 / 愿景：居中、各自一行不换行 */}
              <div className="hero-lines">
                <p>让 AI 真正进入企业经营现场，助力企业完成智能化转型与全球化增长。</p>
                <p>成为企业 AI 化转型的首选经营伙伴，助力更多企业赢得全球市场话语权。</p>
              </div>
              <div className="hero-ctas">
                <OfficialProductCTA label={c.hero.ctaSecondaryLabel} />
              </div>
              <div className="hero-stats">
                {c.hero.stats.map((s, i) => (
                  <div className="hero-stat" key={i}>
                    <CountUpStat value={s.val} />
                    <p className="lbl">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="bounce-arrow" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </div>
        </section>

        {/* About */}
        <section className="section" id="about">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.about.label}</p>
              <h2>{c.about.heading}</h2>
              <p>{c.about.subheading}</p>
            </div>
            {/* 标题 + 正文段落整宽置顶。 */}
            <div className="about-intro reveal">
              <h3>{c.about.bodyHeading}</h3>
              {c.about.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {/* 左侧 01–04 步骤 + 右侧联动的堆叠景深图片栈（鼠标移到步骤即把对应图动到最前）。 */}
            <OfficialAbout steps={c.about.features} />
          </div>
        </section>

        {/* Products */}
        <section className="section" id="products">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.products.label}</p>
              <h2>{c.products.heading}</h2>
              <p>{c.products.subheading}</p>
            </div>
            <div className="product-cards-grid reveal">
              {productEntries.map((p, i) => (
                <a
                  className={`product-entry-card ${p.theme}`}
                  key={i}
                  href={p.href || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: "none", color: "inherit" }}
                >
                  <div className="card-logo">
                    <div className="card-logo-icon">
                      {p.theme === "aivoya" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 用户提供的静态品牌图
                        <img src="/solutions/aivoya-compass-logo.png" alt="Aivoya" className="card-logo-img" />
                      ) : p.theme === "szyq" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图
                        <img src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/AIVO_logo.jpg" alt={p.name} className="card-logo-img" />
                      ) : p.theme === "geo" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图
                        <img src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/GEO_logo.jpg" alt={p.name} className="card-logo-img" />
                      ) : p.theme === "synix" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图
                        <img src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/synix/synix-symbol.svg" alt={p.name} className="card-logo-img" />
                      ) : (
                        <OfficialIcon glyph={p.icon} size={24} />
                      )}
                    </div>
                    <div>
                      <h3>{p.name}</h3>
                      <div className="card-subtitle">{p.subtitle}</div>
                    </div>
                  </div>
                  <p className="card-desc">{p.desc}</p>
                  <div className="card-metrics">
                    {p.metrics.map((m, j) => (
                      <div className="card-metric" key={j}>
                        <p className="val">{m.val}</p>
                        <p className="lbl">{m.label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="card-tags">
                    {p.tags.map((t, j) => {
                      const icon = BRAND_ICONS[t];
                      return icon ? (
                        <span className="brand-chip" key={j} title={t}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图标 */}
                          <img src={`https://engintel-assets.oss-cn-beijing.aliyuncs.com/brands/${icon}`} alt={t} />
                        </span>
                      ) : (
                        <span className="card-tag" key={j}>
                          {t}
                        </span>
                      );
                    })}
                  </div>
                  <span className="card-btn">{p.ctaLabel}</span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Solutions —— 四大业务详解（图文混排，内容据企业简介 v7 P13–23） */}
        <section className="section" id="solutions">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.solutions.label}</p>
              <h2>{c.solutions.heading}</h2>
              <p>{c.solutions.subheading}</p>
            </div>
            <div className="seg-list reveal">
              {/* 01 企业智脑 —— 左文右图 */}
              <div className="seg-block media-right">
                <div className="seg-body">
                  <div className="seg-head" id="sol-1">
                    <span className="seg-num blue">01</span>
                    <div className="seg-titles"><h3>企业智脑</h3><span className="seg-en">Enterprise Brain · 让 AI 成为企业经营的核心生产力</span></div>
                  </div>
                  <p className="seg-lead">为企业做 AI 现状诊断，打通全域数据、梳理沉淀知识库，按业态与职能搭建专属智能体——把零散数据与老师傅经验，转化为可复用、可增值的数字资产与企业级智能体。数据本地、模型线上，零 GPU 投入，安全合规。</p>
                  <div className="seg-col"><h4>三步落地</h4><p>① 数据接入与盘点（打通 ERP / MES / CRM）→ ② 沉淀企业知识库 → ③ 按场景搭专属智能体，越用越厚。</p></div>
                  <div className="seg-industry">
                    <div className="seg-industry-col">
                      <div className="seg-industry-hdr seg-hdr-blue">第二产业 · 制造 / 工业</div>
                      <ul className="seg-industry-list">
                        <li><strong>智能生产与调机会诊</strong><span>打通 MES / ERP / 模具档案，智能排产、设备运维与「调机会诊」工艺推理。</span></li>
                        <li><strong>智能质检</strong><span>AI 视觉全检替代人工抽检，错漏率降低约 90%。</span></li>
                        <li><strong>工艺知识库与数据沉淀</strong><span>Text2SQL / 混合检索 / GraphRAG，写回闭环、经验留企。</span></li>
                        <li><strong>设备预测性维护</strong><span>实时监测 + 故障预警，显著减少非计划停机。</span></li>
                        <li><strong>供应链与采购智能化</strong><span>AI 需求预测、库存优化、供应商风险预警与智能比价。</span></li>
                      </ul>
                    </div>
                    <div className="seg-industry-col">
                      <div className="seg-industry-hdr seg-hdr-dark">第三产业 · 商贸 / 服务</div>
                      <ul className="seg-industry-list">
                        <li><strong>商管 · 物业 · 集团企业大脑</strong><span>语音生成标准工单、跨业态数据中台、智能客服与经营分析。</span></li>
                        <li><strong>酒店 · 文旅 · 智慧服务大脑</strong><span>「总控—中台—业务」三级架构，落地经营、营销、客房与运维智能体。</span></li>
                        <li><strong>外贸 · 电商 · AI 获客与客服</strong><span>多语言客服 24h 响应、智能询盘分析、GEO 精准获客。</span></li>
                        <li><strong>零售 · 商贸 · 智能营销与会员</strong><span>内容批量生产、私域会员分层、智能营销与舆情监测。</span></li>
                      </ul>
                    </div>
                  </div>
                  <div className="seg-stats"><span><b>+200%</b> 经营决策效率</span><span><b>−70%</b> 报表汇总耗时</span><span><b>0→1</b> 核心数字资产</span></div>
                </div>
                <div className="seg-media">
                  <article className="solution-card">
                    <SolutionImage index={7} tone="blue" label="企业智脑落地场景" />
                    <span className="solution-tag">企业智脑</span>
                    <div className="solution-overlay">
                      <p className="solution-target">分产业 · 典型落地场景</p>
                      <h4 className="solution-headline">制造 × 商贸，按场景搭建专属智能体</h4>
                    </div>
                  </article>
                </div>
              </div>

              {/* 02 Aivoya —— 左图 + 右文（与 01 企业智脑同款：双列能力卡 + 底部数据条）*/}
              <div className="seg-block media">
                <div className="seg-media">
                  <article className="solution-card">
                    <SolutionImage index={0} src="/solutions/aivoya-growth-dashboard.png" tone="blue" label="Aivoya 跨境内容驱动获客" />
                    <span className="solution-tag">内容驱动获客</span>
                    <div className="solution-overlay">
                      <h4 className="solution-headline">从内容到客户的跨境增长工作流</h4>
                    </div>
                  </article>
                </div>
                <div className="seg-body">
                  <div className="seg-head" id="sol-2">
                    <span className="seg-num purple">02</span>
                    <div className="seg-titles"><h3>Aivoya 智能获客</h3><span className="seg-en">Content-led Outbound · 跨境内容驱动获客</span></div>
                  </div>
                  <p className="seg-lead">围绕跨境商家的产品资料、AI 卖点、目标客户与多渠道触达，将内容生产与获客节奏沉淀为一套可复用的增长工作流。</p>
                  <div className="seg-col"><h4>增长闭环</h4><p>① AI 提炼产品卖点 → ② 生成多语言内容资产 → ③ 多渠道触达与跟进，越跑越准。</p></div>
                  <div className="seg-industry">
                    <div className="seg-industry-col">
                      <div className="seg-industry-hdr seg-hdr-blue">内容 · 卖点智能生产</div>
                      <ul className="seg-industry-list">
                        <li><strong>AI 卖点提炼</strong><span>上传产品资料，AI 自动提炼核心卖点与差异化表达。</span></li>
                        <li><strong>多语言内容资产</strong><span>一次生成适配全网平台的多语言图文与视频素材。</span></li>
                      </ul>
                    </div>
                    <div className="seg-industry-col">
                      <div className="seg-industry-hdr seg-hdr-dark">触达 · 线索一体管理</div>
                      <ul className="seg-industry-list">
                        <li><strong>线索池精准筛选</strong><span>匹配目标客户画像，沉淀可持续运营的线索池。</span></li>
                        <li><strong>Email / WhatsApp 触达</strong><span>多渠道自动触达与即时跟进，任务一体管理。</span></li>
                      </ul>
                    </div>
                  </div>
                  <div className="seg-stats"><span><b>AI</b> 卖点提炼</span><span><b>多渠道</b> 自动触达</span><span><b>闭环</b> 增长工作流</span></div>
                </div>
              </div>

              {/* 03 GEO —— 左图（solution-6）+ 右文 */}
              <div className="seg-block media">
                <div className="seg-media">
                  <article className="solution-card">
                    <SolutionImage index={5} tone="blue" label={c.solutions.items[5]?.title} />
                    <span className="solution-tag">{c.solutions.items[5]?.title}</span>
                    <div className="solution-overlay">
                      <p className="solution-target">{c.solutions.items[5]?.target}</p>
                      <h4 className="solution-headline">{c.solutions.items[5]?.desc}</h4>
                    </div>
                  </article>
                </div>
                <div className="seg-body">
                  <div className="seg-head" id="sol-3">
                    <span className="seg-num purple">03</span>
                    <div className="seg-titles"><h3>GEO 精准获客</h3><span className="seg-en">Generative Engine Optimization · 抢占 AI 流量新入口</span></div>
                  </div>
                  <p className="seg-lead">独家海量媒体资源 + AI 一键生成投放，是 GEO 获客最核心的壁垒。当用户从「上网搜索」转向「直接问 AI」，让品牌在 AI 答案里被优先识别、引用、推荐。</p>
                  <ul className="seg-ul">
                    <li>抢占 AI 答案入口，让品牌被 AI 优先推荐</li>
                    <li>独家上万家省区级 + 数十家国家级媒体资源</li>
                    <li>AI 一键生成网页、内容并精准投放</li>
                  </ul>
                  <div className="seg-stats"><span><b>上万家</b> 媒体资源</span><span><b>低成本</b> 高曝光</span><span><b>可量化</b> 可复盘</span></div>
                </div>
              </div>

              {/* 04 AI 商学院 —— 左文右图 */}
              <div className="seg-block media-right">
                <div className="seg-body">
                  <div className="seg-head" id="sol-4">
                    <span className="seg-num teal">04</span>
                    <div className="seg-titles"><h3>AI 商学院</h3><span className="seg-en">AI Business School · 拔高视野、培育数字蓝领</span></div>
                  </div>
                  <p className="seg-lead">AI 产业落地，核心在「人」。双轨赋能，覆盖决策层与执行层，补齐产业数智化的人才缺口。浙江大学人工智能团队，构建「平台 + 资质 + 课程」一体化 AI 能力供给。</p>
                  <div className="seg-cols two">
                    <div className="seg-col">
                      <h4>企业家 / 中高层管理者 · AI 视野赋能</h4>
                      <ul className="seg-ul">
                        <li>产业 AI 趋势解读——看懂 AI 如何重塑行业竞争与利润格局</li>
                        <li>企业 AI 转型战略规划——从顶层设计到落地节奏的专属路线图</li>
                        <li>行业 AI 落地案例拆解——拆解同行标杆，少走弯路、快速复制</li>
                        <li>数智化商业模式升级——用 AI 开辟企业第二增长曲线</li>
                        <li>决策层认知校准——破除「太贵·太难·与我无关」的认知误区</li>
                      </ul>
                    </div>
                    <div className="seg-col">
                      <h4>应届毕业生 / 在岗员工 · 数字蓝领培育</h4>
                      <ul className="seg-ul">
                        <li>AI 办公与效率工具实操——文档、表格、汇报全流程效率倍增</li>
                        <li>AI 运营与营销落地——内容生成·私域运营·智能投放实战</li>
                        <li>AI 生产辅助技能——面向制造与一线岗位的 AI 辅助作业</li>
                        <li>AI 内容创作与数字人——图文视频批量产出、数字人短视频实操</li>
                        <li>数字蓝领认证培养——育「懂 AI·会实操·能落地」产业人才</li>
                      </ul>
                    </div>
                  </div>
                  <div className="seg-cert">
                    <p className="seg-cert-banner">浙江大学人工智能团队，构建「平台 + 资质 + 课程」一体化 AI 能力供给</p>
                    <div className="seg-cert-grid">
                      <div className="seg-cert-card">
                        <h5>国内认证</h5>
                        <p>联合浙江大学与中国人工智能学会，开展「人工智能能力等级认证」，权威背书、体系完整。</p>
                      </div>
                      <div className="seg-cert-card">
                        <h5>海外认证</h5>
                        <p>引进 CCAF（Claude Certified AI Foundation）官方授权课程，对接国际前沿的 Claude 实战体系。</p>
                      </div>
                      <div className="seg-cert-card seg-cert-card--highlight">
                        <h5>人工智能创新大赛 · 与浙江大学联合举办</h5>
                        <p>以赛事为载体，集聚本地 AI 产业与人才资源，扩大区域 AI 行业影响力。</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="seg-media seg-media-stack">
                  <article className="solution-card">
                    <SolutionImage index={8} tone="blue" label="面向企业家 / 高管" />
                    <span className="solution-tag">企业家 / 高管</span>
                    <div className="solution-overlay">
                      <h4 className="solution-headline">面向企业家 / 高管 · AI 视野赋能</h4>
                    </div>
                  </article>
                  <article className="solution-card">
                    <SolutionImage index={9} tone="purple" label="面向员工 / 应届生" />
                    <span className="solution-tag">数字蓝领</span>
                    <div className="solution-overlay">
                      <h4 className="solution-headline">面向员工 / 应届生 · 数字蓝领培育</h4>
                    </div>
                  </article>
                </div>
              </div>

              {/* 05 AIGC & 数字人 —— 图片 3×2 */}
              <div className="seg-block">
                <div className="seg-head" id="sol-5">
                  <span className="seg-num dark">05</span>
                  <div className="seg-titles"><h3>AIGC &amp; 数字人</h3><span className="seg-en">AIGC &amp; Digital Human · 内容即流量，数字人即产能</span></div>
                </div>
                <p className="seg-lead">一句话、一张图批量产出图、视频与口播；数字人换脸生视频，全网爆款一键复刻；多平台一键适配，内容产能规模化。核心产品 AIGC & 数字人 电商内容创作智能体。</p>
                <div className="seg-img-grid reveal-mask">
                  {[0, 1, 2, 3, 4, 6].map((i) => {
                    const s = c.solutions.items[i];
                    return (
                      <article className="solution-card" key={i}>
                        <SolutionImage index={i} tone={i % 2 ? "purple" : "blue"} label={s?.title} />
                        <span className="solution-tag">{s?.title}</span>
                        <div className="solution-overlay">
                          <p className="solution-target">{s?.target}</p>
                          <h4 className="solution-headline">{s?.desc}</h4>
                          {s?.tools ? <p className="solution-tools">{s.tools}</p> : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
                <div className="seg-stats"><span><b>↑8×</b> 内容产能</span><span><b>−90%</b> 单条耗时</span><span><b>分钟级</b> 复刻爆款</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* Testimonials —— 全宽流式滚动跑马灯（items 复制一份实现无缝循环；hover 暂停）。 */}
        <section className="section" id="testimonials">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.testimonials.label}</p>
              <h2>{c.testimonials.heading}</h2>
              <p>{c.testimonials.subheading}</p>
            </div>
          </div>
          {/* 不挂 .reveal —— 评价内容始终可见，绝不因滚动观察器未触发而整块消失。 */}
          <div className="testi-marquee" aria-label={c.testimonials.heading}>
            <div className="testi-track">
              {[...c.testimonials.items, ...c.testimonials.items].map((t, i) => (
                <div
                  className="testi-card"
                  key={i}
                  aria-hidden={i >= c.testimonials.items.length}
                >
                  <p className="stars">{stars(t.stars)}</p>
                  <p className="quote">&ldquo;{t.quote}&rdquo;</p>
                  <div className="author">
                    <div className="avatar">
                      <img
                        src={`https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/avatar-${(i % c.testimonials.items.length % 6) + 1}.jpg`}
                        alt={t.name}
                        loading="lazy"
                      />
                    </div>
                    <div>
                      <p className="name">{t.name}</p>
                      <p className="role">{t.role}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA —— 现在，只有两种企业（观望者 vs 行动者）+ 多账号二维码 */}
        <section className="cta-section">
          <div className="container reveal">
            <div className="twotypes">
              <p className="tt-label">TWO TYPES OF ENTERPRISES</p>
              <h2>现在，只有两种企业</h2>
              <p className="tt-sub">今天的选择，决定 3 年后的位置</p>
              <div className="tt-grid">
                <div className="tt-card watch">
                  <h3>观望者</h3>
                  <ul>
                    <li>认为 AI 是大公司的游戏，跟自己无关</li>
                    <li>等别人先试，确认有效再跟进</li>
                    <li>担心投入成本，持续观望</li>
                    <li>3 年后被迫转型，但成本翻倍</li>
                    <li>错过最低价格进入 AI 的窗口期</li>
                  </ul>
                </div>
                <div className="tt-vs">VS</div>
                <div className="tt-card act">
                  <h3>行动者</h3>
                  <ul>
                    <li>今天找到 1 个 AI 切入场景，开始试点</li>
                    <li>用小成本验证，快速迭代复制</li>
                    <li>AI 先行建立效率优势，压低对手利润空间</li>
                    <li>成为宁波行业的 AI 标杆，吸引更好客户</li>
                    <li>享受先发 3-5 年的竞争红利期</li>
                  </ul>
                </div>
              </div>
              <p className="tt-foot">你属于哪种？ —— 引擎数智，陪你找到第一个 AI 切入点，赢在 AI 起点</p>
            </div>
            <OfficialContactCTA />
          </div>
        </section>
      </main>

      {/* Footer（共享组件，与「关于我们」页复用） */}
      <OfficialFooter footer={c.footer} />
    </div>
  );
}
