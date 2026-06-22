"use client";

/**
 * Scene3D — the LIGHT "AI circuit-board world" hero backdrop.
 *
 * Dependency-free, GPU-cheap SVG/CSS evocation of a premium motherboard-city:
 * faint indigo circuit highways on the pale canvas, glowing junction nodes, a few
 * graphite "chip" blocks, and blue energy pulses travelling the traces (animated
 * stroke-dashoffset). VectrFL / Apple-Vision-Pro register — minimal, soft, no
 * neon, no WebGL stack to ship.
 *
 * Rendered as the default export so AmbientScene's `dynamic(() => import("./Scene3D"))`
 * resolves it. It fills AmbientScene's fixed, full-viewport, pointer-events:none
 * wrapper (zIndex 0). Honors prefers-reduced-motion (pulses freeze; board stays).
 */

const TRACES = [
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

const CHIPS = [
  { x: 672, y: 248, w: 96, h: 96, r: 14 }, // central AI chip
  { x: 430, y: 432, w: 72, h: 56, r: 10 },
  { x: 940, y: 322, w: 72, h: 56, r: 10 },
  { x: 1140, y: 444, w: 84, h: 60, r: 10 },
  { x: 196, y: 432, w: 60, h: 48, r: 9 },
];

const NODES: [number, number][] = [
  [120, 470], [470, 470], [470, 760], [980, 360], [980, 690],
  [520, 720], [520, 540], [900, 760], [900, 600], [720, 300],
  [1320, 360], [1180, 480], [1320, 480], [520, 300],
];

export default function Scene3D() {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0 }}>
      {/* Soft indigo wash behind the board */}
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
          maskImage: "linear-gradient(180deg, #000 0%, #000 38%, transparent 72%)",
          WebkitMaskImage: "linear-gradient(180deg, #000 0%, #000 38%, transparent 72%)",
          opacity: 0.9,
        }}
      >
        <defs>
          <linearGradient id="et-chip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2f3650" />
            <stop offset="1" stopColor="#1b2034" />
          </linearGradient>
          <filter id="et-soft" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>

        {/* Faint base traces */}
        <g fill="none" stroke="rgba(99,102,241,0.18)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          {TRACES.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>

        {/* Bright energy pulses travelling along each trace */}
        <g className="et-pulses" fill="none" stroke="#6d7cff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" filter="url(#et-soft)">
          {TRACES.map((d, i) => (
            <path
              key={i}
              d={d}
              pathLength={100}
              style={{
                strokeDasharray: "14 86",
                animation: "etFlow 4.6s linear infinite",
                animationDelay: `${(i * 0.5).toFixed(2)}s`,
              }}
            />
          ))}
        </g>

        {/* Graphite chip blocks */}
        {CHIPS.map((c, i) => (
          <g key={i}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={c.r} fill="url(#et-chip)" stroke="rgba(99,102,241,0.30)" strokeWidth="1" />
            {i === 0 && (
              <rect x={c.x + c.w / 2 - 12} y={c.y + c.h / 2 - 12} width={24} height={24} rx={6} fill="#7c8bff" className="et-core" />
            )}
          </g>
        ))}

        {/* Glowing junction nodes */}
        {NODES.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3.2} fill="#6d7cff" className="et-node" style={{ animationDelay: `${(i * 0.28).toFixed(2)}s` }} />
        ))}
      </svg>

      <style>{`
        @keyframes etFlow { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
        @keyframes etNodePulse { 0%,100% { opacity: 0.35; } 50% { opacity: 1; } }
        @keyframes etCorePulse { 0%,100% { opacity: 0.7; } 50% { opacity: 1; } }
        .et-node { animation: etNodePulse 3.4s ease-in-out infinite; }
        .et-core { animation: etCorePulse 2.8s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .et-pulses path { animation: none !important; stroke-dasharray: none !important; opacity: 0.5; }
          .et-node, .et-core { animation: none !important; }
        }
        @media (max-width: 640px) { .et-pulses { display: none; } }
      `}</style>
    </div>
  );
}
