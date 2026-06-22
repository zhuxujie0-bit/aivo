"use client";

import React, { useState } from "react";
import { Card, MUTED, MUTED_2, PURPLE, PURPLE_LITE, FONT } from "@/components/Admin/ui";

// ── 后台仪表盘图表 ──────────────────────────────────────────────────────────
// 全部为零依赖手绘 SVG，锁定品牌色（var(--et-accent) + 同色系明度梯度）。
// 统一处理：标题 / 加载骨架 / 空态 / hover tooltip。深色背景下显高级。

const GRID = "rgba(var(--et-ink-rgb),0.06)";
const AXIS = "rgba(var(--et-ink-rgb),0.30)";

// 分布类图表调色板：蓝紫（琉璃）梯度，各扇区/各柱保持可区分。
const PALETTE = [
  "#6366f1", "#8f7cff", "#60a5fa", "#a78bfa",
  "#818cf8", "#4f46e5", "#c4b5fd", "#38bdf8",
];

function yuan(fen: number): string {
  return `¥${(fen / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── 通用容器：标题 + 状态壳 ─────────────────────────────────────────────────
export function ChartCard({
  title, subtitle, loading, empty, emptyText = "暂无数据", height = 220, children,
}: {
  title: string;
  subtitle?: string;
  loading?: boolean;
  empty?: boolean;
  emptyText?: string;
  height?: number;
  children: React.ReactNode;
}) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", margin: 0 }}>{title}</h3>
        {subtitle && <p style={{ fontSize: 12, color: MUTED, margin: "5px 0 0" }}>{subtitle}</p>}
      </div>
      {loading ? (
        <Skeleton height={height} />
      ) : empty ? (
        <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: MUTED_2, fontSize: 13 }}>
          {emptyText}
        </div>
      ) : (
        children
      )}
    </Card>
  );
}

export function Skeleton({ height }: { height: number }) {
  return (
    <div
      style={{
        height,
        borderRadius: 12,
        background: "linear-gradient(100deg, rgba(var(--et-ink-rgb),0.03) 30%, rgba(var(--et-ink-rgb),0.09) 50%, rgba(var(--et-ink-rgb),0.03) 70%)",
        backgroundSize: "200% 100%",
        animation: "adminShimmer 1.4s ease-in-out infinite",
      }}
    >
      <style>{`@keyframes adminShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
    </div>
  );
}

// ── Tooltip 原语 ────────────────────────────────────────────────────────────
function Tip({ x, y, lines, w }: { x: number; y: number; lines: string[]; w: number }) {
  const tw = Math.max(...lines.map((l) => l.length)) * 7 + 18;
  const th = lines.length * 16 + 12;
  // 翻转避免越界。
  const left = Math.min(Math.max(x - tw / 2, 4), w - tw - 4);
  const top = y - th - 10 < 4 ? y + 14 : y - th - 10;
  return (
    <g style={{ pointerEvents: "none" }}>
      <rect x={left} y={top} width={tw} height={th} rx={8}
        fill="#1a1a1e" stroke="rgba(var(--et-ink-rgb),0.14)" strokeWidth={1} />
      {lines.map((l, i) => (
        <text key={i} x={left + 9} y={top + 18 + i * 16} fontSize={11.5}
          fill={i === 0 ? "var(--et-text)" : PURPLE_LITE} fontWeight={i === 0 ? 700 : 600} fontFamily={FONT}>
          {l}
        </text>
      ))}
    </g>
  );
}

// ── 折线图（单系列，平滑面积填充）────────────────────────────────────────────
export interface SeriesPoint { d: string; value: number; label?: string }

export function LineChart({
  data, format = (v) => v.toLocaleString(),
}: {
  data: SeriesPoint[];
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, padL = 48, padR = 14, padT = 16, padB = 28;
  const iw = W - padL - padR, ih = H - padT - padB;
  const max = Math.max(1, ...data.map((p) => p.value));
  const n = data.length;
  const x = (i: number) => padL + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;

  const pts = data.map((p, i) => [x(i), y(p.value)] as const);
  const line = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${(padT + ih).toFixed(1)} L${x(0).toFixed(1)},${(padT + ih).toFixed(1)} Z`;
  const ticks = niceTicks(max, 4);
  // x 轴标签抽稀。
  const step = Math.ceil(n / 8);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" style={{ display: "block", overflow: "visible" }}
      onMouseLeave={() => setHover(null)}>
      <defs>
        <linearGradient id="lineFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={PURPLE} stopOpacity={0.30} />
          <stop offset="100%" stopColor={PURPLE} stopOpacity={0} />
        </linearGradient>
      </defs>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padL} y1={y(t)} x2={W - padR} y2={y(t)} stroke={GRID} strokeWidth={1} />
          <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill={AXIS} fontFamily={FONT}>
            {compact(t)}
          </text>
        </g>
      ))}
      <path d={area} fill="url(#lineFill)" />
      <path d={line} fill="none" stroke={PURPLE_LITE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((p, i) => i % step === 0 && (
        <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill={AXIS} fontFamily={FONT}>{p.d}</text>
      ))}
      {/* hover 命中区 + 点 */}
      {hover != null && (
        <>
          <line x1={x(hover)} y1={padT} x2={x(hover)} y2={padT + ih} stroke="rgba(99,102,241,0.4)" strokeWidth={1} />
          <circle cx={x(hover)} cy={y(data[hover].value)} r={4} fill={PURPLE_LITE} stroke="#0a0a0c" strokeWidth={2} />
          <Tip x={x(hover)} y={y(data[hover].value)} w={W}
            lines={[data[hover].label ?? data[hover].d, format(data[hover].value)]} />
        </>
      )}
      {data.map((_, i) => (
        <rect key={i} x={x(i) - iw / (2 * Math.max(1, n - 1))} y={padT}
          width={Math.max(8, iw / Math.max(1, n - 1))} height={ih}
          fill="transparent" onMouseEnter={() => setHover(i)} />
      ))}
    </svg>
  );
}

// ── 双系列分组柱状（发放 vs 消耗）────────────────────────────────────────────
export interface DualPoint { d: string; a: number; b: number; label?: string }

export function DualBarChart({
  data, aName, bName, format = (v) => v.toLocaleString(),
}: {
  data: DualPoint[];
  aName: string;
  bName: string;
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, padL = 48, padR = 14, padT = 16, padB = 28;
  const iw = W - padL - padR, ih = H - padT - padB;
  const max = Math.max(1, ...data.map((p) => Math.max(p.a, p.b)));
  const n = data.length;
  const slot = iw / Math.max(1, n);
  const bw = Math.min(14, Math.max(3, (slot - 4) / 2));
  const y = (v: number) => padT + ih - (v / max) * ih;
  const ticks = niceTicks(max, 4);
  const step = Math.ceil(n / 8);
  const cA = PURPLE_LITE, cB = "#8a8a92";

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" style={{ display: "block", overflow: "visible" }}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} y1={y(t)} x2={W - padR} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill={AXIS} fontFamily={FONT}>{compact(t)}</text>
          </g>
        ))}
        {data.map((p, i) => {
          const cx = padL + slot * i + slot / 2;
          const active = hover === i;
          return (
            <g key={i} opacity={hover == null || active ? 1 : 0.5}>
              <rect x={cx - bw - 1} y={y(p.a)} width={bw} height={padT + ih - y(p.a)} rx={2} fill={cA} />
              <rect x={cx + 1} y={y(p.b)} width={bw} height={padT + ih - y(p.b)} rx={2} fill={cB} />
              {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle" fontSize={10} fill={AXIS} fontFamily={FONT}>{p.d}</text>}
              <rect x={padL + slot * i} y={padT} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
        {hover != null && (
          <Tip x={padL + slot * hover + slot / 2} y={Math.min(y(data[hover].a), y(data[hover].b))} w={W}
            lines={[data[hover].label ?? data[hover].d, `${aName} ${format(data[hover].a)}`, `${bName} ${format(data[hover].b)}`]} />
        )}
      </svg>
      <Legend items={[{ c: cA, label: aName }, { c: cB, label: bName }]} />
    </div>
  );
}

// ── 甜甜圈图（分布）─────────────────────────────────────────────────────────
export interface Slice { label: string; value: number }

export function DonutChart({ data, unit = "" }: { data: Slice[]; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = 78, r = 50, cx = 90, cy = 90;
  let acc = 0;
  const arcs = data.map((d, i) => {
    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += d.value;
    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    return { ...d, i, a0, a1, color: PALETTE[i % PALETTE.length] };
  });
  const arcPath = (a0: number, a1: number, rad: number) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${cx + rad * Math.cos(a0)},${cy + rad * Math.sin(a0)} A${rad},${rad} 0 ${large} 1 ${cx + rad * Math.cos(a1)},${cy + rad * Math.sin(a1)}`;
  };
  return (
    <div style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
      <svg viewBox="0 0 180 180" width={180} height={180} role="img" style={{ flexShrink: 0 }}>
        {arcs.map((s) => {
          // 用描边法画环（更稳）：粗 stroke 圆弧。
          const mid = (s.a0 + s.a1) / 2;
          const active = hover === s.i;
          const off = active ? 4 : 0;
          const pa0 = arcPath(s.a0, s.a1, (R + r) / 2);
          return (
            <path key={s.i} d={pa0} fill="none" stroke={s.color} strokeWidth={R - r}
              transform={`translate(${off * Math.cos(mid)},${off * Math.sin(mid)})`}
              opacity={hover == null || active ? 1 : 0.45}
              onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
              style={{ cursor: "default", transition: "opacity .15s" }} />
          );
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize={22} fontWeight={800} fill="#f4f4f5" fontFamily={FONT}>
          {hover != null ? `${Math.round((data[hover].value / total) * 100)}%` : compact(total)}
        </text>
        <text x={cx} y={cy + 15} textAnchor="middle" fontSize={11} fill={MUTED} fontFamily={FONT}>
          {hover != null ? data[hover].label : "合计"}
        </text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: 1, minWidth: 150 }}>
        {arcs.map((s) => (
          <div key={s.i}
            onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
            style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 12.5,
              opacity: hover == null || hover === s.i ? 1 : 0.5, cursor: "default" }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, flexShrink: 0 }} />
            <span style={{ color: "var(--et-text-muted)", flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.label}</span>
            <span style={{ color: "var(--et-text)", fontWeight: 700 }}>{s.value.toLocaleString()}{unit}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 横向条形（订单状态分布）─────────────────────────────────────────────────
export function HBarChart({ data }: { data: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 64, fontSize: 12.5, color: "var(--et-text-muted)", textAlign: "right", flexShrink: 0 }}>{d.label}</span>
          <div style={{ flex: 1, height: 22, background: "var(--et-surface-3)", borderRadius: 6, overflow: "hidden" }}>
            <div style={{ width: `${(d.value / max) * 100}%`, height: "100%", minWidth: d.value > 0 ? 4 : 0,
              background: d.color ?? PURPLE, borderRadius: 6, transition: "width .4s" }} />
          </div>
          <span style={{ width: 44, fontSize: 12.5, fontWeight: 700, color: "var(--et-text)", textAlign: "right", flexShrink: 0 }}>{d.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { c: string; label: string }[] }) {
  return (
    <div style={{ display: "flex", gap: 18, justifyContent: "center", marginTop: 4 }}>
      {items.map((it, i) => (
        <span key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: it.c }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

// ── helpers ────────────────────────────────────────────────────────────────
export { yuan };

function compact(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return String(Math.round(v));
}

function niceTicks(max: number, count: number): number[] {
  if (max <= 0) return [0];
  const step = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step)));
  const norm = step / mag;
  const nice = norm >= 5 ? 5 : norm >= 2 ? 2 : 1;
  const tick = nice * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + tick * 0.001; v += tick) out.push(Math.round(v));
  return out;
}
