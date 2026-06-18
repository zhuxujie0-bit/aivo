import type { ReactElement } from "react";

// 渲染层 emoji → 专业线性 SVG 图标映射。
// 站点的图标值存于数据库（site_content）为 emoji 字符串；此组件在「渲染时」
// 把 emoji 替换为统一风格的企业级内联 SVG，无需改动任何数据即可在线上生效。
//
// 设计约束：
//  - 全部 24×24 网格、line-style（stroke-based）、stroke="currentColor"、fill="none"
//  - stroke-width 1.8、圆角线帽/线接（round caps/joins），继承 currentColor
//  - 单色、不引入任何新品牌色；与现有深色主题一致（additive）
//  - 未命中映射时 fallback 渲染原始 emoji 文本，保证不丢内容

type IconPaths = ReactElement;

// 每个图标只提供「内部路径」，外层 <svg> 由 OfficialIcon 统一包裹，确保
// 同一套 viewBox / stroke-width / linecap，从而风格高度一致 = 专业感来源。
const ICONS: Record<string, IconPaths> = {
  // 🎯 实战赋能 → target / 准星
  "🎯": (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.4" />
    </>
  ),

  // 🏭 / 🏗 产业赋能 → 厂房 / 实体产业
  "🏭": (
    <>
      <path d="M3 21V10l6 4V10l6 4V6l6 4v11z" />
      <path d="M3 21h18" />
      <path d="M7 21v-3M12 21v-3M17 21v-3" />
    </>
  ),
  "🏗": (
    <>
      <path d="M3 21V10l6 4V10l6 4V6l6 4v11z" />
      <path d="M3 21h18" />
      <path d="M7 21v-3M12 21v-3M17 21v-3" />
    </>
  ),
  "🏢": (
    <>
      <path d="M3 21V10l6 4V10l6 4V6l6 4v11z" />
      <path d="M3 21h18" />
      <path d="M7 21v-3M12 21v-3M17 21v-3" />
    </>
  ),

  // 🔄 商业闭环 → 循环 / refresh loop
  "🔄": (
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4.5" />
      <path d="M4 4v3.5h3.5" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5" />
      <path d="M20 20v-3.5h-3.5" />
    </>
  ),

  // 🌐 国际布局 → 地球 / globe
  "🌐": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9S9.5 5.5 12 3z" />
    </>
  ),
  // 🌏 / 🌍 跨境电商 → 地球（同 globe，保持一致）
  "🌏": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9S9.5 5.5 12 3z" />
    </>
  ),
  "🌍": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9S9.5 5.5 12 3z" />
    </>
  ),

  // 🚀 端到端服务 / visual → 火箭 / rocket
  "🚀": (
    <>
      <path d="M12 3c3 1.5 5 4.8 5 8.5 0 2-.6 3.8-1.5 5.3h-7C7.6 15.3 7 13.5 7 11.5 7 7.8 9 4.5 12 3z" />
      <circle cx="12" cy="10" r="1.8" />
      <path d="M8.5 17c-1.6.5-2.5 2-2.5 4 2 0 3.5-.9 4-2.5" />
      <path d="M15.5 17c1.6.5 2.5 2 2.5 4-2 0-3.5-.9-4-2.5" />
    </>
  ),

  // 🤖 SZYQ AI → 芯片 / AI 处理器
  "🤖": (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M10 11h4M10 14h2.5" />
      <path d="M9 3v2M12 3v2M15 3v2M9 19v2M12 19v2M15 19v2" />
      <path d="M3 9h2M3 12h2M3 15h2M19 9h2M19 12h2M19 15h2" />
    </>
  ),

  // 🔍 宸域 GEO / AI品牌曝光 → 放大镜 / search
  "🔍": (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M16 16l5 5" />
    </>
  ),

  // 🛒 货架电商 → 购物车 / shopping cart
  "🛒": (
    <>
      <path d="M3 4h2l2.2 11.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L20.5 8H6.2" />
      <circle cx="9.5" cy="20" r="1.2" />
      <circle cx="17.5" cy="20" r="1.2" />
    </>
  ),

  // 🎬 短视频直播 → 场记板 / film clapper
  "🎬": (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M3 8l2.5-4 3 2 3-2 3 2 3-2 1.8 3.2" />
      <path d="M6 8l2.5-4M12 8l2.5-4M18 8l2.5-4" />
    </>
  ),

  // 🎙️ / 🎤 MCN机构 → 话筒 / microphone
  "🎙️": (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0" />
      <path d="M12 17v4M9 21h6" />
    </>
  ),
  "🎤": (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0" />
      <path d="M12 17v4M9 21h6" />
    </>
  ),

  // 💻 代运营机构 → 笔记本 / laptop
  "💻": (
    <>
      <rect x="4" y="5" width="16" height="11" rx="2" />
      <path d="M2 20h20" />
      <path d="M10 20l.5-2h3l.5 2" />
    </>
  ),
};

export function OfficialIcon({
  glyph,
  size = 24,
}: {
  glyph: string;
  size?: number;
}): ReactElement {
  const paths = ICONS[glyph?.trim?.() ?? glyph];

  // Fallback：未命中映射时渲染原始字符（如 emoji），保证不丢内容。
  if (!paths) {
    return <span aria-hidden="true">{glyph}</span>;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ display: "block" }}
    >
      {paths}
    </svg>
  );
}
