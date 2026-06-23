"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Nav } from "@/components/enterprise/Nav";
import { Hero } from "@/components/enterprise/Hero";
import { ProductShowcase } from "@/components/enterprise/ProductShowcase";
import { SolutionsGrid } from "@/components/enterprise/SolutionsGrid";
import { CapabilitiesGrid } from "@/components/enterprise/CapabilitiesGrid";
import { TrustSection } from "@/components/enterprise/TrustSection";
import { FinalCTA } from "@/components/enterprise/FinalCTA";
import { Footer } from "@/components/enterprise/Footer";
import { WeChatModal } from "@/components/enterprise/shared/WeChatModal";

export default function EnterpriseHome() {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const openModal = () => setModalOpen(true);
  const closeModal = () => setModalOpen(false);
  const goToLogin = () => router.push("/login");

  return (
    <>
      {/* Light landing background, two stable layers behind the page:
          1. the global blue-purple 琉璃 aurora + circuit texture (globals.css)
          2. the inline <CircuitBackdrop/> below — a dependency-free SVG "AI
             motherboard world" with indigo traces, glowing nodes and blue energy
             pulses flowing along the traces. It is defined IN THIS FILE (no
             external module) so it can't 404, and is fixed behind the hero. The
             hero is transparent so it shows through; opaque sections below cover
             it on scroll. Content wrapper zIndex:1 stacks above the canvas. */}
      <CircuitBackdrop />
      <div style={{ position: "relative", zIndex: 1 }}>
        <Nav onCTAClick={goToLogin} />
        <main>
          <Hero onPrimaryCTA={goToLogin} />
          <ProductShowcase onCTAClick={openModal} />
          <SolutionsGrid />
          <CapabilitiesGrid />
          <TrustSection />
          <FinalCTA onCTAClick={openModal} />
        </main>
        <Footer />
      </div>
      <WeChatModal open={modalOpen} onClose={closeModal} />
    </>
  );
}

// ── CircuitBackdrop ──────────────────────────────────────────────────────────
// Dependency-free, GPU-cheap SVG "AI circuit-board world", defined inline so no
// external module exists to be deleted/404'd. Fixed full-viewport behind the
// page (zIndex 0); the hero is transparent so it shows through, opaque sections
// cover it on scroll. Energy pulses travel the traces via stroke-dashoffset;
// frozen under prefers-reduced-motion. Pulses hidden on small phones.
const ET_TRACES = [
  "M120 140 L120 470 L470 470 L470 760",
  "M1320 120 L1320 360 L980 360 L980 690",
  "M40 720 L520 720 L520 540 L760 540",
  "M1400 760 L900 760 L900 600 L700 600",
  "M720 60 L720 300",
  "M720 300 L470 470",
  "M720 300 L980 360",
  "M260 300 L520 300 L520 200",
  "M1180 220 L1180 480 L1320 480",
];
const ET_CHIPS = [
  { x: 672, y: 248, w: 96, h: 96, r: 14 },
  { x: 430, y: 432, w: 72, h: 56, r: 10 },
  { x: 940, y: 322, w: 72, h: 56, r: 10 },
  { x: 1140, y: 444, w: 84, h: 60, r: 10 },
  { x: 196, y: 432, w: 60, h: 48, r: 9 },
];
const ET_NODES: [number, number][] = [
  [120, 470], [470, 470], [470, 760], [980, 360], [980, 690],
  [520, 720], [520, 540], [900, 760], [900, 600], [720, 300],
  [1320, 360], [1180, 480], [1320, 480], [520, 300],
];

function CircuitBackdrop() {
  return (
    <div
      aria-hidden
      style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", animation: "etCircuitFadeIn 1.6s ease both" }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(48% 42% at 50% 20%, rgba(99,102,241,0.10), transparent 70%)," +
            "radial-gradient(40% 38% at 82% 28%, rgba(129,140,248,0.08), transparent 72%)",
        }}
      />
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMin slice"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          opacity: 0.9,
          maskImage: "linear-gradient(180deg, #000 0%, #000 36%, transparent 72%)",
          WebkitMaskImage: "linear-gradient(180deg, #000 0%, #000 36%, transparent 72%)",
        }}
      >
        <defs>
          <linearGradient id="etChipGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2f3650" />
            <stop offset="1" stopColor="#1b2034" />
          </linearGradient>
          <filter id="etSoft" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        <g fill="none" stroke="rgba(99,102,241,0.18)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          {ET_TRACES.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        <g className="et-pulses" fill="none" stroke="#6d7cff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" filter="url(#etSoft)">
          {ET_TRACES.map((d, i) => (
            <path
              key={i}
              d={d}
              pathLength={100}
              style={{ strokeDasharray: "14 86", animation: "etFlow 4.6s linear infinite", animationDelay: `${(i * 0.5).toFixed(2)}s` }}
            />
          ))}
        </g>
        {ET_CHIPS.map((c, i) => (
          <g key={i}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={c.r} fill="url(#etChipGrad)" stroke="rgba(99,102,241,0.30)" strokeWidth="1" />
            {i === 0 && (
              <rect x={c.x + c.w / 2 - 12} y={c.y + c.h / 2 - 12} width={24} height={24} rx={6} fill="#7c8bff" className="et-core" />
            )}
          </g>
        ))}
        {ET_NODES.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3.2} fill="#6d7cff" className="et-node" style={{ animationDelay: `${(i * 0.28).toFixed(2)}s` }} />
        ))}
      </svg>
      <style>{`
        @keyframes etCircuitFadeIn { from { opacity: 0 } to { opacity: 1 } }
        @keyframes etFlow { from { stroke-dashoffset: 100 } to { stroke-dashoffset: 0 } }
        @keyframes etNodePulse { 0%,100% { opacity: 0.35 } 50% { opacity: 1 } }
        @keyframes etCorePulse { 0%,100% { opacity: 0.7 } 50% { opacity: 1 } }
        .et-node { animation: etNodePulse 3.4s ease-in-out infinite }
        .et-core { animation: etCorePulse 2.8s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) {
          .et-pulses path { animation: none !important; stroke-dasharray: none !important; opacity: 0.5 }
          .et-node, .et-core { animation: none !important }
        }
        @media (max-width: 640px) { .et-pulses { display: none } }
      `}</style>
    </div>
  );
}
