import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content-store";
import { OfficialNav } from "../OfficialClient";
import { OfficialFooter } from "../Footer";
import "../site.css";

// 「关于我们」企业全景介绍页（CMS 驱动导航/页脚，正文为公司简介定稿）。
// 顶部导航与页脚的「关于我们」均链接到本页（/official/about）。

export const metadata: Metadata = {
  title: "关于我们 — 宁波引擎数智人工智能有限公司",
  description:
    "宁波引擎数智人工智能有限公司：产业 AI 落地型服务商、一站式企业数智化增长解决方案提供商。构建企业智脑、GEO 精准获客、AI 商学院、AIGC & 数字人四大核心业务板块。",
};

export const dynamic = "force-dynamic";

const BIZ = [
  {
    tag: "01",
    name: "企业智脑",
    en: "Enterprise Brain",
    desc: "打通全域数据，把零散流程与老师傅经验沉淀为可复用的数字资产与企业级智能体；含 Synix 全球大模型统一接口站，免 VPN 直连 OpenAI、Claude、Gemini 与国内主流大模型。",
    tags: ["智能排产 · 质检 · 调机会诊", "酒店/商管智慧大脑", "部门级智能体", "Synix 统一接口"],
  },
  {
    tag: "02",
    name: "GEO 精准获客",
    en: "Generative Engine Optimization",
    desc: "继 SEO 之后的全新获客范式。当用户从「上网搜索」转向「直接问 AI」，帮企业在豆包、Kimi、文心等生成式引擎中被优先识别、引用与推荐，抢占 AI 时代的流量新入口。",
    tags: ["低成本", "高精准", "广曝光", "可量化复盘"],
  },
  {
    tag: "03",
    name: "AI 商学院",
    en: "AI Business School",
    desc: "覆盖决策层与执行层的双轨赋能：为企业家/高管做 AI 视野赋能与转型战略，为在岗员工与职场新人培育「懂 AI、会实操、能落地」的数字蓝领，补齐产业数智化人才缺口。",
    tags: ["企业家 AI 视野", "数字蓝领培育", "落地化课程"],
  },
  {
    tag: "04",
    name: "AIGC & 数字人",
    en: "Content & Digital Human",
    desc: "以 AIGC + 数字人技术搭建低成本、可规模化的内容生产与品牌表达体系；核心产品 Aivo 电商内容智能体，把商品图、营销视频与数字人直播压缩为「一句话、一张图」即可批量产出。",
    tags: ["文生图 · 图生视频", "7×24 数字人直播", "多平台分发", "Aivo 智能体"],
  },
];

const POINTS = [
  { t: "四大业务协同", d: "企业智脑用好 AI、GEO 用 AI 获客、AIGC & 数字人做内容、AI 商学院补认知与人才，各司其职、彼此支撑。" },
  { t: "场景化落地能力", d: "深耕浙江与长三角的制造、企服、商贸场景，所有方案可落地、可量化、可复盘、可增值。" },
  { t: "双基因团队", d: "全球前沿技术视野 × 中国产业落地基因，既懂最前沿的 AI，也懂中国制造的真实痛点。" },
  { t: "高性价比实效", d: "分层服务、精准适配——大企业转型有深度、小企业转型有门槛、所有客户服务有效果。" },
  { t: "趋势化先发", d: "精准预判 AI 产业迭代节奏，提前布局刚需赛道，助客户从被动跟风走向主动领跑。" },
];

const ROADMAP = [
  { phase: "短期", theme: "夯实根基", detail: "深耕宁波本土，打磨标准化、可复制的四大业务产品体系，积累标杆客户案例，打造区域数智化服务口碑。" },
  { phase: "中期", theme: "辐射扩张", detail: "以长三角为核心辐射全国，建立分层客户服务体系，打造「技术 + 增长 + 人才」差异化壁垒。" },
  { phase: "长期", theme: "生态布局", detail: "构建完整的产业 AI 数智生态，打通转型、获客、内容数字人、人才培育全产业链，赋能实体经济高质量发展。" },
];

function glass(text: string, kw: string) {
  const i = text.indexOf(kw);
  if (i === -1) return text;
  return (
    <>
      {text.slice(0, i)}
      <span className="hl-glass">{kw}</span>
      {text.slice(i + kw.length)}
    </>
  );
}

export default async function OfficialAboutPage() {
  const c = await getSiteContent();
  const navLinks = c.nav.links.map((l) =>
    /^(https?:|mailto:|\/)/i.test(l.target) ? l : { ...l, target: `/official#${l.target}` },
  );

  return (
    <div className="official-root ab-dark-page">
      {/* ── 深色主题全局内联样式 ── */}
      <style>{`
        /* ===== 深色 Hero 区域 ===== */
        .official-root.ab-dark-page .ab-dark-hero {
          position: relative;
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          padding: 120px 0 80px;
          background: linear-gradient(180deg, #020510 0%, #060b1a 25%, #0a1428 65%, #0d1a3a 100%);
        }
        .official-root.ab-dark-page .ab-dark-hero::before {
          content: "";
          position: absolute;
          top: 0; left: 0; right: 0; bottom: 0;
          background:
            radial-gradient(ellipse 80% 50% at 50% 15%, rgba(58, 91, 255, 0.18), transparent 70%),
            radial-gradient(ellipse 60% 40% at 80% 85%, rgba(107, 78, 255, 0.12), transparent 60%),
            radial-gradient(ellipse 50% 35% at 20% 75%, rgba(58, 91, 255, 0.08), transparent 55%);
          pointer-events: none;
          z-index: 1;
        }

        /* 3D 粒子星空 Canvas */
        #ab-starfield {
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          z-index: 0;
          pointer-events: none;
        }

        /* ===== CSS 3D 旋转立方体 ===== */
        .official-root.ab-dark-page .ab-cube-scene {
          width: 100px;
          height: 100px;
          perspective: 600px;
          margin: 0 auto 40px;
          position: relative;
          z-index: 2;
        }
        .official-root.ab-dark-page .ab-cube {
          width: 100%;
          height: 100%;
          position: relative;
          transform-style: preserve-3d;
          animation: abCubeSpin 14s infinite linear;
        }
        @keyframes abCubeSpin {
          from { transform: rotateX(-12deg) rotateY(0deg); }
          to { transform: rotateX(-12deg) rotateY(360deg); }
        }
        .official-root.ab-dark-page .ab-cube-face {
          position: absolute;
          width: 100px;
          height: 100px;
          background: rgba(58, 91, 255, 0.1);
          border: 1px solid rgba(58, 91, 255, 0.35);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 18px;
          font-weight: 700;
          color: rgba(255, 255, 255, 0.85);
          border-radius: 14px;
          box-shadow: 0 0 30px rgba(58, 91, 255, 0.15);
          text-shadow: 0 0 10px rgba(58, 91, 255, 0.5);
        }
        .official-root.ab-dark-page .ab-cube-front  { transform: translateZ(50px); background: rgba(58, 91, 255, 0.15); }
        .official-root.ab-dark-page .ab-cube-back   { transform: translateZ(-50px) rotateY(180deg); background: rgba(107, 78, 255, 0.12); }
        .official-root.ab-dark-page .ab-cube-left   { transform: translateX(-50px) rotateY(-90deg); background: rgba(58, 91, 255, 0.1); }
        .official-root.ab-dark-page .ab-cube-right  { transform: translateX(50px) rotateY(90deg); background: rgba(107, 78, 255, 0.1); }
        .official-root.ab-dark-page .ab-cube-top    { transform: translateY(-50px) rotateX(90deg); background: rgba(58, 91, 255, 0.13); }
        .official-root.ab-dark-page .ab-cube-bottom { transform: translateY(50px) rotateX(-90deg); background: rgba(107, 78, 255, 0.13); }

        /* ===== Hero 文字 ===== */
        .official-root.ab-dark-page .ab-dark-hero-inner {
          position: relative;
          z-index: 2;
          text-align: center;
          max-width: 900px;
          margin: 0 auto;
          padding: 0 32px;
        }
        .official-root.ab-dark-page .ab-dark-title {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: clamp(40px, 7vw, 84px);
          font-weight: 800;
          line-height: 1.05;
          letter-spacing: -0.03em;
          color: #fff;
          margin-bottom: 22px;
          text-shadow: 0 0 60px rgba(58, 91, 255, 0.5), 0 0 120px rgba(107, 78, 255, 0.25);
        }
        .official-root.ab-dark-page .ab-dark-subtitle {
          font-size: clamp(15px, 2.2vw, 21px);
          color: rgba(180, 200, 240, 0.85);
          line-height: 1.6;
          margin-bottom: 16px;
          max-width: 700px;
          margin-left: auto;
          margin-right: auto;
        }
        .official-root.ab-dark-page .ab-dark-tagline {
          font-size: 13px;
          color: rgba(140, 165, 210, 0.65);
          letter-spacing: 0.12em;
          font-weight: 600;
          text-transform: uppercase;
        }

        /* ===== 深色 Section 通用 ===== */
        .official-root.ab-dark-page main {
          background: linear-gradient(180deg, #0d1a3a 0%, #0f1f3a 50%, #0a1428 100%);
          color: #fff;
        }
        .official-root.ab-dark-page .ab-dark-section {
          padding: 100px 0;
          position: relative;
          z-index: 1;
        }
        .official-root.ab-dark-page .ab-dark-section .section-header h2 {
          color: #fff;
        }
        .official-root.ab-dark-page .ab-dark-section .section-header p {
          color: rgba(170, 195, 235, 0.75);
        }
        .official-root.ab-dark-page .ab-dark-section .label {
          color: #5a7dff;
        }
        .official-root.ab-dark-page .ab-dark-section .label::before {
          background: #5a7dff;
        }
        .official-root.ab-dark-page .ab-lead p {
          color: rgba(170, 195, 235, 0.8);
          font-size: 16px;
          line-height: 1.85;
          margin-bottom: 18px;
        }
        .official-root.ab-dark-page .ab-lead p:last-child { margin-bottom: 0; }

        /* ===== 步骤卡片（模仿 WebBridge Install flow）===== */
        .official-root.ab-dark-page .ab-dark-steps {
          display: flex;
          flex-direction: column;
          gap: 0;
          max-width: 800px;
          margin: 0 auto;
        }
        .official-root.ab-dark-page .ab-dark-step {
          display: grid;
          grid-template-columns: 56px 1fr;
          gap: 20px;
          padding: 24px 0;
          border-top: 1px solid rgba(255, 255, 255, 0.07);
          transition: background 0.3s, padding-left 0.3s;
        }
        .official-root.ab-dark-page .ab-dark-step:hover {
          background: rgba(58, 91, 255, 0.04);
          padding-left: 12px;
          margin-left: -12px;
          margin-right: -12px;
          padding-right: 12px;
          border-radius: 14px;
          border-top-color: transparent;
        }
        .official-root.ab-dark-page .ab-dark-step:hover + .ab-dark-step { border-top-color: transparent; }
        .official-root.ab-dark-page .ab-dark-step:last-child {
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        }
        .official-root.ab-dark-page .ab-step-num {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: rgba(58, 91, 255, 0.12);
          border: 1px solid rgba(58, 91, 255, 0.25);
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: "Inter", sans-serif;
          font-size: 16px;
          font-weight: 700;
          color: #5a7dff;
          flex-shrink: 0;
          transition: all 0.4s cubic-bezier(0.22, 1, 0.36, 1);
          box-shadow: 0 0 20px rgba(58, 91, 255, 0.1);
        }
        .official-root.ab-dark-page .ab-dark-step:hover .ab-step-num {
          background: linear-gradient(135deg, #3a5bff, #6b4eff);
          color: #fff;
          border-color: transparent;
          box-shadow: 0 8px 24px -6px rgba(58, 91, 255, 0.5);
          transform: scale(1.1);
        }
        .official-root.ab-dark-page .ab-step-body h3 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 20px;
          font-weight: 700;
          color: #fff;
          margin-bottom: 8px;
          letter-spacing: -0.02em;
        }
        .official-root.ab-dark-page .ab-step-body p {
          font-size: 15px;
          line-height: 1.7;
          color: rgba(170, 195, 235, 0.72);
        }

        /* ===== 四大业务卡片（3D hover 倾斜）===== */
        .official-root.ab-dark-page .ab-dark-biz-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 20px;
        }
        .official-root.ab-dark-page .ab-dark-biz-card {
          padding: 28px 28px 24px;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.07);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.5s, border-color 0.5s;
          position: relative;
          overflow: hidden;
          transform-style: preserve-3d;
        }
        .official-root.ab-dark-page .ab-dark-biz-card::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 2px;
          background: linear-gradient(90deg, rgba(58, 91, 255, 0.5), rgba(107, 78, 255, 0.5));
          opacity: 0.5;
          transition: opacity 0.4s;
        }
        .official-root.ab-dark-page .ab-dark-biz-card::after {
          content: "";
          position: absolute;
          inset: 0;
          background: radial-gradient(120% 60% at 50% -10%, rgba(255,255,255,0.06), transparent 60%);
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.4s;
        }
        .official-root.ab-dark-page .ab-dark-biz-card:hover {
          transform: translateY(-8px) rotateX(3deg) rotateY(-2deg);
          border-color: rgba(58, 91, 255, 0.18);
          box-shadow: 0 24px 60px -16px rgba(0, 0, 0, 0.5), 0 0 50px rgba(58, 91, 255, 0.08);
        }
        .official-root.ab-dark-page .ab-dark-biz-card:hover::before { opacity: 1; }
        .official-root.ab-dark-page .ab-dark-biz-card:hover::after { opacity: 1; }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-head {
          display: flex;
          align-items: center;
          gap: 14px;
          margin-bottom: 14px;
        }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-tag {
          flex-shrink: 0;
          width: 44px;
          height: 44px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 12px;
          font-family: "Inter", sans-serif;
          font-size: 15px;
          font-weight: 800;
          color: #fff;
          background: linear-gradient(135deg, rgba(58, 91, 255, 0.8) 0%, rgba(107, 78, 255, 0.8) 100%);
          box-shadow: 0 8px 20px -8px rgba(58, 91, 255, 0.4);
          transition: transform 0.4s, box-shadow 0.4s;
        }
        .official-root.ab-dark-page .ab-dark-biz-card:hover .ab-biz-tag {
          transform: scale(1.1) translateZ(20px);
          box-shadow: 0 12px 30px -8px rgba(58, 91, 255, 0.6);
        }
        .official-root.ab-dark-page .ab-dark-biz-card h3 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 18px;
          font-weight: 700;
          color: #fff;
          letter-spacing: -0.02em;
        }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-en {
          font-size: 11px;
          font-weight: 600;
          color: rgba(140, 165, 210, 0.55);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-desc {
          font-size: 14px;
          line-height: 1.7;
          color: rgba(160, 185, 225, 0.68);
          margin-bottom: 16px;
        }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }
        .official-root.ab-dark-page .ab-dark-biz-card .ab-chip {
          font-size: 11px;
          font-weight: 600;
          color: rgba(160, 185, 255, 0.85);
          background: rgba(58, 91, 255, 0.1);
          border: 1px solid rgba(58, 91, 255, 0.18);
          border-radius: 999px;
          padding: 4px 10px;
          transition: all 0.3s;
        }
        .official-root.ab-dark-page .ab-dark-biz-card:hover .ab-chip {
          background: rgba(58, 91, 255, 0.15);
          border-color: rgba(58, 91, 255, 0.3);
        }

        /* ===== 团队卡片 ===== */
        .official-root.ab-dark-page .ab-dark-team {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 20px;
        }
        .official-root.ab-dark-page .ab-dark-team-card {
          padding: 26px 28px;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.07);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          transition: transform 0.4s, border-color 0.4s, box-shadow 0.4s;
        }
        .official-root.ab-dark-page .ab-dark-team-card:hover {
          transform: translateY(-4px);
          border-color: rgba(58, 91, 255, 0.15);
          box-shadow: 0 16px 40px -12px rgba(0, 0, 0, 0.4);
        }
        .official-root.ab-dark-page .ab-dark-team-card.lead {
          grid-column: 1 / -1;
          background: rgba(58, 91, 255, 0.05);
          border: 1px solid rgba(58, 91, 255, 0.12);
        }
        .official-root.ab-dark-page .ab-dark-team-card .ab-role {
          font-size: 12px;
          font-weight: 700;
          color: #5a7dff;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          margin-bottom: 8px;
        }
        .official-root.ab-dark-page .ab-dark-team-card.lead h3 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 20px;
          font-weight: 800;
          color: #fff;
          margin-bottom: 12px;
          letter-spacing: -0.02em;
        }
        .official-root.ab-dark-page .ab-dark-team-card h4 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 16px;
          font-weight: 700;
          color: #fff;
          margin-bottom: 10px;
        }
        .official-root.ab-dark-page .ab-dark-team-card p {
          font-size: 14px;
          line-height: 1.8;
          color: rgba(160, 185, 225, 0.68);
        }

        /* ===== 核心竞争力 ===== */
        .official-root.ab-dark-page .ab-dark-points {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px 28px;
        }
        .official-root.ab-dark-page .ab-dark-point {
          display: grid;
          grid-template-columns: 44px 1fr;
          gap: 14px;
          align-items: start;
          padding: 16px 20px;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid rgba(255, 255, 255, 0.05);
          transition: all 0.4s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .official-root.ab-dark-page .ab-dark-point:hover {
          background: rgba(58, 91, 255, 0.05);
          border-color: rgba(58, 91, 255, 0.15);
          transform: translateY(-3px);
          box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.3);
        }
        .official-root.ab-dark-page .ab-dark-point-num {
          font-family: "Inter", sans-serif;
          font-size: 22px;
          font-weight: 800;
          background: linear-gradient(135deg, #5a7dff, #9b7bff);
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          line-height: 1;
        }
        .official-root.ab-dark-page .ab-dark-point h4 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 16px;
          font-weight: 700;
          color: #fff;
          margin-bottom: 5px;
        }
        .official-root.ab-dark-page .ab-dark-point p {
          font-size: 14px;
          line-height: 1.7;
          color: rgba(160, 185, 225, 0.65);
        }

        /* ===== 战略规划 ===== */
        .official-root.ab-dark-page .ab-dark-roadmap {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 20px;
        }
        .official-root.ab-dark-page .ab-dark-phase {
          padding: 24px 24px 22px;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.07);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          position: relative;
          transition: all 0.4s cubic-bezier(0.22, 1, 0.36, 1);
          overflow: hidden;
        }
        .official-root.ab-dark-page .ab-dark-phase::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 2px;
          background: linear-gradient(90deg, rgba(58, 91, 255, 0.5), rgba(107, 78, 255, 0.5));
          opacity: 0.4;
          transition: opacity 0.4s;
        }
        .official-root.ab-dark-page .ab-dark-phase:hover {
          transform: translateY(-6px);
          border-color: rgba(58, 91, 255, 0.15);
          box-shadow: 0 20px 50px -12px rgba(0, 0, 0, 0.4);
        }
        .official-root.ab-dark-page .ab-dark-phase:hover::before { opacity: 1; }
        .official-root.ab-dark-page .ab-dark-phase-tag {
          display: inline-block;
          font-size: 12px;
          font-weight: 700;
          color: #fff;
          background: linear-gradient(135deg, rgba(58, 91, 255, 0.7), rgba(107, 78, 255, 0.7));
          border-radius: 999px;
          padding: 4px 12px;
          margin-bottom: 12px;
        }
        .official-root.ab-dark-page .ab-dark-phase h4 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: 17px;
          font-weight: 800;
          color: #fff;
          margin-bottom: 8px;
          letter-spacing: -0.02em;
        }
        .official-root.ab-dark-page .ab-dark-phase p {
          font-size: 13.5px;
          line-height: 1.7;
          color: rgba(160, 185, 225, 0.65);
        }

        /* ===== CTA ===== */
        .official-root.ab-dark-page .ab-dark-cta {
          padding: 100px 0;
          position: relative;
          z-index: 1;
        }
        .official-root.ab-dark-page .ab-dark-cta .container {
          text-align: center;
          padding: 60px 40px;
          border-radius: 32px;
          background:
            radial-gradient(72% 100% at 18% -10%, rgba(58, 91, 255, 0.12), transparent 60%),
            radial-gradient(72% 100% at 92% 110%, rgba(107, 78, 255, 0.14), transparent 60%),
            rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(58, 91, 255, 0.12);
          backdrop-filter: blur(22px) saturate(1.2);
          -webkit-backdrop-filter: blur(22px) saturate(1.2);
          position: relative;
          overflow: hidden;
        }
        .official-root.ab-dark-page .ab-dark-cta .container::before {
          content: "";
          position: absolute;
          inset: 0;
          background: radial-gradient(120% 60% at 50% -20%, rgba(255, 255, 255, 0.04), transparent 60%);
          pointer-events: none;
        }
        .official-root.ab-dark-page .ab-dark-cta h2 {
          font-family: "Inter", "Noto Sans SC", sans-serif;
          font-size: clamp(26px, 4vw, 42px);
          font-weight: 800;
          color: #fff;
          margin-bottom: 14px;
          letter-spacing: -0.03em;
          position: relative;
          z-index: 1;
        }
        .official-root.ab-dark-page .ab-dark-cta p {
          color: rgba(170, 195, 235, 0.75);
          font-size: 16px;
          margin-bottom: 32px;
          position: relative;
          z-index: 1;
        }

        /* 下弹箭头 */
        .official-root.ab-dark-page .ab-dark-bounce {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 24px;
          display: flex;
          justify-content: center;
          z-index: 2;
          pointer-events: none;
        }
        .official-root.ab-dark-page .ab-dark-bounce svg {
          width: 24px;
          height: 24px;
          color: rgba(255, 255, 255, 0.3);
          animation: abDarkBounce 1.6s infinite;
        }
        @keyframes abDarkBounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-26%); }
        }

        /* 响应式 */
        @media (max-width: 900px) {
          .official-root.ab-dark-page .ab-dark-biz-grid,
          .official-root.ab-dark-page .ab-dark-team,
          .official-root.ab-dark-page .ab-dark-points,
          .official-root.ab-dark-page .ab-dark-roadmap {
            grid-template-columns: 1fr;
          }
          .official-root.ab-dark-page .ab-dark-cta .container { padding: 40px 24px; }
          .official-root.ab-dark-page .ab-dark-hero { padding: 140px 0 80px; }
          .official-root.ab-dark-page .ab-cube-scene { transform: scale(0.8); }
        }
        @media (max-width: 640px) {
          .official-root.ab-dark-page .ab-dark-hero-inner { padding: 0 20px; }
        }

        /* ===== 可读性强化（覆盖在最后，优先级胜出）===== */
        /* 所有卡片背景统一为 CTA 同款（蓝紫径向柔光 + 更清晰描边），让卡片与正文更分明。 */
        .official-root.ab-dark-page .ab-dark-biz-card,
        .official-root.ab-dark-page .ab-dark-team-card,
        .official-root.ab-dark-page .ab-dark-point,
        .official-root.ab-dark-page .ab-dark-phase {
          background:
            radial-gradient(72% 100% at 18% -10%, rgba(58, 91, 255, 0.14), transparent 60%),
            radial-gradient(72% 100% at 92% 110%, rgba(107, 78, 255, 0.16), transparent 60%),
            rgba(255, 255, 255, 0.05);
          border-color: rgba(58, 91, 255, 0.18);
        }
        /* 卡片/区块里偏小的灰字，全部改为清晰白字。 */
        .official-root.ab-dark-page .ab-dark-subtitle,
        .official-root.ab-dark-page .section-header p,
        .official-root.ab-dark-page .ab-lead p,
        .official-root.ab-dark-page .ab-step-body p,
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-desc,
        .official-root.ab-dark-page .ab-dark-biz-card .ab-biz-en,
        .official-root.ab-dark-page .ab-dark-team-card p,
        .official-root.ab-dark-page .ab-dark-point p,
        .official-root.ab-dark-page .ab-dark-phase p,
        .official-root.ab-dark-page .ab-dark-cta p {
          color: rgba(255, 255, 255, 0.92);
        }
        .official-root.ab-dark-page .ab-chip {
          color: #fff;
          background: rgba(58, 91, 255, 0.2);
          border-color: rgba(120, 150, 255, 0.4);
        }

        /* 整页深色底 + 区块透明：让固定动态星空铺满全页（替代浅色「城市沙盘/电路板」背景）。 */
        .official-root.ab-dark-page {
          background: linear-gradient(180deg, #020510 0%, #060b1a 30%, #0a1428 65%, #0d1a3a 100%);
          background-attachment: fixed;
        }
        .official-root.ab-dark-page .ab-dark-hero { background: transparent; }
        .official-root.ab-dark-page main { background: transparent; }
      `}</style>

      {/* 深色动态星空铺满整页（替代浅色「城市沙盘/电路板」背景）。固定全屏，置于内容之下。 */}
      <canvas id="ab-starfield" />
      {/* eslint-disable-next-line @next/next/no-img-element -- 本地静态品牌图 */}
      <OfficialNav brand={<img src="/solutions/logo.jpg" alt="引擎数智" className="nav-logo-img" />} links={navLinks} />

      <main>
        {/* ===== 全屏深色 Hero — 3D 粒子星空 + CSS 旋转立方体 ===== */}
        <section className="ab-dark-hero" id="top">
          <div className="ab-dark-hero-inner">
            {/* 3D 旋转立方体（代表企业智脑） */}
            <div className="ab-cube-scene">
              <div className="ab-cube">
                <div className="ab-cube-face ab-cube-front" />
                <div className="ab-cube-face ab-cube-back" />
                <div className="ab-cube-face ab-cube-left" />
                <div className="ab-cube-face ab-cube-right" />
                <div className="ab-cube-face ab-cube-top" />
                <div className="ab-cube-face ab-cube-bottom" />
              </div>
            </div>
            <h1 className="ab-dark-title">宁波引擎数智</h1>
            <p className="ab-dark-subtitle">
              产业 AI 落地型服务商 · 一站式企业数智化增长解决方案提供商
            </p>
            <p className="ab-dark-tagline">拒绝滞后转型 · 赢在 AI 起点</p>
          </div>
          <div className="ab-dark-bounce">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </section>

        {/* ===== 核心定位 — 步骤卡片（模仿 WebBridge Install flow） ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">POSITIONING</p>
              <h2>品牌核心定位</h2>
            </div>
            <div className="ab-dark-steps reveal">
              <div className="ab-dark-step">
                <div className="ab-step-num">01</div>
                <div className="ab-step-body">
                  <h3>企业使命</h3>
                  <p>让 AI 真正进入企业经营现场，助力中国企业完成智能化转型与全球化增长。</p>
                </div>
              </div>
              <div className="ab-dark-step">
                <div className="ab-step-num">02</div>
                <div className="ab-step-body">
                  <h3>企业愿景</h3>
                  <p>成为中国企业 AI 化转型的首选经营伙伴，助力更多中国企业赢得全球市场话语权。</p>
                </div>
              </div>
              <div className="ab-dark-step">
                <div className="ab-step-num">03</div>
                <div className="ab-step-body">
                  <h3>核心主张</h3>
                  <p>拒绝滞后转型，赢在 AI 起点——让 AI 从「概念噱头」变成企业「资产与增量」。</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ===== 企业总览 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">ABOUT US</p>
              <h2>专注产业 AI 落地的科技服务企业</h2>
              <p>立足宁波、深耕长三角、辐射全国</p>
            </div>
            <div className="ab-lead reveal">
              <p>
                我们紧扣人工智能产业迭代的关键风口，摒弃传统数字化「重形式、轻落地、无回报」的行业积弊，以「技术落地、增长实效、人才赋能」为核心主线，构建企业智脑、GEO 精准获客、AI 商学院、AIGC &amp; 数字人四大核心业务板块。
              </p>
              <p>
                我们深度聚焦中国制造业与实体产业数智化的核心痛点，精准匹配不同体量企业的转型与增长刚需——为制造企业与多业态商管集团搭建智能经营体系、沉淀核心数字资产；为中小企业开拓低成本、高精准的全新获客渠道与品牌内容能力；为全行业补齐「决策层 AI 认知不足、执行层数字技能缺失」的人才短板。
              </p>
              <p>
                我们不只是 AI 技术的提供方，更是实体企业 AI 转型的战略陪跑者、增长赋能者与人才培育者——帮助每一家企业把握 AI 产业变革的窗口期，构建可持续的数智化竞争壁垒，实现从「被动跟风」到「主动领跑」的跨越。
              </p>
            </div>
          </div>
        </section>

        {/* ===== 四大核心业务 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">BUSINESS</p>
              <h2>四大核心业务板块</h2>
              <p>围绕企业用好 AI 的真实需求，各司其职、相互支撑</p>
            </div>
            <div className="ab-dark-biz-grid reveal">
              {BIZ.map((b, i) => (
                <div className="ab-dark-biz-card" key={i}>
                  <div className="ab-biz-head">
                    <span className="ab-biz-tag">{b.tag}</span>
                    <div>
                      <h3>{b.name}</h3>
                      <span className="ab-biz-en">{b.en}</span>
                    </div>
                  </div>
                  <p className="ab-biz-desc">{b.desc}</p>
                  <div className="ab-chips">
                    {b.tags.map((t, j) => (
                      <span className="ab-chip" key={j}>{t}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== 时代洞察 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">WHY NOW</p>
              <h2>为什么必须是现在</h2>
              <p>AI 已从一道「选择题」变成一道「生存题」</p>
            </div>
            <div className="ab-lead reveal">
              <p>
                人工智能正在重写产业的底层逻辑。对实体企业而言，AI 已经从一道「选择题」变成一道「生存题」——行业淘汰赛全面开启，数智化转型不再是锦上添花的加分项，而是关乎企业能否活下去、强起来的核心刚需。
              </p>
              <p>
                传统实体企业最大的短板，往往不是产能不足，而是没有数字资产、没有智能决策、没有 AI 竞争壁垒。当头部企业已经全面拥抱 AI、当经营成本持续攀升、当同质化内卷愈演愈烈，靠人力、靠经验、靠老渠道的旧增长模式正在快速见顶。窗口期正在关闭：先布局者吃尽红利，犹豫观望者只能被动跟随，逐步被智能化、高效化的同行替代。
              </p>
              <p>
                这一趋势在浙江尤为紧迫。从慈溪家电、余姚模具，到宁波服装、永康五金、海宁皮革，大量「块状经济」根基深厚却数字化滞后。引擎数智要做的，正是深入这些产业带的「毛细血管」，把前沿 AI 真正「种」进车间、种进经营，让深厚的产业根基长出全新的数智竞争力。
              </p>
            </div>
          </div>
        </section>

        {/* ===== 核心团队 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">TEAM</p>
              <h2>全球前沿视野 × 中国产业落地基因</h2>
              <p>以「双基因」构建核心技术壁垒</p>
            </div>
            <div className="ab-dark-team reveal">
              <div className="ab-dark-team-card lead">
                <p className="ab-role">核心技术合伙人 · CTO</p>
                <h3>苏思瀚　Winston Su</h3>
                <p>
                  技术驱动型管理者，主导技术方向、研发管理与跨团队协作。曾作为核心技术合伙人参与创建一家区块链金融科技公司并主导其从 0 到 1 成长直至战略退出（被并购）；深耕人工智能、区块链与金融科技多年，具备全球化视野，本科就读于滑铁卢大学与劳里埃大学双学位项目。
                </p>
              </div>
              <div className="ab-dark-team-card">
                <h4>国际前沿技术基因</h4>
                <p>核心团队拥有来自美国 OpenAI 的资深工程师，亲历全球顶尖 AI 技术的迭代与产品落地，确保方案始终接轨国际前沿。</p>
              </div>
              <div className="ab-dark-team-card">
                <h4>中国产业落地基因</h4>
                <p>团队汇聚从国内制造业一线走出的实战派——真正懂车间、懂供应链、懂中国制造的痛点，让前沿技术精准「落地生根」。</p>
              </div>
            </div>
          </div>
        </section>

        {/* ===== 核心竞争力 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">WHY US</p>
              <h2>五大核心竞争力</h2>
            </div>
            <div className="ab-dark-points reveal">
              {POINTS.map((p, i) => (
                <div className="ab-dark-point" key={i}>
                  <span className="ab-dark-point-num">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <h4>{p.t}</h4>
                    <p>{p.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== 战略规划 ===== */}
        <section className="ab-dark-section">
          <div className="container">
            <div className="section-header reveal">
              <p className="label">ROADMAP</p>
              <h2>企业战略规划</h2>
            </div>
            <div className="ab-dark-roadmap reveal">
              {ROADMAP.map((r, i) => (
                <div className="ab-dark-phase" key={i}>
                  <span className="ab-dark-phase-tag">{r.phase}</span>
                  <h4>{r.theme}</h4>
                  <p>{r.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== 结语 + CTA ===== */}
        <section className="ab-dark-cta">
          <div className="container reveal">
            <h2>赢在 AI 起点，胜在长期迭代</h2>
            <p>立足产业刚需、紧跟技术趋势，与广大企业共生共长，共赢 AI 新未来。</p>
            <div className="cta-actions">
              <a href="/official" className="btn btn-primary btn-lg btn-arrow" style={{ textDecoration: "none" }}>
                返回首页
              </a>
            </div>
          </div>
        </section>
      </main>

      <OfficialFooter footer={c.footer} />

      {/* ===== 3D 粒子星空 + 流星 初始化脚本 ===== */}
      <script dangerouslySetInnerHTML={{ __html: `
        (function() {
          const canvas = document.getElementById('ab-starfield');
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          let w, h, cx, cy;
          function resize() {
            w = canvas.width = window.innerWidth;
            h = canvas.height = window.innerHeight;
            cx = w / 2;
            cy = h / 2;
          }
          resize();
          window.addEventListener('resize', resize);

          const PARTICLE_COUNT = 350;
          const particles = [];
          for (let i = 0; i < PARTICLE_COUNT; i++) {
            particles.push({
              x: (Math.random() - 0.5) * 2000,
              y: (Math.random() - 0.5) * 2000,
              z: (Math.random() - 0.5) * 2000,
              vx: (Math.random() - 0.5) * 0.3,
              vy: (Math.random() - 0.5) * 0.3,
              vz: (Math.random() - 0.5) * 0.3,
              size: Math.random() * 1.5 + 0.5,
              opacity: Math.random() * 0.5 + 0.3,
              twinkle: Math.random() * Math.PI * 2,
              twinkleSpeed: Math.random() * 0.02 + 0.008
            });
          }

          const meteors = [];
          let meteorTimer = 0;

          let rotX = 0, rotY = 0;
          const FOV = 900;
          let mouseX = 0, mouseY = 0;
          let targetRotX = 0, targetRotY = 0;

          document.addEventListener('mousemove', function(e) {
            mouseX = (e.clientX / w - 0.5) * 0.4;
            mouseY = (e.clientY / h - 0.5) * 0.4;
          });

          function animate() {
            ctx.clearRect(0, 0, w, h);

            targetRotX += 0.0004;
            targetRotY += 0.0008;
            rotX += (targetRotX + mouseY * 0.3 - rotX) * 0.04;
            rotY += (targetRotY + mouseX * 0.3 - rotY) * 0.04;

            const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
            const cosY = Math.cos(rotY), sinY = Math.sin(rotY);

            const projected = particles.map(p => {
              p.x += p.vx;
              p.y += p.vy;
              p.z += p.vz;
              p.twinkle += p.twinkleSpeed;

              if (Math.abs(p.x) > 1000) p.vx *= -1;
              if (Math.abs(p.y) > 1000) p.vy *= -1;
              if (Math.abs(p.z) > 1000) p.vz *= -1;

              const y1 = p.y * cosX - p.z * sinX;
              const z1 = p.y * sinX + p.z * cosX;
              const x2 = p.x * cosY - z1 * sinY;
              const z2 = p.x * sinY + z1 * cosY;

              const scale = FOV / (FOV + z2);
              const px = cx + x2 * scale;
              const py = cy + y1 * scale;

              const twinkleAlpha = (Math.sin(p.twinkle) + 1) / 2 * 0.5 + 0.5;
              const alpha = Math.min(1, Math.max(0.1, (scale - 0.2) * 1.5)) * p.opacity * twinkleAlpha;

              return { px, py, scale, z: z2, size: p.size * scale, alpha };
            }).sort((a, b) => b.z - a.z);

            for (const p of projected) {
              if (p.scale < 0 || p.px < -50 || p.px > w + 50 || p.py < -50 || p.py > h + 50) continue;
              const size = Math.max(0.3, p.size);
              ctx.beginPath();
              ctx.arc(p.px, p.py, size, 0, Math.PI * 2);
              const brightness = 180 + Math.floor((p.scale - 0.3) * 100);
              ctx.fillStyle = 'rgba(' + brightness + ',' + (brightness + 20) + ',255,' + p.alpha + ')';
              ctx.fill();
              if (size > 1.2) {
                ctx.beginPath();
                ctx.arc(p.px, p.py, size * 3, 0, Math.PI * 2);
                const glow = Math.min(0.15, p.alpha * 0.3);
                ctx.fillStyle = 'rgba(100, 160, 255,' + glow + ')';
                ctx.fill();
              }
            }

            for (let i = 0; i < Math.min(projected.length, 150); i++) {
              for (let j = i + 1; j < Math.min(projected.length, 150); j++) {
                const dx = projected[i].px - projected[j].px;
                const dy = projected[i].py - projected[j].py;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 80 && projected[i].scale > 0.3 && projected[j].scale > 0.3) {
                  const alpha = (1 - dist / 80) * 0.12 * Math.min(projected[i].alpha, projected[j].alpha);
                  ctx.beginPath();
                  ctx.moveTo(projected[i].px, projected[i].py);
                  ctx.lineTo(projected[j].px, projected[j].py);
                  ctx.strokeStyle = 'rgba(80, 140, 255,' + alpha + ')';
                  ctx.lineWidth = 0.5;
                  ctx.stroke();
                }
              }
            }

            meteorTimer++;
            if (meteorTimer > 180 && Math.random() < 0.012) {
              meteors.push({
                x: Math.random() * w * 0.5,
                y: Math.random() * h * 0.2,
                len: Math.random() * 70 + 50,
                speed: Math.random() * 4 + 3,
                opacity: 1
              });
              meteorTimer = 0;
            }

            for (let i = meteors.length - 1; i >= 0; i--) {
              const m = meteors[i];
              m.x += m.speed;
              m.y += m.speed * 0.6;
              m.opacity -= 0.012;
              if (m.opacity <= 0 || m.x > w + 100 || m.y > h + 100) {
                meteors.splice(i, 1);
                continue;
              }
              const grad = ctx.createLinearGradient(m.x, m.y, m.x - m.len * 0.7, m.y - m.len * 0.4);
              grad.addColorStop(0, 'rgba(255,255,255,' + m.opacity + ')');
              grad.addColorStop(0.5, 'rgba(180,210,255,' + (m.opacity * 0.6) + ')');
              grad.addColorStop(1, 'rgba(100,160,255,0)');
              ctx.beginPath();
              ctx.moveTo(m.x, m.y);
              ctx.lineTo(m.x - m.len * 0.7, m.y - m.len * 0.4);
              ctx.strokeStyle = grad;
              ctx.lineWidth = 1.5;
              ctx.lineCap = 'round';
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(m.x, m.y, 2.5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255,255,255,' + m.opacity + ')';
              ctx.shadowBlur = 8;
              ctx.shadowColor = 'rgba(180,210,255,0.8)';
              ctx.fill();
              ctx.shadowBlur = 0;
            }

            requestAnimationFrame(animate);
          }

          animate();
        })();
      `}} />
    </div>
  );
}
