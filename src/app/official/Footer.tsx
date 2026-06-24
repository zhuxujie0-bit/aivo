import { EngintelLogo } from "./LogoMark";
import { AnchorLink } from "./OfficialClient";
import type { SiteContent } from "@/lib/site-content";

// 官网共享页脚（首页与「关于我们」页复用）。链接规则见 FooterLinkEl。
export function OfficialFooter({ footer }: { footer: SiteContent["footer"] }) {
  return (
    <footer>
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <a className="nav-logo" style={{ fontSize: 17 }}>
              <EngintelLogo height={34} />
            </a>
            <p>{footer.brandTagline}</p>
          </div>
          {footer.columns.map((col, i) => (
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
          <span>{footer.copyright}</span>
          <span>{footer.icp}</span>
        </div>
      </div>
    </footer>
  );
}

// 页脚链接：http(s)/mailto 外链与站内绝对路径（如 /official/about、/chenyu-geo.html）都用 <a>
// 直接跳；其余（裸 id）才当首页锚点用 AnchorLink 平滑滚动。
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
