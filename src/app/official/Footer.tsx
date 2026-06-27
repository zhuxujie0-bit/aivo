"use client";
import { useState } from "react";
import { EngintelLogo } from "./LogoMark";
import { AnchorLink } from "./OfficialClient";
import type { SiteContent } from "@/lib/site-content";

// 官网共享页脚（首页与「关于我们」页复用）。链接规则见 FooterLinkEl。
export function OfficialFooter({ footer }: { footer: SiteContent["footer"] }) {
  const [contactOpen, setContactOpen] = useState(false);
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
                    <FooterLinkEl link={l} onContact={() => setContactOpen(true)} />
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
      {contactOpen && <ContactModal onClose={() => setContactOpen(false)} />}
    </footer>
  );
}

function ContactModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "rgba(11,18,32,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center",
        backdropFilter: "blur(6px)",
        animation: "qrFade 0.18s ease",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#fff", borderRadius: 20, padding: "32px 28px 24px",
          width: 300, textAlign: "center", position: "relative",
          boxShadow: "0 24px 64px rgba(11,18,32,0.20)",
          animation: "qrPop 0.22s cubic-bezier(0.22,1,0.36,1)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="关闭"
          style={{
            position: "absolute", top: 12, right: 14,
            border: "none", background: "none", cursor: "pointer",
            fontSize: 22, color: "#aaa", lineHeight: 1, padding: "2px 6px",
          }}
        >×</button>
        <h3 style={{ fontSize: 17, fontWeight: 700, color: "#0b1220", marginBottom: 18, letterSpacing: 0.1 }}>联系我们</h3>
        <img
          src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/solutions/qywx.jpg"
          alt="企业微信二维码"
          style={{
            width: "70%", aspectRatio: "1", objectFit: "cover",
            borderRadius: 12, display: "block", margin: "0 auto 16px",
            border: "1px solid rgba(14,22,38,0.08)",
          }}
        />
        <p style={{ fontSize: 13, color: "#67738a", lineHeight: 1.7 }}>扫描二维码，添加企业微信，</p>
      </div>
    </div>
  );
}

// 页脚链接：contact-modal 触发弹窗；http(s)/mailto 外链与站内绝对路径用 <a> 直接跳；
// 其余（裸 id）当首页锚点用 AnchorLink 平滑滚动。
function FooterLinkEl({
  link,
  onContact,
}: {
  link: { label: string; target: string };
  onContact: () => void;
}) {
  if (link.target === "contact-modal") {
    return (
      <a role="button" style={{ cursor: "pointer" }} onClick={onContact}>
        {link.label}
      </a>
    );
  }
  if (/^(https?:|mailto:|\/)/i.test(link.target)) {
    const external = link.target.startsWith("http");
    return (
      <a
        href={link.target}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
      >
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
