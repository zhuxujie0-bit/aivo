"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp, themeStyles } from "./shared/SectionContainer";
import { CASE_STUDIES, CaseStudy, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";

const THEME = "light" as const;

export function CaseStudies() {
  const t = themeStyles[THEME];
  return (
    <SectionContainer id="cases" theme={THEME} style={{ background: "#f4f4f7" }}>
      <SectionHeading
        theme={THEME}
        eyebrow={COPY.cases.eyebrow}
        title={COPY.cases.title}
        sub={COPY.cases.sub}
      />

      <div style={{ display: "grid", gap: 18 }}>
        {CASE_STUDIES.map((c, i) => (
          <FadeUp key={c.number} delay={i * 0.08}>
            <CaseCard study={c} fg={t.text} fgMuted={t.textMuted} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function CaseCard({
  study,
  fg,
  fgMuted,
}: {
  study: CaseStudy;
  fg: string;
  fgMuted: string;
}) {
  return (
    <motion.article
      whileHover={{ borderColor: "rgba(var(--et-accent-rgb),0.32)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        position: "relative",
        padding: "clamp(28px, 4vw, 44px)",
        borderRadius: 22,
        background: "#ffffff",
        border: "1px solid rgba(10,10,20,0.06)",
        overflow: "hidden",
        boxShadow: "0 1px 2px rgba(10,10,20,0.04), 0 12px 32px rgba(10,10,20,0.04)",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(circle at 95% 0%, rgba(var(--et-accent-rgb),0.08) 0%, transparent 50%)",
          pointerEvents: "none",
        }}
      />

      <div
        style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr)", gap: 28 }}
        className="case-grid"
      >
        <div>
          <div
            style={{
              fontSize: "clamp(56px, 9vw, 110px)",
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "rgba(var(--et-accent-rgb),0.10)",
              marginBottom: 12,
            }}
          >
            {study.number}
          </div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: 2,
              color: tokens.purple,
              marginBottom: 8,
            }}
          >
            行业 · 场景
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: fg, lineHeight: 1.4 }}>{study.vertical}</div>
        </div>

        <div style={{ display: "grid", gap: 22 }}>
          <Field label="挑战" body={study.challenge} fg={fg} fgMuted={fgMuted} />
          <Field label="方案" body={study.solution} fg={fg} fgMuted={fgMuted} />
          <div>
            <FieldLabel>结果</FieldLabel>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              {study.results.map((r) => (
                <li
                  key={r}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    fontSize: 14,
                    color: fg,
                    fontWeight: 500,
                    lineHeight: 1.55,
                  }}
                >
                  <span
                    style={{
                      marginTop: 6,
                      flexShrink: 0,
                      width: 5,
                      height: 5,
                      borderRadius: "50%",
                      background: tokens.purple,
                    }}
                  />
                  {r}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 720px) {
          .case-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </motion.article>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: 2,
        color: tokens.purple,
        marginBottom: 8,
      }}
    >
      {children}
    </div>
  );
}

function Field({ label, body, fgMuted }: { label: string; body: string; fg: string; fgMuted: string }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <p style={{ fontSize: 15, lineHeight: 1.7, color: fgMuted, margin: 0 }}>{body}</p>
    </div>
  );
}
