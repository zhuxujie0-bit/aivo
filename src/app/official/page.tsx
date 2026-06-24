import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content-store";
import { OfficialBackdrop, OfficialNav, AnchorLink, OfficialAbout, CountUpStat, SolutionImage, OfficialContactCTA } from "./OfficialClient";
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

export default async function OfficialPage() {
  const c = await getSiteContent();

  return (
    // data-theme="light" pins the official site to the light palette even when a
    // logged-in app user's global theme is dark (the /agent app defaults dark).
    <div className="official-root" data-theme="light">
      {/* 字体 Inter 由 site.css 的 @import 加载（仅 /official）；Noto Sans SC 由全局 layout 提供。 */}
      {/* 浅色等距「AI 电路世界」Canvas + 细网格 + 柔光 + 滚动揭示观察器。 */}
      <OfficialBackdrop />

      {/* eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图 */}
      <OfficialNav
        brand={<img src="/solutions/logo.jpg" alt="引擎数智" className="nav-logo-img" />}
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
                <p>让 AI 真正进入企业经营现场，助力中国企业完成智能化转型与全球化增长。</p>
                <p>成为中国企业 AI 化转型的首选经营伙伴，助力更多中国企业赢得全球市场话语权。</p>
              </div>
              <div className="hero-ctas">
                <AnchorLink target="products" className="btn btn-primary btn-lg btn-arrow">
                  {c.hero.ctaSecondaryLabel}
                </AnchorLink>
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
              {c.products.items.map((p, i) => (
                <a
                  className={`product-entry-card ${p.theme}`}
                  key={i}
                  href={p.href || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: "none", color: "inherit", display: "block" }}
                >
                  <div className="card-logo">
                    <div className="card-logo-icon">
                      {p.theme === "szyq" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图
                        <img src="/solutions/AIVO_logo.jpg" alt={p.name} className="card-logo-img" />
                      ) : p.theme === "geo" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图
                        <img src="/solutions/GEO_logo.jpg" alt={p.name} className="card-logo-img" />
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
                    {p.tags.map((t, j) => (
                      <span className="card-tag" key={j}>
                        {t}
                      </span>
                    ))}
                  </div>
                  <span className="card-btn">{p.ctaLabel}</span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Solutions */}
        <section className="section" id="solutions">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.solutions.label}</p>
              <h2>{c.solutions.heading}</h2>
              <p>{c.solutions.subheading}</p>
            </div>
            <div className="solutions-grid reveal-mask">
              {c.solutions.items.map((s, i) => (
                <article className="solution-card" key={i}>
                  {/* 满铺图片层（实拍图直接替换占位）；缺图降级为蓝/紫渐变，无 icon。 */}
                  <SolutionImage index={i} tone={i % 2 ? "purple" : "blue"} label={s.title} />
                  {/* 左上角分类胶囊 = 标题 */}
                  <span className="solution-tag">{s.title}</span>
                  {/* 底部叠放：人群 + 描述 + 工具组合 */}
                  <div className="solution-overlay">
                    <p className="solution-target">{s.target}</p>
                    <h4 className="solution-headline">{s.desc}</h4>
                    {s.tools ? <p className="solution-tools">{s.tools}</p> : null}
                  </div>
                </article>
              ))}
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
                        src={`/avatars/avatar-${(i % c.testimonials.items.length % 6) + 1}.jpg`}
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
