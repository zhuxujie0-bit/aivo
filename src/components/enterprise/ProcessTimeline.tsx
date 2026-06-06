"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { PROCESS_STEPS } from "./shared/data";
import { tokens } from "./shared/tokens";

export function ProcessTimeline() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 80%", "end 60%"],
  });
  const lineWidth = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);

  return (
    <SectionContainer id="process" background={tokens.bgDeeper}>
      <SectionHeading
        eyebrow="Process"
        title="A clear path from idea to production."
        sub="Five phases. Predictable timelines. No black box."
      />

      <div ref={ref} style={{ position: "relative" }}>
        <div
          aria-hidden
          style={{
            position: "absolute",
            top: 28,
            left: "5%",
            right: "5%",
            height: 1,
            background: "rgba(255,255,255,0.08)",
          }}
          className="process-line"
        />
        <motion.div
          aria-hidden
          style={{
            position: "absolute",
            top: 28,
            left: "5%",
            height: 2,
            background: tokens.purpleGradient,
            boxShadow: `0 0 16px ${tokens.purpleGlow}`,
            width: lineWidth,
            maxWidth: "90%",
          }}
          className="process-line"
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${PROCESS_STEPS.length}, 1fr)`,
            gap: 20,
            position: "relative",
          }}
          className="process-grid"
        >
          {PROCESS_STEPS.map((step, i) => (
            <FadeUp key={step.label} delay={i * 0.08}>
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    margin: "0 auto 20px",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #1a1a2e, #14142a)",
                    border: `2px solid ${tokens.purple}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 15,
                    fontWeight: 700,
                    color: tokens.text,
                    boxShadow: `0 8px 24px ${tokens.purpleGlow}`,
                    position: "relative",
                    zIndex: 1,
                  }}
                >
                  {i + 1}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: tokens.text, marginBottom: 8 }}>
                  {step.label}
                </div>
                <div style={{ fontSize: 13, color: tokens.textSubtle, lineHeight: 1.55 }}>
                  {step.description}
                </div>
              </div>
            </FadeUp>
          ))}
        </div>
      </div>

      <style>{`
        @media (max-width: 720px) {
          .process-grid { grid-template-columns: 1fr !important; gap: 28px !important; }
          .process-line { display: none !important; }
        }
      `}</style>
    </SectionContainer>
  );
}
