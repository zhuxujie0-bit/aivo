"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { OfficialIcon } from "./Icon";

// 官网客户端交互层（浅色「Vectr」改版）：
//   · OfficialBackdrop  —— 固定全屏「等距 AI 电路世界」Canvas + 细网格 + 柔光 + 滚动揭示观察器
//   · OfficialNav       —— 顶部导航（滚动态、移动菜单）
//   · OfficialStory     —— About 区的编号滚动叙事（01–04），随滚动高亮当前步骤
//   · AnchorLink        —— 站内锚点平滑滚动链接
// 所有 DOM 操作经 React ref / 受控状态，不触全局副作用。

/* ──────────────────────────────────────────────────────────────────────────
   /official 的滚动容器是 <body>（全局 globals.css 把 html 钳在视口高度）。
   故 window.scrollY 在本页通常为 0，必须作用于真正的滚动容器。
   ────────────────────────────────────────────────────────────────────────── */
export function getOfficialScroller(): HTMLElement {
  const se = document.scrollingElement;
  if (se instanceof HTMLElement && se.scrollHeight > se.clientHeight) return se;
  return document.body;
}

// ── 等距「AI 电路世界」背景 ────────────────────────────────────────────────
// 纯 Canvas 手绘：浅色冰蓝画布上的等距微缩芯片城——芯片高楼、服务器集群、数据
// 管道与流动的蓝色能量脉冲（辅以一束珊瑚红走线，呼应参考稿）。随滚动轻微视差。
// reduce-motion 时绘制静态单帧，不跑动画。

type Building = {
  gx: number;
  gy: number;
  w: number; // 占格宽（沿 gx）
  d: number; // 占格深（沿 gy）
  h: number; // 高度（px）
  hub?: boolean;
};

type Trace = {
  pts: [number, number][]; // 网格坐标折线
  coral?: boolean;
  speed: number;
  offset: number;
};

function buildScene() {
  // 确定性城市布局（在 useEffect 内调用一次；重绘/缩放只重投影，不重生成）。
  const buildings: Building[] = [];
  const occupied = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const place = (b: Building) => {
    for (let i = 0; i < b.w; i++) for (let j = 0; j < b.d; j++) occupied.add(key(b.gx + i, b.gy + j));
    buildings.push(b);
  };
  const free = (gx: number, gy: number, w: number, d: number) => {
    for (let i = -1; i <= w; i++) for (let j = -1; j <= d; j++) if (occupied.has(key(gx + i, gy + j))) return false;
    return true;
  };

  // 中央 AI 处理中心（hub，发光）。
  place({ gx: -1, gy: -1, w: 2, d: 2, h: 84, hub: true });

  const R = 9; // 网格半径
  let attempts = 0;
  const target = 84;
  while (buildings.length < target && attempts < 1400) {
    attempts++;
    const gx = Math.round((Math.random() - 0.5) * 2 * R);
    const gy = Math.round((Math.random() - 0.5) * 2 * R);
    const dist = Math.hypot(gx, gy);
    if (dist < 2.4 || dist > R + 1) continue;
    const roll = Math.random();
    // 远处更矮更小，近 hub 偶有高塔。
    let w = 1, d = 1, h = 16 + Math.random() * 16;
    if (roll > 0.86) { w = 1; d = 1; h = 56 + Math.random() * 46; } // 芯片高塔
    else if (roll > 0.6) { w = 2; d = 1 + (Math.random() > 0.5 ? 1 : 0); h = 24 + Math.random() * 20; } // 厂房
    else if (roll > 0.4) { w = 1; d = 1; h = 12 + Math.random() * 12; } // 小服务器
    if (!free(gx, gy, w, d)) continue;
    place({ gx, gy, w, d, h });
  }

  // 能量走线：从若干边缘建筑连回 hub。
  const traces: Trace[] = [];
  const edges = buildings.filter((b) => !b.hub && Math.hypot(b.gx, b.gy) > 5);
  for (let i = 0; i < 6 && i < edges.length; i++) {
    const b = edges[Math.floor((i / 6) * edges.length)];
    // L 形折线：先沿 gx 再沿 gy 回到中心。
    const pts: [number, number][] = [
      [b.gx + 0.5, b.gy + 0.5],
      [0, b.gy + 0.5],
      [0, 0],
    ];
    traces.push({ pts, coral: i === 0, speed: 0.16 + Math.random() * 0.12, offset: Math.random() });
  }

  return { buildings, traces };
}

export function OfficialBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // ── Canvas 等距世界 ──
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const scene = buildScene();

    let W = 0, H = 0, raf = 0, t = 0, cancelled = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 等距投影参数
    const TILE = 60;
    const KX = TILE * 0.5;
    const KY = TILE * 0.3;
    let originX = 0, originY = 0, scaleF = 1;

    const layout = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      // 自适应缩放：在窄屏缩小世界，让构图始终居中偏上。
      scaleF = Math.min(1, Math.max(0.62, W / 1480));
      originX = W * 0.52;
      originY = H * 0.4;
    };

    const proj = (gx: number, gy: number, gz: number, parY: number): [number, number] => {
      const x = (gx - gy) * KX * scaleF;
      const y = (gx + gy) * KY * scaleF - gz * scaleF;
      return [originX + x, originY + y + parY];
    };

    const drawGroundShadow = (b: Building, parY: number) => {
      const [cx, cy] = proj(b.gx + b.w / 2, b.gy + b.d / 2, 0, parY);
      ctx.save();
      ctx.translate(cx, cy + 4 * scaleF);
      ctx.scale(1, KY / KX);
      ctx.beginPath();
      ctx.arc(0, 0, (b.w + b.d) * 0.5 * KX * scaleF * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(90,115,150,0.13)";
      ctx.fill();
      ctx.restore();
    };

    const face = (pts: [number, number][], fill: string) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(120,142,172,0.22)";
      ctx.stroke();
    };

    const drawBuilding = (b: Building, parY: number) => {
      const { gx, gy, w, d, h } = b;
      // 八个角的投影
      const tl = proj(gx, gy, h, parY);
      const tr = proj(gx + w, gy, h, parY);
      const br = proj(gx + w, gy + d, h, parY);
      const bl = proj(gx, gy + d, h, parY);
      const bl0 = proj(gx, gy + d, 0, parY);
      const br0 = proj(gx + w, gy + d, 0, parY);
      const tr0 = proj(gx + w, gy, 0, parY);

      // 左面（gx 侧，朝向观察者左）
      face([bl, bl0, br0, br], "#cfdbe9");
      // 右面（gy 侧）
      face([br, br0, tr0, tr], "#dde7f1");
      // 顶面（最亮）
      face([tl, tr, br, bl], b.hub ? "#eef4fb" : "#f5f9fd");

      if (b.hub) {
        // hub 顶部发光徽记
        const [hx, hy] = proj(gx + w / 2, gy + d / 2, h, parY);
        const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 46 * scaleF);
        g.addColorStop(0, "rgba(58,91,255,0.5)");
        g.addColorStop(1, "rgba(58,91,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(hx, hy, 46 * scaleF, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // 网格折线点 → 像素（顶面高度 0，贴地）
    const traceXY = (gx: number, gy: number, parY: number) => proj(gx, gy, 1, parY);

    const drawTrace = (tr: Trace, parY: number) => {
      const col = tr.coral ? "255,90,106" : "58,91,255";
      // 底线
      ctx.beginPath();
      const p0 = traceXY(tr.pts[0][0], tr.pts[0][1], parY);
      ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < tr.pts.length; i++) {
        const p = traceXY(tr.pts[i][0], tr.pts[i][1], parY);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.strokeStyle = `rgba(${col},0.28)`;
      ctx.lineWidth = 2 * scaleF;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();

      if (reduceMotion) return;

      // 计算每段长度用于沿线匀速放置脉冲
      const segs: { a: [number, number]; b: [number, number]; len: number }[] = [];
      let total = 0;
      for (let i = 0; i < tr.pts.length - 1; i++) {
        const a = traceXY(tr.pts[i][0], tr.pts[i][1], parY);
        const b = traceXY(tr.pts[i + 1][0], tr.pts[i + 1][1], parY);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        segs.push({ a, b, len });
        total += len;
      }
      const prog = ((t * tr.speed + tr.offset) % 1) * total;
      let acc = 0;
      for (const s of segs) {
        if (prog <= acc + s.len) {
          const f = (prog - acc) / s.len;
          const px = s.a[0] + (s.b[0] - s.a[0]) * f;
          const py = s.a[1] + (s.b[1] - s.a[1]) * f;
          const g = ctx.createRadialGradient(px, py, 0, px, py, 14 * scaleF);
          g.addColorStop(0, `rgba(${col},0.95)`);
          g.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 14 * scaleF, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(${col},1)`;
          ctx.beginPath();
          ctx.arc(px, py, 2.4 * scaleF, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        acc += s.len;
      }
    };

    // 中央 hub 周围的半调点阵能量场
    const drawDotField = (parY: number) => {
      for (let r = 1; r <= 5; r++) {
        const n = r * 6;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2;
          const gx = Math.cos(ang) * r * 0.9;
          const gy = Math.sin(ang) * r * 0.9;
          const [px, py] = proj(gx, gy, 1, parY);
          const tw = reduceMotion ? 0.5 : 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2 + r + k));
          ctx.beginPath();
          ctx.arc(px, py, 1.6 * scaleF, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(58,91,255,${tw * 0.5})`;
          ctx.fill();
        }
      }
    };

    const render = () => {
      const scroller = getOfficialScroller();
      const max = scroller.scrollHeight - scroller.clientHeight;
      const sp = max > 0 ? Math.min(1, Math.max(0, (scroller.scrollTop || window.scrollY) / max)) : 0;
      const parY = -sp * 90 * scaleF; // 视差：下滚时世界缓缓上移

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 画家算法：按 (gx+gy) 从小到大（远→近）排序绘制。
      const ordered = [...scene.buildings].sort((a, b) => a.gx + a.gy - (b.gx + b.gy));

      // 先地面阴影
      for (const b of ordered) drawGroundShadow(b, parY);
      // 点阵能量场（在建筑之下）
      drawDotField(parY);
      // 走线（贴地，在建筑之下）
      for (const tr of scene.traces) drawTrace(tr, parY);
      // 建筑
      ctx.save();
      ctx.shadowColor = "rgba(70,95,140,0.18)";
      ctx.shadowBlur = 18 * scaleF;
      ctx.shadowOffsetY = 8 * scaleF;
      for (const b of ordered) {
        drawBuilding(b, parY);
        ctx.shadowColor = "transparent"; // 仅首块用阴影锚定，余下关掉以省性能
      }
      ctx.restore();
    };

    layout();
    canvas.classList.add("ready");

    if (reduceMotion) {
      render();
    } else {
      const loop = () => {
        if (cancelled) return;
        t += 0.016;
        render();
        raf = requestAnimationFrame(loop);
      };
      loop();
    }

    const onResize = () => { layout(); if (reduceMotion) render(); };
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // ── 滚动揭示观察器 ──
  useEffect(() => {
    const els = Array.from(document.querySelectorAll(".official-root .reveal, .official-root .reveal-mask"));
    if (els.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("visible", "unmasked");
            obs.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="world-canvas" aria-hidden />
      <div className="official-aurora" aria-hidden />
      <div className="grid-bg" aria-hidden />
    </>
  );
}

// 平滑滚动到锚点。target 为站内 id；http(s)/mailto 直接跳。
export function scrollToSection(target: string) {
  if (/^(https?:|mailto:)/i.test(target)) {
    window.open(target, target.startsWith("mailto:") ? "_self" : "_blank");
    return;
  }
  // 站内绝对路径（如 /chenyu-geo.html）→ 本标签页直接跳转，非页内锚点。
  if (target.startsWith("/")) {
    window.location.href = target;
    return;
  }
  const el = document.getElementById(target);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function OfficialNav({
  brand,
  links,
}: {
  brand: React.ReactNode;
  links: { label: string; target: string }[];
}) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const scroller = getOfficialScroller();
    const onScroll = () => setScrolled((scroller.scrollTop || window.scrollY) > 20);
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const go = (target: string) => {
    setMenuOpen(false);
    scrollToSection(target);
  };

  return (
    <>
      <nav className={`nav${scrolled ? " scrolled" : ""}`}>
        <div className="nav-inner">
          <a
            className="nav-logo"
            style={{ cursor: "pointer" }}
            onClick={() => getOfficialScroller().scrollTo({ top: 0, behavior: "smooth" })}
          >
            {brand}
          </a>
          <ul className="nav-links">
            {links.map((l, i) => (
              <li key={i}>
                <a onClick={() => go(l.target)}>{l.label}</a>
              </li>
            ))}
          </ul>
          <div className="nav-actions">
            <button className="hamburger" aria-label="菜单" onClick={() => setMenuOpen((v) => !v)}>
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>
      </nav>
      <div className={`mobile-menu${menuOpen ? " open" : ""}`}>
        {links.map((l, i) => (
          <a key={i} onClick={() => go(l.target)}>
            {l.label}
          </a>
        ))}
      </div>
    </>
  );
}

// 站内锚点链接（hero / cta / footer）。
export function AnchorLink({
  target,
  className,
  children,
}: {
  target: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      role="button"
      tabIndex={0}
      className={className}
      style={{ cursor: "pointer" }}
      onClick={() => scrollToSection(target)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          scrollToSection(target);
        }
      }}
    >
      {children}
    </a>
  );
}

// ── Hero 数字增长动效（count-up）──
// 把形如 "30s" / "98%" / "7" / "10+" 的数值拆成 前缀+数字+后缀，进入视口后把数字
// 从 0 匀速涨到目标（缓出）。数字套蓝紫渐变玻璃质感（.glass-grad，由 CSS 提供）。
// reduce-motion 直接显示终值，不跑动画。
export function CountUpStat({ value }: { value: string }) {
  const ref = useRef<HTMLParagraphElement | null>(null);
  // 关键：用 useMemo 让解析结果在多次渲染间「引用稳定」。否则把每帧新建的 regex
  // 数组放进 useEffect 依赖，会导致动画每帧重启 → 数字乱跳、永不收尾。
  const parsed = useMemo(() => {
    const m = /^(\D*?)(\d+(?:\.\d+)?)(.*)$/.exec(value.trim());
    if (!m) return null;
    return {
      prefix: m[1],
      target: parseFloat(m[2]),
      decimals: m[2].includes(".") ? m[2].split(".")[1].length : 0,
      suffix: m[3],
    };
  }, [value]);

  const [n, setN] = useState(0);
  // done 后直接渲染「原始 value 字符串」本身，保证末帧 100% 等于后台数据。
  const [done, setDone] = useState(!parsed);

  useEffect(() => {
    if (!parsed) { setDone(true); return; }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setN(parsed.target); setDone(true); return; }
    const el = ref.current;
    let raf = 0;
    let start = 0;
    let started = false;
    const DUR = 1600;
    const ease = (x: number) => 1 - Math.pow(1 - x, 3); // easeOutCubic（单调递增，不回跳）
    const finish = () => { setN(parsed.target); setDone(true); };
    const step = (ts: number) => {
      if (!start) start = ts;
      const p = Math.min(1, (ts - start) / DUR);
      if (p < 1) { setN(parsed.target * ease(p)); raf = requestAnimationFrame(step); }
      else finish(); // 跑完：定格原始数据
    };
    const begin = () => {
      if (started) return;
      started = true;
      raf = requestAnimationFrame(step);
    };
    // 仅当数字「滚动进入视口」时才从 0 开始增长（用户看到这部分时才动），
    // 看完即定格静态终值；不在视口外提前跑完。
    let obs: IntersectionObserver | null = null;
    if (el && "IntersectionObserver" in window) {
      obs = new IntersectionObserver(
        (entries) => entries.forEach((e) => { if (e.isIntersecting) { begin(); obs?.disconnect(); } }),
        { threshold: 0.55 },
      );
      obs.observe(el);
    } else {
      begin();
    }
    // 安全兜底：万一 IO 异常未触发，4s 后仍以「动画」方式开始（绝不卡 0，也不硬跳）。
    const safety = window.setTimeout(begin, 4000);
    return () => { cancelAnimationFrame(raf); obs?.disconnect(); clearTimeout(safety); };
  }, [parsed]);

  return (
    <p className="val glass-grad" ref={ref}>
      {done || !parsed ? value : `${parsed.prefix}${n.toFixed(parsed.decimals)}${parsed.suffix}`}
    </p>
  );
}

// ── 解决方案卡片顶图 ──
// 渲染 /solutions/solution-{index+1}.png；图未就绪/加载失败时优雅降级为蓝/紫渐变
// 占位（无 icon，绝不破版、绝不空白）。图片就位后淡入覆盖占位显示真实场景照。
export function SolutionImage({
  index,
  tone,
  label,
}: {
  index: number;
  tone: "blue" | "purple";
  label?: string;
}) {
  const [ok, setOk] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const src = `/solutions/solution-${index + 1}.png`;
  return (
    <div className={`solution-media ${tone}`}>
      {ok && (
        // eslint-disable-next-line @next/next/no-img-element -- 本地静态图，缺图需 onError 降级
        <img
          src={src}
          alt={label ?? ""}
          loading="lazy"
          className={loaded ? "loaded" : ""}
          onLoad={() => setLoaded(true)}
          onError={() => setOk(false)}
        />
      )}
    </div>
  );
}

// ── 解决方案卡片小图标 ──
// 渲染 /solutions/icon-{index+1}.jpg；缺图时降级为现有渐变玻璃徽标 + 线性图标。
// 图片就位后自动淡入覆盖徽标，显示你生成的品牌图标。
export function SolutionIcon({ index, glyph }: { index: number; glyph: string }) {
  const [ok, setOk] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const src = `/solutions/icon-${index + 1}.png`;
  return (
    <div className={`s-icon${loaded ? " has-img" : ""}`}>
      <OfficialIcon glyph={glyph} size={28} />
      {ok && (
        // eslint-disable-next-line @next/next/no-img-element -- 本地静态图，缺图需 onError 降级
        <img
          src={src}
          alt=""
          loading="lazy"
          className={`s-icon-img${loaded ? " loaded" : ""}`}
          onLoad={() => setLoaded(true)}
          onError={() => setOk(false)}
        />
      )}
    </div>
  );
}

// ── About 编号滚动叙事（01–04）──
// 复用 c.about.features（恰为 4 项）。随滚动把视口中心最近的步骤设为 active：
// 该步骤序号高亮、标题加深、描述展开——呼应参考稿 Vectr 左侧步骤交互。
export function OfficialStory({
  steps,
}: {
  steps: { icon: string; title: string; desc: string }[];
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const scroller = getOfficialScroller();
    let raf = 0;
    const compute = () => {
      raf = 0;
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rows = Array.from(wrap.querySelectorAll<HTMLElement>(".story-step"));
      if (!rows.length) return;
      const focus = window.innerHeight * 0.45;
      let best = 0;
      let bestDist = Infinity;
      rows.forEach((r, i) => {
        const rect = r.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        const dist = Math.abs(mid - focus);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      setActive(best);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    compute();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [steps.length]);

  return (
    <div className="story" ref={wrapRef}>
      {steps.map((s, i) => (
        <div
          key={i}
          className={`story-step${i === active ? " active" : ""}`}
          onMouseEnter={() => setActive(i)}
        >
          <span className="story-num">{String(i + 1).padStart(2, "0")}</span>
          <div className="story-body">
            <div className="story-head">
              <span className="story-ic">
                <OfficialIcon glyph={s.icon} size={18} />
              </span>
              <span className="story-title">{s.title}</span>
            </div>
            <p className="story-desc">{s.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── About：01–04 步骤 + 联动的「堆叠景深」图片栈 ──
// 左侧 01–04（实战赋能/产业赋能/商业闭环/国际布局）；右侧四张图片堆叠，当前 active
// 的那张升到最前（scale 大、清晰、发光），其余按距离后退（缩小、位移、模糊、变暗）。
// 鼠标移到某个步骤即把对应视频动到最前——纵深景深变化。视频缺位时优雅降级为蓝/紫
// 渐变占位（文件路径 /solutions/about-1.mp4 … about-4.mp4，稍后补视频自动显示）。
function StackCard({
  index,
  active,
  total,
  glyph,
}: {
  index: number;
  active: number;
  total: number;
  glyph: string;
}) {
  const [ok, setOk] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const rank = (index - active + total) % total; // 0 = 最前
  const tone = index % 2 ? "purple" : "blue";
  const style: React.CSSProperties = {
    zIndex: total - rank,
    transform: `translate(${rank * 13}px, ${rank * 18}px) scale(${1 - rank * 0.07})`,
    filter: rank ? `blur(${rank * 1.1}px)` : "none",
    opacity: 1 - rank * 0.16,
    pointerEvents: rank === 0 ? "auto" : "none",
  };
  // 四个叠加块改为循环视频（about-1.mp4 … about-4.mp4，稍后生成补入）；缺片时降级为
  // 蓝/紫渐变占位 + 浅图标，绝不破版。视频自动播放、静音、循环、内联（移动端不全屏）。
  const src = `/solutions/about-${index + 1}.mp4`;
  return (
    <div className={`stack-card ${tone}${rank === 0 ? " front" : ""}`} style={style}>
      <span className="stack-ghost" aria-hidden>
        <OfficialIcon glyph={glyph} size={46} />
      </span>
      {ok && (
        <video
          src={src}
          className={loaded ? "loaded" : ""}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          aria-hidden
          onLoadedData={() => setLoaded(true)}
          onError={() => setOk(false)}
        />
      )}
    </div>
  );
}

export function OfficialAbout({
  steps,
}: {
  steps: { icon: string; title: string; desc: string }[];
}) {
  const [active, setActive] = useState(0);
  return (
    <div className="about-grid">
      <div className="about-text reveal">
        <div className="story">
          {steps.map((s, i) => (
            <div
              key={i}
              className={`story-step${i === active ? " active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              tabIndex={0}
            >
              <span className="story-num">{String(i + 1).padStart(2, "0")}</span>
              <div className="story-body">
                <div className="story-head">
                  <span className="story-ic">
                    <OfficialIcon glyph={s.icon} size={18} />
                  </span>
                  <span className="story-title">{s.title}</span>
                </div>
                <p className="story-desc">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="about-visual reveal">
        <div className="about-stack">
          {steps.map((s, i) => (
            <StackCard key={i} index={i} active={active} total={steps.length} glyph={s.icon} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── CTA「了解更多」→ 公众号二维码弹窗 ──
// 替代原来的两个跳转按钮。点击弹出浅色苹果风弹窗，展示公众号二维码（扫码关注）。
// 二维码图片放 public/solutions/gongzhong-qr.png；缺图时显示上传提示占位。
function OfficialQrModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [imgOk, setImgOk] = useState(true);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // CTA 容器带 backdrop-filter（为 fixed 创建包含块）+ overflow:hidden，会把弹窗困在框内
  // 并裁掉文字。用 Portal 挂到 .official-root（无 transform/filter，不构成包含块，且保留
  // .official-root .qr-* 样式选择器），让遮罩相对视口铺满、内容完整可见。
  const host = document.querySelector(".official-root") ?? document.body;
  return createPortal(
    <div className="qr-overlay" onClick={onClose}>
      <div className="qr-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="qr-close" aria-label="关闭" onClick={onClose}>
          ×
        </button>
        <div className="qr-badge">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="#fff" aria-hidden>
            <path d="M9.5 4C5.36 4 2 6.69 2 10c0 1.89 1.08 3.56 2.78 4.66l-.74 2.34 2.62-1.45c.74.21 1.52.34 2.34.36-.13-.5-.2-1.02-.2-1.56 0-3.31 3.36-6 7.5-6 .26 0 .51.02.76.04C16.4 5.66 13.27 4 9.5 4zm-3 3a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm6 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM22 14.5c0-2.76-2.91-5-6.5-5s-6.5 2.24-6.5 5 2.91 5 6.5 5c.59 0 1.16-.06 1.7-.18l1.95 1.18-.54-1.74C20.39 17.69 22 16.21 22 14.5zm-9 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm5 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5z" />
          </svg>
        </div>
        <h3>关注公众号，了解更多</h3>
        <p>扫描下方二维码关注 AIVO 公众号，获取 AI 内容生产与品牌曝光方案。</p>
        <div className="qr-img">
          {imgOk ? (
            // eslint-disable-next-line @next/next/no-img-element -- 本地静态二维码图
            <img src="/solutions/WeChat.png" alt="引擎数智 公众号二维码" onError={() => setImgOk(false)} />
          ) : (
            <div className="qr-fallback">
              请上传公众号二维码至
              <br />
              public/solutions/WeChat.png
            </div>
          )}
        </div>
        <div className="qr-note">微信扫一扫 · 关注公众号</div>
      </div>
    </div>,
    host,
  );
}

export function OfficialContactCTA({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-primary btn-lg btn-arrow" onClick={() => setOpen(true)}>
        {label}
      </button>
      <OfficialQrModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
