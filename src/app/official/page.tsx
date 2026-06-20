import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content-store";
import { OfficialBackdrop, OfficialNav, AnchorLink } from "./OfficialClient";
import { EngintelLogo } from "./LogoMark";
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

export default async function OfficialPage() {
  const c = await getSiteContent();

  return (
    <div className="official-root">
      {/* 字体 Rajdhani 由 site.css 的 @import 加载（仅 /official）；Noto Sans SC 由全局 layout 提供。 */}
      <OfficialBackdrop />

      <OfficialNav brand={<EngintelLogo height={40} />} links={c.nav.links} />

      <main>
        {/* Hero */}
        <section className="hero" id="top">
          {/* Full-bleed background video (brand-safe): sits behind the existing
              dark hero, dimmed + overlaid so the locked palette and text
              contrast are preserved. Copy and glows unchanged. */}
          <div className="hero-bg" aria-hidden="true">
            <video
              className="hero-bg-video"
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260603_132049_036591b8-6e92-4760-b94c-a7ea6eef315c.mp4"
            />
            <div className="hero-bg-tint" />
            <div className="hero-bg-overlay" />
          </div>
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
                {c.hero.titleLine2}
              </h1>
              <p className="hero-sub">{c.hero.sub}</p>
              <div className="hero-ctas">
                <AnchorLink target="products" className="btn btn-primary btn-lg">
                  {c.hero.ctaPrimaryLabel}
                </AnchorLink>
                <AnchorLink target="about" className="btn btn-outline btn-lg">
                  {c.hero.ctaSecondaryLabel}
                </AnchorLink>
              </div>
              <p className="hero-trust">服务于 政府 · 园区 · 行业龙头 · 中小企业</p>
              <div className="hero-stats">
                {c.hero.stats.map((s, i) => (
                  <div className="hero-stat" key={i}>
                    <p className="val">{s.val}</p>
                    <p className="lbl">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <AnchorLink target="about" className="hero-scroll">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="false">
              <title>向下滚动</title>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </AnchorLink>
        </section>

        {/* About */}
        <section className="section" id="about">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.about.label}</p>
              <h2>{c.about.heading}</h2>
              <p>{c.about.subheading}</p>
            </div>
            <div className="about-grid">
              <div className="about-text reveal">
                <h3>{c.about.bodyHeading}</h3>
                {c.about.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                <div className="about-features">
                  {c.about.features.map((f, i) => (
                    <div className="about-feature" key={i}>
                      <div className={`icon ${f.tone}`}>
                        <OfficialIcon glyph={f.icon} size={20} />
                      </div>
                      <div>
                        <h4>{f.title}</h4>
                        <p>{f.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="about-visual reveal">
                <div className="about-orb about-orb-1" />
                <div className="about-orb about-orb-2" />
                <div className="about-center">
                  <div className="big-icon" style={{ display: "flex", justifyContent: "center" }}>
                    <OfficialIcon glyph={c.about.visualIcon} size={52} />
                  </div>
                  <h3>{c.about.visualTitle}</h3>
                  <p className="about-center-desc">{c.about.visualDesc}</p>
                  <div className="tags" style={{ justifyContent: "center", marginTop: 16 }}>
                    {c.about.visualTags.map((t, i) => (
                      <span className={`tag ${["blue", "purple", "teal"][i % 3]}`} key={i}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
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
                      <OfficialIcon glyph={p.icon} size={24} />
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
            <div className="solutions-grid reveal">
              {c.solutions.items.map((s, i) => (
                <div className="solution-card" key={i}>
                  <div className="s-icon">
                    <OfficialIcon glyph={s.icon} size={32} />
                  </div>
                  <h4>{s.title}</h4>
                  <p className="target">{s.target}</p>
                  <p>{s.desc}</p>
                  <p className="tools">{s.tools}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section className="section" id="testimonials">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">{c.testimonials.label}</p>
              <h2>{c.testimonials.heading}</h2>
              <p>{c.testimonials.subheading}</p>
            </div>
            <div className="testimonials-grid reveal">
              {c.testimonials.items.map((t, i) => (
                <div className="testi-card" key={i}>
                  <p className="stars">{stars(t.stars)}</p>
                  <p className="quote">&ldquo;{t.quote}&rdquo;</p>
                  <div className="author">
                    <div className="avatar">
                      <img src={`/avatars/avatar-${(i % 6) + 1}.jpg`} alt={t.name} loading="lazy" />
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

        {/* CTA */}
        <section className="cta-section">
          <div className="container reveal">
            <h2>{c.cta.heading}</h2>
            <p>{c.cta.sub}</p>
            <div className="cta-actions">
              <a className="btn btn-geo btn-lg" href={c.cta.geoHref} target="_blank" rel="noopener noreferrer">
                {c.cta.geoLabel}
              </a>
              <a className="btn btn-szyq btn-lg" href={c.cta.szyqHref} target="_blank" rel="noopener noreferrer">
                {c.cta.szyqLabel}
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer>
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand">
              <a className="nav-logo" style={{ fontSize: 17 }}>
                <EngintelLogo height={34} />
              </a>
              <p>{c.footer.brandTagline}</p>
            </div>
            {c.footer.columns.map((col, i) => (
              <div key={i}>
                <p className="footer-col-title">{col.title}</p>
                <ul className="footer-links">
                  {col.links.map((l, j) => (
                    <li key={j}>
                      <FooterLinkEl link={l} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="footer-bottom">
            <span>{c.footer.copyright}</span>
            <span>{c.footer.icp}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

// 页脚链接：http(s)/mailto 外链与站内绝对路径（如 /chenyu-geo.html）都用 <a> 直接跳；
// 其余（裸 id）才当站内锚点用 AnchorLink 平滑滚动。
function FooterLinkEl({ link }: { link: { label: string; target: string } }) {
  if (/^(https?:|mailto:|\/)/i.test(link.target)) {
    const external = link.target.startsWith("http");
    return (
      <a href={link.target} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
        {link.label}
      </a>
    );
  }
  return (
    <AnchorLink target={link.target} className="">
      {link.label}
    </AnchorLink>
  );
}
