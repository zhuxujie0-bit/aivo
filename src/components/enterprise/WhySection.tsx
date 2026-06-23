"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";
import { SectionContainer, SectionHeading, FadeUp } from "./shared/SectionContainer";
import { WHY_STATS, WhyStat, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";

export function WhySection() {
  return (
    <SectionContainer id="why" theme="dark" style={{ background: tokens.bgDeeper }}>
      <SectionHeading
        eyebrow={COPY.why.eyebrow}
        title={
          <>
            {COPY.why.title}
            <br />
            <span style={{ color: tokens.textSubtle }}>一个季度内见效</span>
          </>
        }
        sub={COPY.why.sub}
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 24,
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
      whileHover={{ y: -3, borderColor: "rgba(var(--et-accent-rgb),0.36)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        padding: 32,
        borderRadius: 18,
        background: tokens.card,
        border: `1px solid ${tokens.border}`,
        height: "100%",
      }}
    >
      <div style={{ overflow: "hidden", marginBottom: 16 }}>
        <motion.div
          initial={{ y: 22, opacity: 0 }}
          animate={inView ? { y: 0, opacity: 1 } : { y: 22, opacity: 0 }}
          transition={{ duration: 0.7, ease: tokens.easeOut }}
          style={{
            fontSize: "clamp(40px, 5vw, 56px)",
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1,
            // 琉璃 blue→violet gradient number — the "alive, growing" stat.
            background: "linear-gradient(135deg, var(--et-accent) 0%, var(--et-accent-soft) 100%)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            WebkitTextFillColor: "transparent",
            color: "transparent",
          }}
        >
          {inView ? <Counter target={stat.numericTarget} suffix={stat.suffix} fallback={stat.value} /> : stat.value}
        </motion.div>
      </div>

      <div style={{ fontSize: 15, fontWeight: 600, color: tokens.text, marginBottom: 6, letterSpacing: "-0.02em" }}>
        {stat.label}
      </div>
      <div style={{ fontSize: 13, color: tokens.textSubtle, lineHeight: 1.6 }}>{stat.sub}</div>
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
