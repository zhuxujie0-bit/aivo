"use client";

import { motion } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { CASE_STUDIES, CaseStudy } from "./shared/data";
import { tokens } from "./shared/tokens";

export function CaseStudies() {
  return (
    <SectionContainer id="cases">
      <SectionHeading
        eyebrow="Case Studies"
        title="Work that ships, with results that hold up."
        sub="Selected engagements from the past 18 months. Names redacted; outcomes verified."
      />

      <div style={{ display: "grid", gap: 18 }}>
        {CASE_STUDIES.map((c, i) => (
          <FadeUp key={c.number} delay={i * 0.08}>
            <CaseCard study={c} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function CaseCard({ study }: { study: CaseStudy }) {
  return (
    <motion.article
      whileHover={{ borderColor: "rgba(107,78,255,0.32)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        position: "relative",
        padding: "clamp(28px, 4vw, 44px)",
        borderRadius: 22,
        background: "linear-gradient(180deg, rgba(26,26,46,0.65), rgba(16,16,32,0.65))",
        border: "1px solid rgba(255,255,255,0.06)",
        overflow: "hidden",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 90% 0%, rgba(107,78,255,0.10) 0%, transparent 50%)",
          pointerEvents: "none",
        }}
      />

      <div style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr)", gap: 28 }} className="case-grid">
        <div>
          <div
            style={{
              fontSize: "clamp(56px, 9vw, 110px)",
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              color: "rgba(255,255,255,0.06)",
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
              color: tokens.purpleSoft,
              marginBottom: 8,
            }}
          >
            VERTICAL
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: tokens.text, lineHeight: 1.4 }}>
            {study.vertical}
          </div>
        </div>

        <div style={{ display: "grid", gap: 22 }}>
          <Field label="Challenge" body={study.challenge} />
          <Field label="Solution" body={study.solution} />
          <div>
            <FieldLabel>Results</FieldLabel>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              {study.results.map((r) => (
                <li
                  key={r}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    fontSize: 14,
                    color: tokens.text,
                    fontWeight: 500,
                    lineHeight: 1.5,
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
                      boxShadow: `0 0 8px ${tokens.purpleGlow}`,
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
        color: tokens.purpleSoft,
        marginBottom: 8,
      }}
    >
      {String(children).toUpperCase()}
    </div>
  );
}

function Field({ label, body }: { label: string; body: string }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <p style={{ fontSize: 15, lineHeight: 1.6, color: tokens.textMuted, margin: 0 }}>{body}</p>
    </div>
  );
}
