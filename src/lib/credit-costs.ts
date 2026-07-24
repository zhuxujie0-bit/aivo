// 算力 (compute-credit) 成本 —— 单一真相来源。
//
// 把散落在各处的数字收敛到这里，避免漂移：
//   · 图片生成：src/lib/workflow.ts deliverable.cost（15/20）
//   · 视频路径：src/lib/fal-media.ts COMPUTE_COST（40/45/50/55）—— 直接复用，不复制。
//   · AI 工具：src/app/agent/inspiration/page.tsx 画布菜单的「N算力」标签。
//
// 路由侧只 import 这里的值来扣费；前端展示标签也应逐步统一引用此表（后续 FE 跟进）。

import { COMPUTE_COST } from "@/lib/fal-media";
import { HEYGEN_TALKING_AVATAR_COST, HEYGEN_LIPSYNC_COST } from "@/lib/heygen-constants";

export {
  VIRAL_VIDEO_CREDITS_PER_SECOND,
  viralVideoCost,
} from "@/lib/viral-video-motion";

// 复用上面已 import 的 HEYGEN_* 约定。HEYGEN_CLIP_COST 见文件下方常量区。

// ── 图片生成（/api/generate-stream） ─────────────────────────────────────────
// 最终出图按 20 算力/张；平台主图 5 张约 100 算力。
export const IMAGE_COST = 20;
export const IMAGE_COST_WHITE_BG = 15;

// ── 提示词/风格方案生成（/api/expand-prompt） ───────────────────────────────
// 两段式出图的第一段：用户点击「生成图片」时先生成 2 个风格方案，只扣一次轻量 LLM 算力。
export const PROMPT_OPTIMIZE_COST = 10;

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

// 口播数字人 (avatar) 的 talkingAvatar / lipsync 两档已切到 HeyGen（质量更高、
// 单独 USD 预付钱包，约 fal 的 2-3x），统一按 120 算力计。定义在 src/lib/heygen.ts，
// 这里再导出一次，保持「数字收敛于此表」的约定。/api/generate-video 直接 import heygen.ts。
export const HEYGEN_VIDEO_COST = {
  talkingAvatar: HEYGEN_TALKING_AVATAR_COST,
  lipsync: HEYGEN_LIPSYNC_COST,
} as const;

// AI 切片（/api/heygen/clip）：一条长视频 → 多条短视频。HeyGen 按整个 job 计费，
// 提交时还不知道会切出几条（clip 数未知），所以这里按「每个 job 固定 150 算力」收
// 取，不按 clip 数量缩放（与现有「扣费在提交前一次性发生」的模型一致）。
export const HEYGEN_CLIP_COST = 150;

// 多平台尺寸改版（/api/clip-reframe）：把已生成的切片本地 ffmpeg 重新裁切成
// 9:16 / 3:4 / 1:1 / 16:9，供不同社媒平台使用。纯本地转码、成本极低，v1 暂不收费
// （标 0 → 不扣费）。若日后被滥用，只需在此改一个数字即可开始计费。
export const CLIP_REFRAME_COST = 0;

// veo3：文生视频 / 图生视频走 textToVideo / imageToVideo 档（40）。
export const VEO3_COST = COMPUTE_COST.textToVideo; // 40
// seeddance：参考图生视频（种草），按 50 计（与画布/UI 的视频档对齐）。
export const SEEDANCE_COST = 50;

// ── 口播数字人 (spokesperson pipeline) ───────────────────────────────────────
// 一条数字人视频 = 文案提取(ASR) + 改写 + TTS + 出片(talkingAvatar/lipsync)。
// 出片那一档(45/55)已经在 /api/generate-video 内扣费，这里不重复；下面只覆盖
// 前三步的新路由。整条默认路径合计 ≈ 5 + 5 + 10 + 55 = 75 算力。
export const EXTRACT_SCRIPT_COST = 5; // ASR 转写（wizper）
export const REWRITE_SCRIPT_COST = 5; // 文案 AI 改写（1-2 次 LLM）
export const TTS_COST = 10; // 一段配音（MiniMax 预置音色）
export const VOICE_CLONE_SURCHARGE = 15; // 声音克隆附加（比预置音色更贵/更敏感）
export const SPOKESPERSON_BACKGROUND_COST = 15; // Seedream 5 Pro 静态 9:16 背景

// ── 酒店/空间宣传片（/api/hotel-promo/generate） ─────────────────────────────
// 一条数字人宣传片 = N 段口播（HeyGen talkingAvatar 出片 + 每段一次 TTS 配音）
//   + M 段空间 b-roll（Ark/SeedDance 参考图生视频，无配音）。
// 复用此表已有常量，不引入新数字；编排路由一次性预扣此值。
export function hotelPromoCost(nHost: number, nSpace: number): number {
  const hosts = Math.max(0, Math.floor(nHost) || 0);
  const spaces = Math.max(0, Math.floor(nSpace) || 0);
  return (
    hosts * HEYGEN_TALKING_AVATAR_COST + // 口播出片（HeyGen，120/段）
    hosts * TTS_COST + // 口播配音（10/段）
    spaces * SEEDANCE_COST // 空间 b-roll（SeedDance/Ark，50/段）
  );
}

// ── AI 画布工具（/api/ai-tool/*） ────────────────────────────────────────────
// 数字来自画布菜单的「N算力」标签（page.tsx 4671+）。
// crop 是本地 sharp 裁剪，标 0 算力 → 不扣费。
// recolor / scene 菜单未标数字，但都是一次 gpt-image-2/edit，按同档 10 计。
export const AI_TOOL_COST: Record<string, number> = {
  cutout: 5,
  enhance: 5,
  translate: 10,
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
