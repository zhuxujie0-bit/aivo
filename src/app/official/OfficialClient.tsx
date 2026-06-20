"use client";

import { useEffect, useRef, useState } from "react";

// 官网客户端交互层：固定视频背景 + 粒子画布 + 网格背景 + 导航滚动态 + 滚动揭示 + 移动菜单。
// 从原 HTML 的 <script> 移植，React 化（避免直接操作全局 DOM）。
//
// 渲染：固定定位的视频/画布/网格 + 顶部导航。导航链接通过 data-scroll 锚点平滑滚动。
// 移动菜单状态由本组件持有。

// 固定全屏「滚动逐帧」背景（参考稿 scroll-scrubbed video）：一朵花随页面下滚而盛开。
// 本地 same-origin mp4 可被逐帧抽取（不像 Mux HLS），故能精确按滚动进度切帧。
// 机制：抽帧到 ImageBitmap[] → rAF 里按滚动进度 round 到某帧 → cover 方式画到 canvas。
// 兜底链：抽帧未就绪时下面的 <video> 环境循环播放；移动端也照样抽帧滚动盛开，只是用
// 更少帧数 + 更小解码尺寸以省内存/CPU。仅 reduce-motion 才停在首帧不动。滚动容器是
// body（见 getOfficialScroller）。
const BLOOM_SRC = "/videos/official-bloom.mp4";

export function OfficialVideoBg() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ambient, setAmbient] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const isSmall = window.matchMedia?.("(max-width: 768px)").matches;

    // 仅 reduce-motion：不抽帧、不滚动切帧；让 <video> 停在首帧当静态背景。
    if (reduceMotion) {
      setAmbient(true);
      video.pause();
      return;
    }

    let frames: ImageBitmap[] = [];
    let framesReady = false;
    let lastIdx = -1;
    let raf = 0;
    let cancelled = false;
    const scroller = getOfficialScroller();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const w = Math.round(window.innerWidth * dpr);
      const h = Math.round(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        lastIdx = -1; // 尺寸变了需重绘当前帧
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const progress = () => {
      const max = scroller.scrollHeight - scroller.clientHeight;
      if (max <= 0) return 0;
      return Math.min(1, Math.max(0, (scroller.scrollTop || window.scrollY) / max));
    };

    const drawCover = (bmp: ImageBitmap) => {
      const cw = canvas.width;
      const ch = canvas.height;
      const s = Math.max(cw / bmp.width, ch / bmp.height);
      const dw = bmp.width * s;
      const dh = bmp.height * s;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(bmp, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    };

    const tick = () => {
      if (cancelled) return;
      if (framesReady && frames.length) {
        const idx = Math.round(progress() * (frames.length - 1));
        if (idx !== lastIdx) {
          lastIdx = idx;
          if (frames[idx]) drawCover(frames[idx]);
        }
      }
      raf = requestAnimationFrame(tick);
    };

    const extract = async () => {
      try {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.preload = "auto";
        v.crossOrigin = "anonymous";
        v.src = BLOOM_SRC;
        await new Promise<void>((res, rej) => {
          v.onloadedmetadata = () => res();
          v.onerror = () => rej(new Error("metadata"));
          setTimeout(() => rej(new Error("timeout")), 15000);
        });
        // 移动端用更小解码尺寸 + 更少帧数，控内存/CPU（约 36 帧 ×640 宽 ≈ 30MB 上限）；
        // 桌面更精细。
        const maxDecode = isSmall ? 640 : 1280;
        const scale = Math.min(1, maxDecode / v.videoWidth);
        const sw = Math.round(v.videoWidth * scale);
        const sh = Math.round(v.videoHeight * scale);
        const count = isSmall
          ? Math.max(20, Math.min(36, Math.round(v.duration * 5)))
          : Math.max(36, Math.min(96, Math.round(v.duration * 12)));
        for (let i = 0; i < count && !cancelled; i++) {
          const t = (i / (count - 1)) * (v.duration - 0.05);
          v.currentTime = t;
          await new Promise<void>((res, rej) => {
            const onSeeked = () => {
              v.removeEventListener("seeked", onSeeked);
              res();
            };
            v.addEventListener("seeked", onSeeked);
            setTimeout(() => {
              v.removeEventListener("seeked", onSeeked);
              rej(new Error("seek"));
            }, 3000);
          });
          frames.push(await createImageBitmap(v, { resizeWidth: sw, resizeHeight: sh }));
        }
        if (frames.length && !cancelled) {
          framesReady = true;
          lastIdx = -1;
          canvas.style.opacity = "1"; // 逐帧就绪：显示 canvas，淡出环境视频
          video.style.opacity = "0";
        }
      } catch {
        // 抽帧失败：保持环境视频循环播放（已在播）。
      }
    };

    // 环境视频先播，抽帧就绪后接管。
    setAmbient(true);
    video.play?.().catch(() => {});
    tick();
    extract();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      frames.forEach((f) => f.close?.());
      frames = [];
    };
  }, []);

  return (
    <div className="official-video-bg" aria-hidden>
      <canvas ref={canvasRef} className="official-video-canvas" />
      <video
        ref={videoRef}
        className={`official-video-el${ambient ? " ready" : ""}`}
        src={BLOOM_SRC}
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
      />
      <div className="official-video-scrim" />
    </div>
  );
}

export function OfficialBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let W = 0;
    let H = 0;
    let raf = 0;

    const resize = () => {
      W = c.width = window.innerWidth;
      H = c.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    type Pt = { x: number; y: number; vx: number; vy: number; r: number; a: number };
    const make = (): Pt => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      r: Math.random() * 1.5 + 0.5,
      a: Math.random() * 0.4 + 0.1,
    });
    const particles: Pt[] = Array.from({ length: 60 }, make);

    const loop = () => {
      ctx.clearRect(0, 0, W, H);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(150,180,210,${p.a})`;
        ctx.fill();
      }
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 130) {
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = `rgba(90,147,196,${0.08 * (1 - d / 130)})`;
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  // 滚动揭示：观察 .reveal（模糊上浮）与 .reveal-mask（遮罩横扫），进入视口分别加
  // .visible / .unmasked。两个类互不干扰，CSS 各取所需，故进入时一并加上即可。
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
      { threshold: 0.1 },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  return (
    <>
      <div className="grid-bg" aria-hidden />
      <canvas ref={canvasRef} className="particle-canvas" aria-hidden />
    </>
  );
}

// /official 的滚动容器是 <body>，不是 window —— 全局 globals.css 的 `html,body{height:100%}`
// 把 html 钳在视口高度（不滚动），溢出落到 body。所以 `window.scrollTo` / `window.scrollY`
// 在本页一律无效，必须作用于真正的滚动容器。优先取真正可滚动的 scrollingElement，
// 否则回退到 body（当前布局即 body）。
export function getOfficialScroller(): HTMLElement {
  const se = document.scrollingElement;
  if (se instanceof HTMLElement && se.scrollHeight > se.clientHeight) return se;
  return document.body;
}

// 平滑滚动到锚点。target 为站内 id；http(s)/mailto 直接跳。
// 用容器无关的 scrollIntoView（自动滚动正确的祖先容器）；固定导航栏的顶部偏移
// 由 site.css 的 `scroll-margin-top` 处理，不再手算 window 偏移。
export function scrollToSection(target: string) {
  if (/^(https?:|mailto:)/i.test(target)) {
    window.open(target, target.startsWith("mailto:") ? "_self" : "_blank");
    return;
  }
  const el = document.getElementById(target);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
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
    // 滚动发生在 body（见 getOfficialScroller 注释），window 的 scroll 事件不会触发，
    // 故监听真正的滚动容器；同时保留 window 兜底，以防未来布局改为 window 滚动。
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

// 站内锚点链接（用于 hero / cta / footer 链接）。渲染成 <a>（无 href，onClick 滚动），
// 这样能继承官网 CSS 里基于 a 标签的链接/按钮样式（与原 HTML 的 <a onClick> 一致）。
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
