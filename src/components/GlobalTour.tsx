"use client";

/**
 * GlobalTour — 全站新手引导(路由感知的聚光灯导览)。
 *
 * 与旧的 GuidedTour(只在 inspiration 页、单页 5 步)不同,这个挂在 /agent 布局里,
 * 跨路由存活:每一步可带 `route`,切步时自动 router.push 到该页,再在该页/侧栏上
 * 聚光高亮一个 data-tour 锚点。从「首页(创意工作台)」开始,依次逛 AI 工具 / 数字人 /
 * 视频剪辑 / 我的资产,只讲主干。导览期间通过 tour-bus 把其它弹窗(公众号二维码 /
 * 版本弹窗 / 首次提示)全部压住,互不打架。
 *
 * 触发:首访自动(localStorage szyqai_tour_seen);侧栏「新手教程」→ engintel:open-tour。
 * 品牌锁定:var(--et-accent) / Noto Sans SC。
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { setTourActive } from "@/lib/tour-bus";
import { useIsMobile } from "@/hooks/useIsMobile";

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = "var(--et-accent)";
const CARD = "var(--et-surface)";
const SEEN_KEY = "szyqai_tour_seen";

type TourStep = {
  route?: string; // 该步所在路由;与当前不同则自动跳转
  target: string | null; // data-tour key;null = 居中卡片
  title: string;
  body: string;
  end?: boolean;
};

// 全站主干导览 —— 只讲主要的点。锚点优先用「侧栏导航项」(始终存在,跨页稳),
// 创意页用页面内的 composer / generate 锚点。
const STEPS: TourStep[] = [
  { route: "/agent/inspiration", target: null, title: "👋 欢迎来到 AIVO", body: "花一分钟带你逛一圈,看看能用它做什么。点「开始」继续。" },
  { route: "/agent/inspiration", target: "composer", title: "① 描述你的产品", body: "在这里用大白话写你要生成的图 —— 比如「红色口红,喜庆背景」。不用懂专业词。" },
  { route: "/agent/inspiration", target: "generate", title: "② 一键出图", body: "点这里,十几秒就出图。出图后能继续编辑、直接做视频、或下载。" },
  { route: "/agent/aiTool", target: "nav-aitool", title: "AI 工具", body: "抠图、扩图、换背景、放大、改颜色…常用的图片处理都在这。" },
  { route: "/agent/spokesperson", target: "nav-avatar", title: "数字人口播", body: "上传一段口播 + 脚本,一键生成会说话的数字人视频。" },
  { route: "/agent/clip", target: "nav-clip", title: "视频剪辑", body: "裁剪、拼接、加字幕,把素材剪成成片。" },
  { route: "/agent/asset", target: "nav-asset", title: "我的资产", body: "你生成的所有图片和视频都保存在这里,随时回看。" },
  { route: "/agent/inspiration", target: null, title: "🎉 逛完啦!", body: "开始创作吧。想再看一遍,点左下角「新手教程」。", end: true },
];

type Rect = { top: number; left: number; width: number; height: number };

export default function GlobalTour() {
  const [active, setActive] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const isMobile = useIsMobile();

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;
  const isFirst = stepIdx === 0;
  const total = STEPS.length;

  const start = useCallback(() => {
    setStepIdx(0);
    setActive(true);
    setTourActive(true);
  }, []);

  const finish = useCallback(() => {
    setActive(false);
    setStepIdx(0);
    setTourActive(false);
    try { localStorage.setItem(SEEN_KEY, "1"); } catch {}
  }, []);

  // 首访自动开;读 mounted 防 SSR。
  useEffect(() => {
    setMounted(true);
    try {
      if (!localStorage.getItem(SEEN_KEY)) {
        const id = window.setTimeout(start, 600);
        return () => window.clearTimeout(id);
      }
    } catch {}
  }, [start]);

  // 侧栏「新手教程」→ 重开。
  useEffect(() => {
    function onOpen() { start(); }
    window.addEventListener("engintel:open-tour", onOpen);
    return () => window.removeEventListener("engintel:open-tour", onOpen);
  }, [start]);

  // 安全网:卸载时务必解除 tour-active(否则弹窗会被永久压住)。
  useEffect(() => () => setTourActive(false), []);

  // 切步时:若该步在别的路由 → 跳转。
  useEffect(() => {
    if (!active) return;
    if (step.route && pathname !== step.route) router.push(step.route);
  }, [active, step.route, pathname, router]);

  // 算目标锚点位置。导航后元素可能要等几帧才出现 → 多次重试。
  const recompute = useCallback(() => {
    if (!active) return;
    const key = step?.target;
    if (!key) { setTargetRect(null); return; }
    const el = document.querySelector<HTMLElement>(`[data-tour="${key}"]`);
    if (!el) { setTargetRect(null); return; }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { setTargetRect(null); return; }
    setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [active, step]);

  useEffect(() => {
    if (!active) return;
    recompute();
    // 跨路由 / 面板展开后元素才出现 → 在 ~2s 内多次补算。
    const ts = [80, 300, 600, 1000, 1500, 2000].map((ms) => window.setTimeout(recompute, ms));
    window.addEventListener("resize", recompute);
    window.addEventListener("scroll", recompute, true);
    return () => {
      ts.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("resize", recompute);
      window.removeEventListener("scroll", recompute, true);
    };
  }, [active, stepIdx, pathname, recompute]);

  // 导览期间锁背景滚动。
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [active]);

  const next = useCallback(() => {
    if (isLast) { finish(); return; }
    setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
  }, [isLast, finish]);

  const prev = useCallback(() => setStepIdx((i) => Math.max(i - 1, 0)), []);

  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft") prev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, finish, next, prev]);

  if (!mounted || !active) return null;

  const PAD = 8;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const BUBBLE_W = Math.min(340, vw - 32);

  let bubbleStyle: React.CSSProperties;
  if (!targetRect) {
    bubbleStyle = { top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: BUBBLE_W };
  } else if (isMobile) {
    bubbleStyle = { bottom: 88, left: "50%", transform: "translateX(-50%)", width: BUBBLE_W };
  } else {
    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const BUBBLE_EST_H = 190;
    const placeBelow = spaceBelow > BUBBLE_EST_H + 24;
    // 锚点在最左(侧栏)时,把气泡放到锚点右侧,避免压住侧栏。
    let left = targetRect.left + targetRect.width + PAD + 14;
    if (left + BUBBLE_W > vw - 16) left = targetRect.left; // 放不下就回退到左对齐
    if (left + BUBBLE_W > vw - 16) left = vw - 16 - BUBBLE_W;
    if (left < 16) left = 16;
    const top = placeBelow
      ? targetRect.top
      : Math.max(16, Math.min(targetRect.top, vh - BUBBLE_EST_H - 16));
    bubbleStyle = { top, left, width: BUBBLE_W };
  }

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 1300, fontFamily: FONT }}
      onClick={(e) => { if (e.target === e.currentTarget) next(); }}
    >
      {targetRect ? (
        <div
          style={{
            position: "fixed",
            top: targetRect.top - PAD,
            left: targetRect.left - PAD,
            width: targetRect.width + PAD * 2,
            height: targetRect.height + PAD * 2,
            borderRadius: 12,
            boxShadow: `0 0 0 9999px rgba(8,8,18,0.74)`,
            border: `2px solid ${PURPLE}`,
            outline: `1px solid ${PURPLE}55`,
            pointerEvents: "none",
            transition: "top 0.2s ease, left 0.2s ease, width 0.2s ease, height 0.2s ease",
            animation: "tourSpotPulse 1.8s ease-in-out infinite",
          }}
        />
      ) : (
        <div style={{ position: "fixed", inset: 0, background: "rgba(8,8,18,0.74)", pointerEvents: "none" }} />
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          ...bubbleStyle,
          background: CARD,
          border: `1px solid ${PURPLE}55`,
          borderRadius: 16,
          padding: 18,
          boxShadow: `0 18px 50px rgba(0,0,0,0.6), 0 0 0 1px ${PURPLE}22`,
          color: "var(--et-text)",
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span
            style={{
              fontSize: 11, fontWeight: 700, color: "var(--et-accent-soft)",
              background: `${PURPLE}22`, border: `1px solid ${PURPLE}44`,
              borderRadius: 999, padding: "2px 9px",
            }}
          >
            {stepIdx + 1} / {total}
          </span>
          {!isLast && (
            <button
              onClick={finish}
              style={{ background: "none", border: "none", color: "var(--et-text-subtle)", fontSize: 12.5, cursor: "pointer", fontFamily: FONT, padding: 2 }}
            >
              跳过
            </button>
          )}
        </div>

        <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, marginBottom: 8, color: "var(--et-text)" }}>
          {step.title}
        </div>
        <div style={{ fontSize: 14, lineHeight: 1.6, color: "var(--et-text-muted)", marginBottom: 16 }}>
          {step.body}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {!isFirst && (
            <button
              onClick={prev}
              style={{ flex: "0 0 auto", padding: "9px 16px", background: "transparent", border: "1px solid var(--et-border-strong)", borderRadius: 10, color: "var(--et-text-muted)", fontSize: 13, cursor: "pointer", fontFamily: FONT }}
            >
              上一步
            </button>
          )}
          <button
            onClick={next}
            style={{ flex: 1, padding: "10px 0", background: `linear-gradient(135deg, ${PURPLE}, var(--et-accent-soft))`, border: "none", borderRadius: 10, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: FONT, boxShadow: `0 4px 16px ${PURPLE}44` }}
          >
            {isFirst ? "开始 ▶" : isLast ? "知道了" : "下一步"}
          </button>
        </div>
      </div>
    </div>
  );
}
