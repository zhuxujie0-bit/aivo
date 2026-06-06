"use client";

import { tokens, containerMax } from "./shared/tokens";

export function Footer() {
  return (
    <footer
      style={{
        background: tokens.bgDeeper,
        borderTop: "1px solid rgba(255,255,255,0.06)",
        padding: "56px 24px 36px",
      }}
    >
      <div style={{ maxWidth: containerMax, margin: "0 auto" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.4fr repeat(4, 1fr)",
            gap: 32,
            paddingBottom: 36,
            borderBottom: "1px solid rgba(255,255,255,0.06)",
          }}
          className="footer-grid"
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: tokens.purpleGradient,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff">
                  <path d="M12 2L2 7v10l10 5 10-5V7L12 2z" />
                </svg>
              </div>
              <span style={{ fontSize: 17, fontWeight: 700, color: tokens.text, letterSpacing: "-0.01em" }}>
                SZYQ AI
              </span>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: tokens.textSubtle, margin: 0, maxWidth: 280 }}>
              Enterprise AI systems that replace manual work. Built for Fortune 500 teams.
            </p>
          </div>

          <FooterCol title="Solutions" links={["AI Agents", "Workflow Automation", "Knowledge Intelligence", "AI Integration", "AI Consulting"]} />
          <FooterCol title="Company" links={["About", "Careers", "Press", "Contact"]} />
          <FooterCol title="Resources" links={["Case Studies", "Insights", "Security", "Status"]} />
          <FooterCol title="Legal" links={["Terms", "Privacy", "Compliance"]} />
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
          <div>© {new Date().getFullYear()} SZYQ AI. All rights reserved.</div>
          <div style={{ display: "flex", gap: 18 }}>
            <span>EN / 中文</span>
            <span>San Francisco · Singapore · 杭州</span>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .footer-grid { grid-template-columns: 1fr 1fr !important; }
        }
        @media (max-width: 520px) {
          .footer-grid { grid-template-columns: 1fr !important; gap: 24px !important; }
        }
      `}</style>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: string[] }) {
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: 1.5,
          color: tokens.textSubtle,
          marginBottom: 14,
          textTransform: "uppercase",
        }}
      >
        {title}
      </div>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
        {links.map((l) => (
          <li key={l}>
            <a
              href="#"
              style={{ fontSize: 13.5, color: tokens.textMuted, textDecoration: "none", transition: "color 0.2s" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = tokens.text)}
              onMouseLeave={(e) => (e.currentTarget.style.color = tokens.textMuted)}
            >
              {l}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
