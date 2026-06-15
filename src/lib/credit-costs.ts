// 算力 (compute-credit) 成本 —— 单一真相来源。
//
// 把散落在各处的数字收敛到这里，避免漂移：
//   · 图片生成：src/lib/workflow.ts deliverable.cost（15/20）
//   · 视频路径：src/lib/fal-media.ts COMPUTE_COST（40/45/50/55）—— 直接复用，不复制。
//   · AI 工具：src/app/agent/inspiration/page.tsx 画布菜单的「N算力」标签。
//
// 路由侧只 import 这里的值来扣费；前端展示标签也应逐步统一引用此表（后续 FE 跟进）。

import { COMPUTE_COST } from "@/lib/fal-media";

// ── 图片生成（/api/generate-stream） ─────────────────────────────────────────
// workflow.ts 里主图/场景图 = 20，白底图 = 15。生成多张时按张数计费，避免少扣。
export const IMAGE_COST = 20;
export const IMAGE_COST_WHITE_BG = 15;

// ── 详情图（/api/generate-detail-page） ──────────────────────────────────────
// 按 section 张数计费（中文 8 张、海外 6 张）。每 section 一次 gpt-image-2，按 15 计。
export const DETAIL_PAGE_PER_SECTION = 15;
export function detailPageCost(sections: number): number {
  const n = Math.max(1, Math.floor(sections) || 1);
  return n * DETAIL_PAGE_PER_SECTION;
}

// ── 视频（/api/generate-veo3 · /api/generate-seeddance · /api/generate-video） ─
// 直接复用 fal-media 的 COMPUTE_COST，保证与路由选择逻辑一致。
export const VIDEO_COST = COMPUTE_COST; // { lipsync, talkingAvatar, firstLastFrame, imageToVideo, textToVideo }

// veo3：文生视频 / 图生视频走 textToVideo / imageToVideo 档（40）。
export const VEO3_COST = COMPUTE_COST.textToVideo; // 40
// seeddance：参考图生视频（种草），按 50 计（与画布/UI 的视频档对齐）。
export const SEEDANCE_COST = 50;

// ── AI 画布工具（/api/ai-tool/*） ────────────────────────────────────────────
// 数字来自画布菜单的「N算力」标签（page.tsx 4671+）。
// crop 是本地 sharp 裁剪，标 0 算力 → 不扣费。
// recolor / scene 菜单未标数字，但都是一次 gpt-image-2/edit，按同档 10 计。
export const AI_TOOL_COST: Record<string, number> = {
  cutout: 5,
  enhance: 5,
  translate: 5,
  upscale: 10,
  inpaint: 10,
  outpaint: 10,
  "text-removal": 10,
  recolor: 10,
  scene: 10,
  regenerate: 30,
  crop: 0,
};

// ai-tool 路由名 → 算力。未知工具按 10 兜底（保守，不为 0）。
export function aiToolCost(tool: string): number {
  const c = AI_TOOL_COST[tool];
  return c === undefined ? 10 : c;
}
