"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { WHY_STATS, WhyStat } from "./shared/data";
import { tokens } from "./shared/tokens";

export function WhySection() {
  return (
    <SectionContainer id="why" background={tokens.bgDeeper}>
      <SectionHeading
        eyebrow="Why SZYQ AI"
        title={
          <>
            Outcomes you can measure.
            <br />
            <span style={{ color: tokens.textSubtle }}>Within a quarter, not a year.</span>
          </>
        }
        sub="Built for teams that need AI to ship now, govern cleanly, and prove ROI to a board."
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 18,
        }}
      >
        {WHY_STATS.map((s, i) => (
          <FadeUp key={s.label} delay={i * 0.08}>
            <StatCard stat={s} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function StatCard({ stat }: { stat: WhyStat }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });

  return (
    <motion.div
      ref={ref}
      whileHover={{ y: -3, borderColor: "rgba(107,78,255,0.36)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 28,
        borderRadius: 18,
        background: "linear-gradient(180deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))",
        border: "1px solid rgba(255,255,255,0.07)",
        height: "100%",
      }}
    >
      <div
        style={{
          fontSize: "clamp(40px, 5vw, 56px)",
          fontWeight: 800,
          letterSpacing: "-0.04em",
          background: "linear-gradient(180deg, #fff 30%, #b8a4ff)",
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
          backgroundClip: "text",
          lineHeight: 1,
          marginBottom: 16,
        }}
      >
        {inView ? <Counter target={stat.numericTarget} suffix={stat.suffix} fallback={stat.value} /> : stat.value}
      </div>

      <div style={{ fontSize: 15, fontWeight: 600, color: tokens.text, marginBottom: 6 }}>
        {stat.label}
      </div>
      <div style={{ fontSize: 13, color: tokens.textSubtle, lineHeight: 1.55 }}>
        {stat.sub}
      </div>
    </motion.div>
  );
}

function Counter({ target, suffix, fallback }: { target?: number; suffix?: string; fallback: string }) {
  const [n, setN] = useState(0);

  useEffect(() => {
    if (typeof target !== "number") return;
    const startedAt = performance.now();
    const duration = 1200;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min((t - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(eased * target));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  if (typeof target !== "number") return <>{fallback}</>;
  return (
    <>
      {n}
      {suffix}
    </>
  );
}
