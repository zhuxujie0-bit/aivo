"use client";

import Link from "next/link";
import { tokens, containerMax } from "./shared/tokens";
import { COPY } from "./shared/data";

type FooterLink = { label: string; href: string };

export function Footer() {
  const cols = COPY.footer.cols;
  return (
    <footer
      style={{
        background: tokens.bgDeeper,
        borderTop: `1px solid ${tokens.border}`,
        padding: "72px 24px 40px",
      }}
    >
      <div style={{ maxWidth: containerMax, margin: "0 auto" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.4fr repeat(4, 1fr)",
            gap: 32,
            paddingBottom: 40,
            borderBottom: `1px solid ${tokens.border}`,
          }}
          className="footer-grid"
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="aivo-mark"
                src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/brand/aivo-mark.png"
                alt="AIVO"
                width={28}
                height={32}
                draggable={false}
                style={{ display: "block", height: 32, width: "auto" }}
              />
              <span style={{ fontSize: 17, fontWeight: 700, color: tokens.text, letterSpacing: "-0.01em" }}>
                AIVO
              </span>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: tokens.textSubtle, margin: 0, maxWidth: 280 }}>
              {COPY.footer.tagline}
            </p>
          </div>

          <FooterCol title={cols.products.title} links={cols.products.links} />
          <FooterCol title={cols.company.title} links={cols.company.links} />
          <FooterCol title={cols.resources.title} links={cols.resources.links} />
          <FooterCol title={cols.legal.title} links={cols.legal.links} />
        </div>

        <div
          style={{
            paddingTop: 24,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 12,
            color: tokens.textFaint,
            flexWrap: "wrap",
            gap: 14,
          }}
        >
          <div>© {new Date().getFullYear()} AIVO. 保留所有权利。</div>
          <div style={{ display: "flex", gap: 18 }}>
            <span>{COPY.footer.locale}</span>
            <span>{COPY.footer.offices}</span>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .footer-grid { grid-template-columns: 1fr 1fr !important; }
        }
        @media (max-width: 520px) {
          .footer-grid { grid-template-columns: 1fr !important; gap: 24px !important; }
          .enterprise-footer-link { padding: 6px 0 !important; min-height: 32px !important; line-height: 1.5 !important; }
        }
      `}</style>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: readonly FooterLink[] }) {
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: 1.5,
          color: tokens.textSubtle,
          marginBottom: 14,
        }}
      >
        {title}
      </div>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
        {links.map((l) => (
          <li key={l.href + l.label}>
            <Link
              href={l.href}
              className="enterprise-footer-link"
              style={{ fontSize: 13.5, color: tokens.textMuted, textDecoration: "none", transition: "color 0.2s", display: "inline-block" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = tokens.text)}
              onMouseLeave={(e) => (e.currentTarget.style.color = tokens.textMuted)}
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
