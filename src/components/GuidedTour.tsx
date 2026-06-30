"use client";

/**
 * GuidedTour — 自建交互式聚光灯新手引导(无重依赖,品牌锁定)。
 *
 * 设计稿: .team/design-specs/guided-onboarding-tour.md
 *
 * 机制:
 *  - 半透明遮罩盖全屏 + 聚光灯:在当前目标元素的 bounding rect 上挖一个高亮框
 *    (透明洞 + 超大 box-shadow 把四周压暗),目标元素本身仍可见/可点。
 *  - 目标旁弹气泡:大字白话说明 + 上一步/下一步/跳过 + 步数。气泡按目标位置
 *    自动放上/下,靠近屏幕边时翻转;移动端气泡贴底部。
 *  - 目标用 page.tsx 上的 data-tour="<key>" 定位;window resize/scroll 时重算。
 *
 * 触发:
 *  - 首次自动:localStorage 无 szyqai_tour_seen → 自动开;走完/跳过写 1。
 *  - 重看:侧栏「新手教程」dispatch window 事件 engintel:open-tour → 重开。
 *  - 视频迷你引导:首次切到「视频生成」(engine prop 变化)→ 2 步,localStorage
 *    szyqai_tour_video_seen。
 *
 * 品牌锁定:#0d0d1a / #111118 / #1a1a2e / var(--et-accent) / Noto Sans SC。
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { isTourActive, setTourActive } from "@/lib/tour-bus";

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = "var(--et-accent)";
const CARD = "var(--et-surface)";

// localStorage keys (defaults — callers may override the main key via the
// `seenKey` prop so different pages can run their own one-time tours).
const SEEN_KEY = "szyqai_tour_seen";
const VIDEO_SEEN_KEY = "szyqai_tour_video_seen";

// 一个引导步骤。target 为 null = 居中卡片(不指元素)。
export type TourStep = {
  target: string | null; // data-tour key
  title: string;
  body: string;
  // 结束步的两个按钮(可选)。primary 触发 onFillExample。
  endPrimary?: string;
  endSecondary?: string;
};

// 主流程(图片生成)5 步,文案照设计稿 §3。
const MAIN_STEPS: TourStep[] = [
  {
    target: null,
    title: "👋 欢迎!",
    body: "我用 4 步带你做出第一张产品图,跟着点就行,很简单。",
  },
  {
    target: "composer",
    title: "① 写你卖的东西",
    body: "在这儿写你卖的东西 —— 比如「红色口红,喜庆背景」。说人话就行,不用懂专业词。",
  },
  {
    target: "ecomtype",
    title: "② 选你在哪卖货",
    body: "选你在哪卖货(亚马逊 / 淘宝…)。AI 会按这个平台的风格出图,图上的文字也会自动用对应语言(亚马逊出英文、淘宝出中文)。",
  },
  {
    target: "pills",
    title: "③ 想更精准(可跳过)",
    body: "想更精准,可以挑「类型」「风格」。不挑也行,AI 有默认。",
  },
  {
    target: "generate",
    title: "④ 点这里出图",
    body: "点这里!等十几秒就出图。出图后能「继续编辑」「直接做视频」「下载」。",
  },
  {
    target: null,
    title: "🎉 就这么简单!",
    body: "想再看一遍,点左下角「新手教程」。要不要现在试一张?",
    endPrimary: "✨ 填个示例帮我试一张",
    endSecondary: "我自己来",
  },
];

// 视频迷你引导 2 步,文案照设计稿 §5。不指元素,居中即可。
const VIDEO_STEPS: TourStep[] = [
  {
    target: null,
    title: "🎬 视频也一样",
    body: "写镜头 / 动作,或上传一张图让它动起来。",
  },
  {
    target: null,
    title: "⏳ 耐心等一下",
    body: "视频要几分钟,出来后能放大全屏 + 导出。",
  },
];

type Rect = { top: number; left: number; width: number; height: number };

type Props = {
  /** 当前引擎(图片生成 / 视频生成 / 智能体模式),用于检测首次切到视频。 */
  engine?: string;
  /** 是否移动端(气泡贴底)。 */
  isMobile?: boolean;
  /** 空状态(没生成过任何东西)→ 显示「第一次用?」轻提示。 */
  showFirstTimeHint?: boolean;
  /** 「填个示例」回调:把生成框填上示例(不自动点生成)。 */
  onFillExample?: () => void;
  /** 自定义主流程步骤(留空则用内置 inspiration 步骤)。 */
  steps?: TourStep[];
  /** 自定义「已看」localStorage key(留空则用全站默认 szyqai_tour_seen)。 */
  seenKey?: string;
};

export default function GuidedTour({ engine, isMobile = false, showFirstTimeHint = false, onFillExample, steps, seenKey }: Props) {
  // Resolve the active main-flow step set + its one-time "seen" key. Defaults
  // keep the original inspiration behavior so existing callers are unaffected.
  const mainSteps = steps ?? MAIN_STEPS;
  const resolvedSeenKey = seenKey ?? SEEN_KEY;
  // 当前激活的流程(主流程或视频),null = 不显示。
  const [activeFlow, setActiveFlow] = useState<"main" | "video" | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  // 当前目标元素的位置(视口坐标),null = 找不到元素 → 居中显示。
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  // 已挂载(避免 SSR 读 localStorage / window)。
  const [mounted, setMounted] = useState(false);
  // 记录视频引导是否已检测过(防止 engine 多次相等时重复触发)。
  const videoSeenRef = useRef(false);

  const flowSteps = activeFlow === "video" ? VIDEO_STEPS : mainSteps;
  const step = flowSteps[stepIdx];
  const isLast = stepIdx === flowSteps.length - 1;
  const isFirst = stepIdx === 0;

  // ── 启动 / 结束 ───────────────────────────────────────────────────────────
  const startMain = useCallback(() => {
    setActiveFlow("main");
    setStepIdx(0);
    setTourActive(true); // 压住其它弹窗,避免与其它引导/弹窗打架
  }, []);

  const finishMain = useCallback(() => {
    setActiveFlow(null);
    setStepIdx(0);
    setTourActive(false);
    try { localStorage.setItem(resolvedSeenKey, "1"); } catch {}
  }, [resolvedSeenKey]);

  const finishVideo = useCallback(() => {
    setActiveFlow(null);
    setStepIdx(0);
    setTourActive(false);
    try { localStorage.setItem(VIDEO_SEEN_KEY, "1"); } catch {}
  }, []);

  const finishCurrent = useCallback(() => {
    if (activeFlow === "video") finishVideo();
    else finishMain();
  }, [activeFlow, finishVideo, finishMain]);

  // 挂载:首访自动开主流程;读取视频引导已看状态。
  useEffect(() => {
    setMounted(true);
    try {
      if (localStorage.getItem(VIDEO_SEEN_KEY) === "1") videoSeenRef.current = true;
      if (!localStorage.getItem(resolvedSeenKey)) {
        // 延迟 >全站 GlobalTour 的 600ms 自启,并在触发时检查没有其它引导在跑,
        // 避免新用户首次直接落在本页时两套引导同时弹出。
        const id = window.setTimeout(() => {
          if (!isTourActive()) startMain();
        }, 800);
        return () => window.clearTimeout(id);
      }
    } catch {}
  }, [resolvedSeenKey, startMain]);

  // 卸载兜底:本组件是页面级子节点(GlobalTour 才在常驻 layout 里)。若用户在引导
  // 进行中切走页面,必须清掉 tour-active 标志,否则会全局压住 微信扫码/版本弹窗/首访提示。
  useEffect(() => () => { setTourActive(false); }, []);

  // 侧栏「新手教程」→ window 事件重开主流程。
  useEffect(() => {
    function onOpen() { startMain(); }
    window.addEventListener("engintel:open-tour", onOpen);
    return () => window.removeEventListener("engintel:open-tour", onOpen);
  }, [startMain]);

  // 首次切到「视频生成」→ 弹视频迷你引导(仅当主流程没在跑时)。
  useEffect(() => {
    if (!mounted) return;
    if (engine !== "视频生成") return;
    if (videoSeenRef.current) return;
    videoSeenRef.current = true; // 立刻置位,防重复
    if (activeFlow === null && !isTourActive()) {
      setActiveFlow("video");
      setStepIdx(0);
      setTourActive(true);
    }
    // 若主流程正在跑,标记已看即可(不打断主流程);下次进视频不再弹。
  }, [engine, mounted, activeFlow]);

  // ── 定位:算当前目标元素的 bounding rect ──────────────────────────────────
  const recompute = useCallback(() => {
    if (!activeFlow) return;
    const key = step?.target;
    if (!key) { setTargetRect(null); return; }
    const el = document.querySelector<HTMLElement>(`[data-tour="${key}"]`);
    if (!el) { setTargetRect(null); return; }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { setTargetRect(null); return; }
    setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [activeFlow, step]);

  // 每步切换 / resize / scroll 时重算位置。
  useEffect(() => {
    if (!activeFlow) return;
    recompute();
    // 元素可能在面板展开后才出现 → 短暂轮询几帧补齐定位。
    const t1 = window.setTimeout(recompute, 60);
    const t2 = window.setTimeout(recompute, 220);
    window.addEventListener("resize", recompute);
    window.addEventListener("scroll", recompute, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", recompute);
      window.removeEventListener("scroll", recompute, true);
    };
  }, [activeFlow, stepIdx, recompute]);

  // 引导期间锁住背景滚动。
  useEffect(() => {
    if (!activeFlow) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [activeFlow]);

  // ── 导航 ───────────────────────────────────────────────────────────────────
  const next = useCallback(() => {
    if (isLast) { finishCurrent(); return; }
    setStepIdx((i) => Math.min(i + 1, flowSteps.length - 1));
  }, [isLast, finishCurrent, flowSteps.length]);

  const prev = useCallback(() => {
    setStepIdx((i) => Math.max(i - 1, 0));
  }, []);

  // Esc 跳过。
  useEffect(() => {
    if (!activeFlow) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finishCurrent();
      else if (e.key === "ArrowRight" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft") prev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeFlow, finishCurrent, next, prev]);

  // ── 「第一次用?」空状态轻提示(非引导态) ────────────────────────────────
  if (!mounted) return null;

  if (!activeFlow) {
    if (!showFirstTimeHint) return null;
    // 轻提示:右下角(避开侧栏 + 移动端底栏),点击重开引导。
    return (
      <button
        onClick={startMain}
        style={{
          position: "fixed",
          bottom: isMobile ? 76 : 22,
          right: isMobile ? 12 : 22,
          zIndex: 1200,
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "9px 14px",
          background: CARD,
          border: `1px solid ${PURPLE}66`,
          borderRadius: 999,
          color: "var(--et-text)",
          fontSize: 12.5,
          fontWeight: 600,
          fontFamily: FONT,
          cursor: "pointer",
          boxShadow: `0 6px 22px rgba(0,0,0,0.45), 0 0 0 1px ${PURPLE}22`,
          animation: "tourHintPulse 2.4s ease-in-out infinite",
        }}
      >
        <span style={{ fontSize: 14 }}>👋</span>
        第一次用?点这看教程
      </button>
    );
  }

  const PAD = 8; // 高亮框比目标外扩一圈,呼吸感
  const total = flowSteps.length;

  // 气泡几何:有目标 → 贴目标上/下;无目标 / 移动端 → 居中或贴底。
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const BUBBLE_W = Math.min(340, vw - 32);

  // 计算气泡定位样式。
  let bubbleStyle: React.CSSProperties;
  if (!targetRect) {
    // 居中卡片(欢迎 / 结束 / 视频引导)。
    bubbleStyle = {
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      width: BUBBLE_W,
    };
  } else if (isMobile) {
    // 移动端:气泡贴底,避免遮挡高亮区也避开底栏。
    bubbleStyle = {
      bottom: 88,
      left: "50%",
      transform: "translateX(-50%)",
      width: BUBBLE_W,
    };
  } else {
    // 桌面:优先放目标下方;若下方空间不足则翻到上方。
    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const BUBBLE_EST_H = 190;
    const placeBelow = spaceBelow > BUBBLE_EST_H + 24;
    // 水平:与目标左对齐,但夹在视口内。
    let left = targetRect.left;
    if (left + BUBBLE_W > vw - 16) left = vw - 16 - BUBBLE_W;
    if (left < 16) left = 16;
    if (placeBelow) {
      bubbleStyle = { top: targetRect.top + targetRect.height + PAD + 14, left, width: BUBBLE_W };
    } else {
      bubbleStyle = { top: Math.max(16, targetRect.top - PAD - 14 - BUBBLE_EST_H), left, width: BUBBLE_W };
    }
  }

  return (
    <div
      // 遮罩根:固定全屏,拦截点击(防止误触背景)。点击空白处 = 下一步。
      style={{ position: "fixed", inset: 0, zIndex: 1300, fontFamily: FONT }}
      onClick={(e) => { if (e.target === e.currentTarget) next(); }}
    >
      {/* 聚光灯:透明洞 + 超大 box-shadow 压暗四周。无目标时整屏压暗。 */}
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

      {/* 气泡卡片 */}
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
        {/* 步数 + 跳过 */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--et-accent-soft)",
              background: `${PURPLE}22`,
              border: `1px solid ${PURPLE}44`,
              borderRadius: 999,
              padding: "2px 9px",
            }}
          >
            {stepIdx + 1} / {total}
          </span>
          {/* 结束步无「跳过」(已经在结尾) */}
          {!isLast && (
            <button
              onClick={finishCurrent}
              style={{
                background: "none",
                border: "none",
                color: "var(--et-text-subtle)",
                fontSize: 12.5,
                cursor: "pointer",
                fontFamily: FONT,
                padding: 2,
              }}
            >
              跳过
            </button>
          )}
        </div>

        {/* 标题(大字) */}
        <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, marginBottom: 8, color: "var(--et-text)" }}>
          {step.title}
        </div>
        {/* 正文(白话) */}
        <div style={{ fontSize: 14, lineHeight: 1.6, color: "var(--et-text-muted)", marginBottom: 16 }}>
          {step.body}
        </div>

        {/* 按钮区 */}
        {isLast && step.endPrimary ? (
          // 结束步:填个示例 / 我自己来
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button
              onClick={() => { onFillExample?.(); finishCurrent(); }}
              style={{
                width: "100%",
                padding: "11px 0",
                background: `linear-gradient(135deg, ${PURPLE}, var(--et-accent-soft))`,
                border: "none",
                borderRadius: 11,
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: FONT,
                boxShadow: `0 4px 18px ${PURPLE}55`,
              }}
            >
              {step.endPrimary}
            </button>
            <button
              onClick={finishCurrent}
              style={{
                width: "100%",
                padding: "10px 0",
                background: "transparent",
                border: "1px solid var(--et-border-strong)",
                borderRadius: 11,
                color: "var(--et-text-muted)",
                fontSize: 13.5,
                cursor: "pointer",
                fontFamily: FONT,
              }}
            >
              {step.endSecondary ?? "我自己来"}
            </button>
          </div>
        ) : (
          // 常规步:上一步 / 下一步(或 开始)
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {!isFirst && (
              <button
                onClick={prev}
                style={{
                  flex: "0 0 auto",
                  padding: "9px 16px",
                  background: "transparent",
                  border: "1px solid var(--et-border-strong)",
                  borderRadius: 10,
                  color: "var(--et-text-muted)",
                  fontSize: 13,
                  cursor: "pointer",
                  fontFamily: FONT,
                }}
              >
                上一步
              </button>
            )}
            <button
              onClick={next}
              style={{
                flex: 1,
                padding: "10px 0",
                background: `linear-gradient(135deg, ${PURPLE}, var(--et-accent-soft))`,
                border: "none",
                borderRadius: 10,
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: FONT,
                boxShadow: `0 4px 16px ${PURPLE}44`,
              }}
            >
              {isFirst && activeFlow === "main" ? "开始 ▶" : isLast ? "知道了" : "下一步"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
