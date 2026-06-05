"use client";

import { useId } from "react";

export function LogoMark({ size = 32 }: { size?: number }) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const id = (k: string) => `engintel-${k}-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: "block" }}
    >
      <defs>
        <linearGradient id={id("light")} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#C4B5FD" />
          <stop offset="55%" stopColor="#9B6BFF" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
        <linearGradient id={id("mid")} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#9B6BFF" />
          <stop offset="100%" stopColor="#3B1F8C" />
        </linearGradient>
        <linearGradient id={id("dark")} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#6B4EFF" />
          <stop offset="100%" stopColor="#2A0F5C" />
        </linearGradient>
        <linearGradient id={id("ribbon")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#6B4EFF" stopOpacity="0" />
        </linearGradient>
        <filter id={id("ds")} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.6" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>

      <g filter={`url(#${id("ds")})`}>
        {/* 6 hex facets for a 3D ribbon-fold look */}
        <path d="M 32 4 L 7 18 L 32 32 Z" fill={`url(#${id("light")})`} />
        <path d="M 32 4 L 57 18 L 32 32 Z" fill={`url(#${id("mid")})`} />
        <path d="M 57 18 L 57 46 L 32 32 Z" fill={`url(#${id("dark")})`} />
        <path d="M 57 46 L 32 60 L 32 32 Z" fill={`url(#${id("mid")})`} opacity="0.88" />
        <path d="M 32 60 L 7 46 L 32 32 Z" fill={`url(#${id("dark")})`} opacity="0.92" />
        <path d="M 7 46 L 7 18 L 32 32 Z" fill={`url(#${id("light")})`} opacity="0.78" />

        {/* Inner twisted ribbon — three curved strips for the "engine loop" feel */}
        <g opacity="0.95">
          <path
            d="M 18 22 Q 32 14 46 22 L 46 28 Q 32 22 18 28 Z"
            fill={`url(#${id("ribbon")})`}
          />
          <g transform="rotate(120 32 32)">
            <path
              d="M 18 22 Q 32 14 46 22 L 46 28 Q 32 22 18 28 Z"
              fill={`url(#${id("ribbon")})`}
            />
          </g>
          <g transform="rotate(240 32 32)">
            <path
              d="M 18 22 Q 32 14 46 22 L 46 28 Q 32 22 18 28 Z"
              fill={`url(#${id("ribbon")})`}
            />
          </g>
        </g>

        {/* Subtle highlight stroke on the top-left facet */}
        <path
          d="M 32 4 L 7 18"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="0.6"
          strokeLinecap="round"
        />
        <path
          d="M 32 4 L 57 18"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function LogoWordmark({
  fontSize = 15,
  color = "#fff",
  letterSpacing = 1.5,
}: {
  fontSize?: number;
  color?: string;
  letterSpacing?: number;
}) {
  return (
    <span
      style={{
        fontSize,
        fontWeight: 800,
        color,
        letterSpacing,
        fontFamily: "'Inter', 'Noto Sans SC', system-ui, sans-serif",
      }}
    >
      ENGINTEL
    </span>
  );
}

export function Logo({
  size = 32,
  fontSize = 15,
  color = "#fff",
  gap = 10,
}: {
  size?: number;
  fontSize?: number;
  color?: string;
  gap?: number;
}) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap }}>
      <LogoMark size={size} />
      <LogoWordmark fontSize={fontSize} color={color} />
    </div>
  );
}
