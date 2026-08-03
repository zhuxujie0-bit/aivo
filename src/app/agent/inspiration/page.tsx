"use client";

import { useState, useRef, useCallback, useEffect, memo, Fragment, type Dispatch, type SetStateAction } from "react";
import { listProjectsLocal, getProjectLocal, fetchProjects, fetchProject, pushProject, newProjectId, getLastProjectId, setLastProjectId, type ProjectData, type ProjectMeta } from "@/lib/projects";
import type { SaveGenerationInput } from "@/lib/generations";
import { isSupportedPlatform, getPlatformConfig } from "@/lib/platform-templates";
import { aliasModel } from "@/lib/model-alias";
// 类型仅用于渲染分镜卡片;import type 在编译期擦除,不会把 video-storyboard 的服务端依赖打进客户端包。
import type { StoryboardBatch } from "@/lib/video-storyboard";
import type { Storyboard, PresenterMode } from "@/lib/video-genres";
// video-genres 是纯 TS(无服务端依赖),可作为值导入。
import { PRESENTER_LABELS, PRESENTER_MODES_UI, defaultPresenter } from "@/lib/video-genres";
import Link from "next/link";
import QueuePanel from "@/components/QueuePanel";
import AgentTimeline, { type UIStep, type UIRunStatus } from "@/components/Agent/AgentTimeline";
import VersionModal, { VERSION } from "@/components/VersionModal";
import CropOverlay from "@/components/canvas/CropOverlay";
import MaskBrush from "@/components/canvas/MaskBrush";
import UploadTray from "@/components/UploadTray";
import { useTourActive } from "@/lib/tour-bus";
import {
  deriveVideoRoute,
  UPLOAD_CAPS,
  CAP_TOAST,
  type UploadedFile,
  type UploadKind,
} from "@/components/videoRouting";
import { useWorkflow } from "@/hooks/useWorkflow";
import { detectLang, detectTemplateLang, normalizeOutputLang } from "@/lib/lang";
import type { TemplateLang } from "@/lib/prompt-templates-i18n";
import { useI18n, useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { downloadGeneratedImage, downloadGeneratedVideo, downloadHighDefinitionImage, requestHighDefinitionImageUrl } from "@/lib/generated-media-download";
import { SEEDANCE_SKILLS, getSkillById, CATEGORY_LABELS } from "@/lib/seedance-skills";
import {
  ALL_PLATFORMS,
  ALL_STYLE_TAGS,
  ALL_AUDIENCES,
  ALL_MOODS,
  DELIVERABLE_SHORT,
  DELIVERABLE_CONFIGS,
  PLATFORM_CONFIGS,
  buildCommercialPrompt,
  type Engine,
  type Deliverable,
  type Platform,
  type StyleTag,
  type Audience,
  type Mood,
} from "@/lib/workflow";
import { type HistoryTurn, type HistoryImageRef, type AssetEntry, buildAssetManifest, flattenAssets, snippet } from "@/lib/chat-history";

// 保存一条生成历史 → POST /api/generations（服务端写 PG，user 作用域）。
// 现在「图片」与「主流程视频(veo3/seeddance→ark)」都在服务端持久化了（generate-stream
// 同步落库；视频提交即建 pending，由 video-status / 后台 sweeper 兜底捕获），因此这些路径
// 不再调用 saveGeneration。saveGeneration 仅保留给多模态 /api/generate-video 路径
// （lipsync / 数字人 / 首尾帧）—— 那条路尚未服务端持久化，仍由客户端兜底保存。
async function saveGeneration(p: SaveGenerationInput): Promise<void> {
  await fetch("/api/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(p),
  });
}

// 视频生成完成后，用提交时拿到的 assetId 把服务端那条 pending 行标记为 done，并写入
// 「最终成片 URL」（含字幕叠加后的 finalVideoUrl）。这样留在页面的用户拿到的是叠加后的成片；
// 提前离开的用户由服务端兜底保存原始成片 —— 二者写同一行（status-guard 谁先到谁赢），不重复。
async function markGenerationComplete(assetId: string, url: string): Promise<void> {
  await fetch("/api/generations", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assetId, url }),
  });
}

// Stable id for a "loading" message so an (possibly resumed) video poll can
// target exactly its own bubble even when several jobs coexist.
function newLoadingId(): string {
  return `vload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 风格卡片【只给用户看的中文文案】。底层真正交给模型的 prompt（可能是英文）保留在
// msg.prompts / editedStyle0/1 里，绝不在界面上暴露。这里用「用户中文描述 + 中文上下文链
// （类型·平台·受众·情绪·风格）+ 风格说明」拼出一段纯中文展示，供风格一/风格二的展示框使用。
function buildCnPromptDisplay(opts: {
  brief: string;          // 用户原始中文描述
  context: string;        // contextTrail，已是中文（如「主图 · 拼多多 · 精致女性 · 憧憬 · 简约」）
  isVideo: boolean;
  styleIndex: 0 | 1;      // 0 = 风格一（AI 推荐）, 1 = 风格二（变体方案）
}): string {
  const { brief, context, isVideo, styleIndex } = opts;
  const lines: string[] = [];
  const briefText = brief?.trim();
  if (briefText) lines.push(`创作需求：${briefText}`);
  if (context?.trim()) lines.push(`方案设定：${context.trim()}`);
  if (styleIndex === 0) {
    lines.push(
      isVideo
        ? "执行方向：AI 推荐方案 —— 按以上平台 / 风格 / 情绪 / 受众，给出商业级运镜与叙事节奏。"
        : "执行方向：AI 推荐方案 —— 按以上平台 / 风格 / 情绪 / 受众，给出商业级构图、布光与画面层次。"
    );
  } else {
    lines.push(
      isVideo
        ? "执行方向：风格变体 —— 在相同约束内换一种运镜、场景与叙事节奏，给出第二种视频方案。"
        : "执行方向：风格变体 —— 在相同约束内换一种构图角度、背景色调、景别与光线方向，给出第二种画面方案。"
    );
  }
  lines.push(
    isVideo
      ? "（运镜、节奏与画质等专业参数已自动优化，点击下方按钮即可生成）"
      : "（构图、布光与画质等专业参数已自动优化，点击下方按钮即可生成）"
  );
  return lines.join("\n");
}

// 把一版分镜压成一句「导演简报」式视频提示词,交给现有单段视频生成(veo3/seeddance)。
// 逐镜首帧→图生视频→ffmpeg 拼接的多镜成片是后续阶段;这里先让「用这版」能真的出一段视频。
// 把一版分镜压成「必遵分镜表」,交给 buildVideoCOTSystemPrompt 框架扩写。
// 口播/口型/真实感/语速等由框架按出镜方式补全(presenter 单独传),这里只给镜头骨架。
function composeStoryboardPrompt(sb: Storyboard): string {
  const shots = sb.shots
    .map((s, i) => `镜${i + 1}(${s.durationS}秒,${s.camera}):${s.scene}${s.dialogue ? `|台词:${s.dialogue}` : ""}${s.caption ? `|字幕:${s.caption}` : ""}`)
    .join("\n");
  return `钩子:${sb.hook}\n调性:${sb.tone}\n${shots}`;
}

// ── Types ─────────────────────────────────────────────────────────────────────

type Message =
  // `images`: reference image(s) the user attached to THIS turn (Bug 5) — the
  // ready upload urls snapshotted at send time, shown as thumbnails in the bubble.
  | { type: "user"; text: string; context: string; ratio: string; images?: string[] }
  | {
      type: "loading";
      elapsed: number;
      isVideo: boolean;
      phase?: "generating" | "overlay" | "storyboard";
      // ── Video job resume fields (Bug D) ──────────────────────────────────
      // Stable id so an in-flight video poll can target THIS loading message by
      // id (multiple jobs can co-exist). Persisted with the project so a
      // re-entered project can reconnect the poll.
      id?: string;
      requestId?: string;
      videoModel?: string;      // fal model id used by /api/video-status
      videoProvider?: string;   // "ark" | undefined (fal) discriminator
      assetId?: string;         // server pending-row id for markGenerationComplete
      videoContext?: string;    // context label to attach to the resulting video
      overlayCtaText?: string;  // CTA text to bake into the overlay on resume
      overlayModel?: string;    // wf.videoModel at submit time (veo3/seeddance) for overlay
      overlayDuration?: number; // wf.videoDuration at submit time for overlay
      overlayLang?: string;     // outputLang at submit time for overlay
      // ── Honest video progress (Bug C) ───────────────────────────────────
      // Real poll status from /api/video-status (IN_QUEUE/IN_PROGRESS/…) drives
      // the phase label; no fake percentage for video.
      videoStatus?: string;
      // ── Image job resume fields (Bug 4) ──────────────────────────────────
      // The /api/generate-stream pending-row id (handed back via an SSE `pending`
      // frame). Persisted with the project so on re-entry resumeVideoJobs can poll
      // /api/generate-status and surface the finished image — instead of falsely
      // telling the user it was cancelled + refunded. Uses the shared `id` above
      // as the bubble handle. imageContext/imagePrompt reconstruct the result.
      imageAssetId?: string;
      imageContext?: string;
      imagePrompt?: string;
    }
  // `prompts` = the backend prompts used for generation. When ChatGPT (expand-prompt)
  //   SUCCEEDS with a Chinese-input brief, this IS the localized Chinese plan and is
  //   shown to the user. When it TIMES OUT/fails, this is the English fallback template
  //   (buildCommercialPrompt) — used for generation but NEVER shown (we render the
  //   Chinese buildCnPromptDisplay instead).
  // `fallbackFlags[i]` = true when style i fell back (English template) → show 中文 summary;
  //   false when ChatGPT returned successfully → show prompts[i] (its Chinese content).
  // `brief` = the user's original (Chinese) brief, used to render the Chinese fallback display.
  | { type: "prompt-select"; prompts: [string, string]; context: string; ratio: string; isVideo: boolean; isDetail?: boolean; chosenStyle?: number; brief?: string; fallbackFlags?: [boolean, boolean] }
  // 视频「AI 编剧分镜」卡片:替换视频的 2-变体提示词选择器。batch=best-of-N+评优结果,
  // chosen=用户当前在看的第几版 top 方案,ratio=点「用这版」时交给视频生成的比例快照。
  // resolved = 服务端「理解+联网」得到的干净 subject / 真实外观 / 参考图,透传给逐镜首帧(#4 反幻觉)。
  // editing = 用户是否在内联编辑这版分镜脚本(scene/旁白/字幕,#5)。
  | { type: "storyboard"; batch: StoryboardBatch; context: string; ratio: string; chosen?: number; used?: boolean; editing?: boolean; resolved?: { subject: string; appearance?: string; groundingRefUrl?: string } }
  // 逐镜首帧图(多镜成片第④步):frames[i] = 第 i 镜首帧 url(生成中为 null);shots 含逐镜信息
  // 供第⑤步图生视频用;presenter/ratio 透传给成片请求。filmStatus = 出片/拼接进度文案。
  | { type: "storyboard-frames"; id: string; frames: (string | null)[]; shots: { index: number; scene: string; camera?: string; dialogue?: string; durationS?: number }[]; presenter: PresenterMode; ratio: string; context: string; done?: boolean; failed?: boolean; filmStatus?: string; filmError?: string; filmErrorStage?: "stitching"; filmDone?: boolean }
  | { type: "result"; images: string[]; context: string; prompt?: string }
  | { type: "video"; videoUrl: string; context: string }
  | { type: "detail-sections"; sections: Array<{ title: string; url: string }>; productName: string; label?: string }
  | { type: "assistant"; text: string }
  | { type: "error"; text: string };

// ── Conversational memory: messages[] → compact history payload (Phase 2/3) ────
// Walks the chat transcript in order and produces (a) the `history` turns sent to
// /api/expand-prompt and (b) the asset manifest ("图1 — <prompt>") that lets the
// model + page agree on which prior image a back-reference points to. Every
// GENERATED image (result batch + each 详情图 section) gets a stable global label
// 图1, 图2 … in chronological order — that label is what flows through EDIT_TARGET
// back to a concrete URL. Videos contribute a text-only assistant turn (nothing to
// image-edit). User turns contribute their text. URLs are short CDN links — never
// base64. We cap how many prior turns we ship from the page (server then summarizes
// the overflow), so even a very long session stays bounded on the wire.
function sanitizeStoredMessages(value: unknown): Message[] {
  if (!Array.isArray(value)) return [];
  return value.filter((message): message is Message => {
    if (!message || typeof message !== "object") return false;
    const type = (message as { type?: unknown }).type;
    return type !== "result" && type !== "detail-sections";
  });
}

const MAX_HISTORY_TURNS_SENT = 24; // page-side cap; server summarizes older still
function buildChatHistory(messages: Message[]): { history: HistoryTurn[]; assetManifest: string; assetList: AssetEntry[] } {
  const turns: HistoryTurn[] = [];
  let imgCounter = 0;
  const nextLabel = () => `图${++imgCounter}`;

  for (const m of messages) {
    switch (m.type) {
      case "user":
        if (m.text?.trim()) turns.push({ role: "user", text: m.text.trim() });
        break;
      case "result": {
        const imageRefs: HistoryImageRef[] = (m.images ?? []).map((url) => ({
          url,
          prompt: m.prompt,
          label: nextLabel(),
        }));
        turns.push({
          role: "assistant",
          text: `生成了${imageRefs.length}张图片${m.prompt ? `（${snippet(m.prompt, 60)}）` : ""}`,
          imageRefs,
        });
        break;
      }
      case "detail-sections": {
        const imageRefs: HistoryImageRef[] = (m.sections ?? []).map((s) => ({
          url: s.url,
          prompt: `${m.productName} · ${s.title}`,
          label: nextLabel(),
        }));
        turns.push({
          role: "assistant",
          text: `生成了${m.label ?? "详情图"}共${imageRefs.length}张（${snippet(m.productName, 40)}）`,
          imageRefs,
        });
        break;
      }
      case "video":
        turns.push({ role: "assistant", text: "生成了一段视频" });
        break;
      // loading / prompt-select / error carry no durable context → skip.
      default:
        break;
    }
  }

  // Keep the labels stable across the trim: the manifest + assetList cover ALL
  // turns (so 图N numbering — and EDIT_TARGET resolution on the server — matches
  // the whole session), but only ship the most-recent MAX_HISTORY_TURNS_SENT
  // turns of conversational replay on the wire.
  const assetList = flattenAssets(turns);
  const assetManifest = buildAssetManifest(assetList);
  const trimmed = turns.length > MAX_HISTORY_TURNS_SENT ? turns.slice(-MAX_HISTORY_TURNS_SENT) : turns;
  return { history: trimmed, assetManifest, assetList };
}

// Canvas elements are a discriminated union (image | text). `width` is the box
// width in canvas-space; image height is derived from `aspect` (captured at add
// time), text height from its content. `rotation` is degrees clockwise about the
// box center. This is the model every canvas feature (C2–C8) builds on.
type BaseCanvasItem = {
  id: string;
  x: number;
  y: number;
  width: number;
  rotation: number;
  hidden?: boolean;
};
type ImageItem = BaseCanvasItem & {
  kind: "image";
  url: string;
  aspect: number;          // naturalHeight / naturalWidth, captured at add time
  aspectLoaded?: boolean;  // false only on the probe-error fallback
  sourcePrompt?: string;   // present only for generation results — enables 重新生成
  // Skeleton placeholder (perceived-speed): a sized shimmer tile dropped at
  // generation start that morphs into the real image in place when it completes.
  // `url` is "" while a placeholder. `placeholderFor` = the loadingId it belongs
  // to (correlation key for the swap). These items are transient — never saved
  // (stripPlaceholders) and never entered into undo history.
  placeholder?: boolean;
  placeholderFor?: string;
  placeholderError?: boolean;
  genStartedAt?: number;
};
type TextItem = BaseCanvasItem & {
  kind: "text";
  text: string;
  fontSize: number;
  color: string;
  // Rich-text styling — ALL optional so canvases saved before this shipped
  // (localStorage + project load) still parse. Defaults applied at render time.
  fontFamily?: string;     // default "'Noto Sans SC', sans-serif"
  fontWeight?: number;     // default 600 (bold toggle = 600 ↔ 800)
  italic?: boolean;        // default false
  underline?: boolean;     // default false
  strike?: boolean;        // default false
};
// Video lives on the canvas with the same geometry model as an image. `ratio` is
// width/height (≈1.78 for 16:9, the default) — height derives as width / ratio.
// `poster` is an optional first-frame thumbnail; while paused the <video> shows it.
type VideoItem = BaseCanvasItem & {
  kind: "video";
  url: string;
  poster?: string;
  ratio?: number; // width / height, captured at add time (default 16/9)
};
type CanvasItem = ImageItem | TextItem | VideoItem;

// ── Canvas geometry (C3) ─────────────────────────────────────────────────────
// Image height derives from the display aspect. Text height is an estimate:
// CJK glyphs advance ~0.95em, line-height 1.3 (only used for hit-testing /
// marquee / group boxes — actual rendering flows in the DOM).
function itemHeight(it: CanvasItem): number {
  if (it.kind === "image") return it.width * (it.aspect || 0.75);
  if (it.kind === "video") return it.width / (it.ratio || 16 / 9);
  const cpl = Math.max(1, Math.floor(it.width / (it.fontSize * 0.95)));
  let lines = 0;
  for (const seg of it.text.split("\n")) lines += Math.max(1, Math.ceil([...seg].length / cpl));
  return Math.max(1, lines) * it.fontSize * 1.3;
}

// Ratio key (1:1 / 9:16 / …) → aspect = naturalHeight / naturalWidth (the same
// convention ImageItem.aspect + itemHeight use). Lets a skeleton placeholder size
// itself to the chosen ratio before the real image's aspect is known. The incoming
// ratio is always a concrete key ("智能比例" is resolved to one by effectiveRatio).
function ratioToAspect(r: string): number {
  switch (r) {
    case "1:1": return 1;
    case "4:3": return 3 / 4;
    case "3:4": return 4 / 3;
    case "16:9": return 9 / 16;
    case "9:16": return 16 / 9;
    case "21:9": return 9 / 21;
    default: return 0.75;
  }
}

// Strip transient skeleton placeholders before persisting canvas state — a
// placeholder has url:"" and would rehydrate as a broken image otherwise.
function stripPlaceholders(items: CanvasItem[]): CanvasItem[] {
  return items.filter((it) => !(it.kind === "image" && it.placeholder));
}

// The item's 4 corners in canvas space, honoring rotation about the box center.
function itemCorners(it: CanvasItem): { x: number; y: number }[] {
  const h = itemHeight(it);
  const pts = [
    { x: it.x, y: it.y }, { x: it.x + it.width, y: it.y },
    { x: it.x + it.width, y: it.y + h }, { x: it.x, y: it.y + h },
  ];
  if (!it.rotation) return pts;
  const cx = it.x + it.width / 2, cy = it.y + h / 2;
  const r = (it.rotation * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r);
  return pts.map((p) => ({ x: cx + (p.x - cx) * c - (p.y - cy) * s, y: cy + (p.x - cx) * s + (p.y - cy) * c }));
}

// Axis-aligned marquee rect vs (possibly rotated) item box — SAT over 4 axes.
function rectIntersectsItem(rx: number, ry: number, rw: number, rh: number, it: CanvasItem): boolean {
  const q = itemCorners(it);
  const rect = [{ x: rx, y: ry }, { x: rx + rw, y: ry }, { x: rx + rw, y: ry + rh }, { x: rx, y: ry + rh }];
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  for (const [a, b] of [[0, 1], [1, 2]] as const) {
    const ex = q[b].x - q[a].x, ey = q[b].y - q[a].y, len = Math.hypot(ex, ey) || 1;
    axes.push({ x: -ey / len, y: ex / len });
  }
  for (const ax of axes) {
    let minQ = Infinity, maxQ = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const p of q) { const d = p.x * ax.x + p.y * ax.y; if (d < minQ) minQ = d; if (d > maxQ) maxQ = d; }
    for (const p of rect) { const d = p.x * ax.x + p.y * ax.y; if (d < minR) minR = d; if (d > maxR) maxR = d; }
    if (maxQ < minR || maxR < minQ) return false;
  }
  return true;
}

// 8 resize handles: local-fraction positions + cursors (cursors are for rotation 0).
const TRANSFORM_HANDLES: { key: string; lx: number; ly: number; cursor: string }[] = [
  { key: "nw", lx: 0, ly: 0, cursor: "nwse-resize" }, { key: "n", lx: 0.5, ly: 0, cursor: "ns-resize" },
  { key: "ne", lx: 1, ly: 0, cursor: "nesw-resize" }, { key: "e", lx: 1, ly: 0.5, cursor: "ew-resize" },
  { key: "se", lx: 1, ly: 1, cursor: "nwse-resize" }, { key: "s", lx: 0.5, ly: 1, cursor: "ns-resize" },
  { key: "sw", lx: 0, ly: 1, cursor: "nesw-resize" }, { key: "w", lx: 0, ly: 0.5, cursor: "ew-resize" },
];

// Memoized per-item renderer. The root InspirationPage re-renders on every
// generation tick (the 1s elapsed timer) and on every drag frame; without this
// memo, all N canvas items reconcile each time. Props are referentially stable
// (setters + ref) except item/isSelected/isLoading, which change only for the
// affected item — so unchanged items bail reconciliation. Selection & drag are
// delegated to the canvas container via [data-canvas-item], so this node is
// presentational + its own delete/resize handles.
const CanvasItemNode = memo(function CanvasItemNode({
  item, isSelected, loadingLabel, invZoom, isEditing, onHandleDown, onStartEdit, onEndEdit, onMagnifyVideo, commitHistory, setCanvasItems, setCanvasSelectedIds,
}: {
  item: CanvasItem;
  isSelected: boolean;
  loadingLabel?: string;
  invZoom: number; // 1/canvasZoom when selected (constant screen-size handles); 1 when not (memo bail)
  isEditing: boolean;
  onHandleDown: (e: React.MouseEvent, id: string, handle: string) => void;
  onStartEdit: (id: string) => void;
  onEndEdit: () => void;
  onMagnifyVideo: (url: string) => void;
  commitHistory: () => void;
  setCanvasItems: Dispatch<SetStateAction<CanvasItem[]>>;
  setCanvasSelectedIds: Dispatch<SetStateAction<Set<string>>>;
}) {
  const { t } = useI18n();
  const h = itemHeight(item);
  const isText = item.kind === "text";
  return (
    <div
      data-canvas-item={item.id}
      onDoubleClick={isText ? (e) => { e.stopPropagation(); onStartEdit(item.id); } : undefined}
      style={{
        position: "absolute", left: item.x, top: item.y, width: item.width, height: h,
        transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
        transformOrigin: "center center",
        cursor: isSelected ? "move" : "pointer", userSelect: "none",
        borderRadius: isText ? 0 : isSelected ? 6 : 4,
        boxShadow: isText
          ? (isSelected ? "0 0 0 2px var(--et-accent)" : "none")
          : (isSelected ? "0 0 0 2px var(--et-accent), 0 8px 32px rgba(0,0,0,0.6)" : "0 4px 16px rgba(0,0,0,0.4)"),
        zIndex: isSelected ? 10 : 1,
      }}
    >
      {item.kind === "image" ? (
        item.placeholder ? (
          // Skeleton placeholder: shimmer + dots + honest-ish progress bar, sized to
          // the chosen ratio, until the real image swaps into this same tile.
          <div style={{
            position: "absolute", inset: 0, borderRadius: "inherit", overflow: "hidden",
            background: item.placeholderError ? "rgba(var(--et-accent-rgb),0.06)" : "var(--et-surface)",
            border: "1px solid rgba(var(--et-accent-rgb),0.15)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10,
          }}>
            {item.placeholderError ? (
              <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(var(--et-ink-rgb),0.5)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("生成失败", "Failed")}</span>
            ) : (
              <>
                <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(90deg, rgba(var(--et-accent-rgb),0) 0%, rgba(var(--et-accent-rgb),0.18) 50%, rgba(var(--et-accent-rgb),0) 100%)", animation: "placeholderShimmer 1.6s ease-in-out infinite" }} />
                <div style={{ display: "flex", gap: 6, zIndex: 1 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 1, animation: "canvasDot 1s ease-in-out infinite" }} />
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 0.6, animation: "canvasDot 1s ease-in-out 0.15s infinite" }} />
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 0.3, animation: "canvasDot 1s ease-in-out 0.3s infinite" }} />
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(var(--et-ink-rgb),0.7)", fontFamily: "'Noto Sans SC', sans-serif", zIndex: 1 }}>{t("AI图片生成中…", "AI generating image…")}</span>
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: "rgba(var(--et-ink-rgb),0.08)" }}>
                  <div style={{ height: "100%", background: "linear-gradient(90deg, var(--et-accent), var(--et-accent-soft))", width: 0, animation: "placeholderProgress 30s cubic-bezier(0.15,0.85,0.3,1) forwards" }} />
                </div>
              </>
            )}
          </div>
        ) : (
          <img src={item.url} alt="" draggable={false}
            style={{ width: "100%", height: "100%", display: "block", borderRadius: "inherit", pointerEvents: "none" }} />
        )
      ) : item.kind === "video" ? (
        <>
          {/* Paused poster frame — preload="metadata" shows the first frame; no autoplay */}
          <video
            src={item.url}
            poster={item.poster}
            muted
            playsInline
            preload="metadata"
            draggable={false}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                const r = v.videoWidth / v.videoHeight;
                setCanvasItems((prev) => prev.map((ci) =>
                  ci.id === item.id && ci.kind === "video" && (ci.ratio === undefined || Math.abs((ci.ratio || 0) - r) > 0.001)
                    ? { ...ci, ratio: r } : ci));
              }
            }}
            style={{ width: "100%", height: "100%", display: "block", objectFit: "cover", borderRadius: "inherit", pointerEvents: "none", background: "#000" }}
          />
          {/* Play badge — click to open the full-screen player overlay */}
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onMagnifyVideo(item.url); }}
            title={t("放大播放", "Play")}
            style={{
              position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)",
              width: 52, height: 52, borderRadius: "50%",
              background: "rgba(13,13,26,0.62)", border: "1.5px solid rgba(var(--et-ink-rgb),0.85)",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", zIndex: 5, backdropFilter: "blur(2px)",
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff" aria-hidden><path d="M8 5v14l11-7z" /></svg>
          </button>
        </>
      ) : isEditing ? (
        <textarea
          autoFocus
          value={item.text}
          onChange={(e) => { const v = e.target.value; setCanvasItems((prev) => prev.map((ci) => (ci.id === item.id && ci.kind === "text" ? { ...ci, text: v } : ci))); }}
          onBlur={onEndEdit}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur(); }}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            background: "transparent", color: item.color, fontSize: item.fontSize,
            fontFamily: item.fontFamily ?? "'Noto Sans SC', sans-serif", lineHeight: 1.3,
            fontWeight: item.fontWeight ?? 600,
            fontStyle: item.italic ? "italic" : "normal",
            textDecoration: [item.underline && "underline", item.strike && "line-through"].filter(Boolean).join(" ") || "none",
            border: "none", outline: `${1 * invZoom}px dashed rgba(var(--et-accent-rgb),0.6)`,
            resize: "none", padding: 0, overflow: "hidden",
          }}
        />
      ) : (
        <div style={{
          width: "100%", minHeight: "100%", color: item.color, fontSize: item.fontSize,
          fontFamily: item.fontFamily ?? "'Noto Sans SC', sans-serif", lineHeight: 1.3,
          fontWeight: item.fontWeight ?? 600,
          fontStyle: item.italic ? "italic" : "normal",
          textDecoration: [item.underline && "underline", item.strike && "line-through"].filter(Boolean).join(" ") || "none",
          whiteSpace: "pre-wrap", wordBreak: "break-word", pointerEvents: "none",
        }}>{item.text}</div>
      )}
      {isSelected && !isEditing && (
        <>
          <button
            onClick={(e) => { e.stopPropagation(); commitHistory(); setCanvasItems((prev) => prev.filter((ci) => ci.id !== item.id)); setCanvasSelectedIds((prev) => { const n = new Set(prev); n.delete(item.id); return n; }); }}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: "absolute", top: -12 * invZoom, right: -12 * invZoom, width: 20 * invZoom, height: 20 * invZoom,
              background: "var(--et-surface)", border: `${1.5 * invZoom}px solid rgba(var(--et-ink-rgb),0.25)`, borderRadius: "50%",
              color: "rgba(var(--et-ink-rgb),0.75)", fontSize: 11 * invZoom, fontWeight: 600, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              zIndex: 21, lineHeight: 1, boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#E5484D"; e.currentTarget.style.color = "#fff"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "var(--et-surface)"; e.currentTarget.style.color = "rgba(var(--et-ink-rgb),0.75)"; }}
          >×</button>
          {/* 8-point resize handles — constant screen size via invZoom (text: no n/s, height flows from content) */}
          {(isText ? TRANSFORM_HANDLES.filter((hd) => hd.key !== "n" && hd.key !== "s") : TRANSFORM_HANDLES).map((hd) => (
            <div
              key={hd.key}
              onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onHandleDown(e, item.id, hd.key); }}
              style={{
                position: "absolute",
                left: `${hd.lx * 100}%`, top: `${hd.ly * 100}%`,
                width: 12 * invZoom, height: 12 * invZoom,
                transform: "translate(-50%, -50%)",
                background: "#fff", border: `${1.5 * invZoom}px solid rgba(0,0,0,0.2)`, borderRadius: "50%",
                boxShadow: "0 1px 4px rgba(0,0,0,0.35)",
                cursor: hd.cursor, zIndex: 20,
              }}
            />
          ))}
          {/* rotation handle below bottom-center */}
          <div
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onHandleDown(e, item.id, "rotate"); }}
            style={{
              position: "absolute", left: "50%", top: `calc(100% + ${26 * invZoom}px)`,
              width: 26 * invZoom, height: 26 * invZoom,
              transform: "translate(-50%, -50%)",
              background: "#fff", border: `${1.5 * invZoom}px solid rgba(0,0,0,0.15)`, borderRadius: "50%",
              boxShadow: "0 1px 5px rgba(0,0,0,0.4)",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "grab", zIndex: 20,
            }}
          >
            <svg width={14 * invZoom} height={14 * invZoom} viewBox="0 0 24 24" fill="none" stroke="#333" strokeWidth="2.2" strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-2.6-6.3" /><path d="M21 3v6h-6" />
            </svg>
          </div>
        </>
      )}
      {loadingLabel && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(13,13,26,0.55)", borderRadius: "inherit", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 1, animation: "canvasDot 1s ease-in-out infinite" }} />
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 0.6, animation: "canvasDot 1s ease-in-out 0.15s infinite" }} />
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--et-accent)", opacity: 0.3, animation: "canvasDot 1s ease-in-out 0.3s infinite" }} />
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#fff", fontFamily: "'Noto Sans SC', sans-serif", textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}>{t(`${loadingLabel}中...`, `${enLabel(loadingLabel)}...`)}</span>
        </div>
      )}
    </div>
  );
});

type DropdownId = "type" | "platform" | "audience" | "mood" | "style" | "language" | "quality" | "duration" | "resolution";

// ── EN display labels for fixed Chinese domain values (display only — the
//    Chinese strings remain the canonical keys sent to workflow/APIs) ─────────
const EN_LABELS: Record<string, string> = {
  // deliverable short labels + full names
  "主图": "Hero", "详情图": "Detail Page", "白底": "White BG", "单图": "Single Shot",
  "主图视频": "Hero Video", "品牌视频": "Brand Video", "产品主图": "Hero Image",
  "种草": "Seeding", "种草视频": "Seeding Video", "品牌宣传": "Brand Film",
  // deliverable descriptions
  "转化率优化主图": "Conversion-optimized hero", "多角度产品展示": "Multi-angle showcase",
  "纯白背景电商标准": "Clean white-background standard", "单品场景展示": "Single-product scene",
  "电商主图动态视频": "Animated hero video", "小红书/抖音种草": "RED / Douyin seeding", "品牌形象宣传片": "Brand image film",
  // platforms
  "小红书": "Xiaohongshu", "抖音": "Douyin", "淘宝": "Taobao", "京东": "JD.com",
  "拼多多": "Pinduoduo", "阿里巴…": "Alibaba", "通用": "General",
  // audiences
  "精致女性": "Refined women", "Z世代": "Gen Z", "职场精英": "Professionals", "宝妈群体": "Moms", "潮流人群": "Trendsetters",
  // moods
  "憧憬": "Aspirational", "活力": "Energetic", "温暖": "Warm", "奢华": "Luxury", "极简": "Minimal", "趣味": "Playful",
  // styles + custom-builder chips
  "简约": "Minimal", "时尚": "Fashion", "可爱": "Cute", "科技": "Tech", "商务": "Business",
  "复古": "Retro", "动感": "Dynamic", "西式": "Western", "现代": "Modern",
  "高端": "Premium", "活泼": "Lively", "专业": "Professional",
  "白底主图": "White-BG Hero", "渐变背景": "Gradient", "生活场景": "Lifestyle scene", "纯色背景": "Solid color",
  // ecom type + video language options
  "国际电商": "Global e-commerce", "国内电商": "China e-commerce",
  "英文": "English", "中文": "Chinese", "日文": "Japanese", "韩文": "Korean",
  // seedance skills (short)
  "电商": "Ecom", "动设": "Motion", "品牌": "Brand", "钩子": "Hook", "电影": "Cinema",
  "卡通": "Cartoon", "漫画": "Comic", "打斗": "Action", "动漫": "Anime", "美食": "Food", "房产": "Realty", "写实": "Realistic",
  // seedance skills (full labels)
  "电商广告": "E-commerce ad", "动态设计广告": "Motion-design ad", "产品360°": "Product 360°",
  "品牌故事": "Brand story", "社交钩子": "Social hook", "电影级": "Cinematic", "卡通动画": "Cartoon animation",
  "漫画转视频": "Comic-to-video", "打斗场景": "Fight scene", "动漫动作": "Anime action", "音乐视频": "Music video",
  "时尚画册": "Fashion lookbook", "美食饮品": "Food & drink", "房产展示": "Real-estate showcase", "人物写实": "Realistic people",
  // canvas AI-tool labels (also used as loading-state keys)
  "AI抠图": "AI Cutout", "无损放大": "Upscale", "换背景": "Scene Swap", "换色": "Recolor",
  "合并图层": "Merge Layers", "重新生成": "Regenerate", "裁剪": "Crop", "局部重绘": "Inpaint",
  "智能延展": "Expand", "图片翻译": "Translate", "AI超清": "AI HD", "质感增强": "Creative Enhance", "图文分离": "Split Text",
  // alignment
  "左对齐": "Align left", "右对齐": "Align right", "水平居中": "Center H",
  "顶对齐": "Align top", "底对齐": "Align bottom", "垂直居中": "Center V",
  // upload labels
  "上传产品图": "Upload product photo", "上传参考图": "Upload reference image", "上传品牌素材": "Upload brand asset",
  // message context labels
  "图片生成": "Image", "视频生成": "Video", "创作": "Create",
  // detail-sections msg.label
  "主图套图": "Product Images",
  // platform section titles — main roles
  "搜索首图": "Search Hero", "卖点对比图": "Key Selling", "场景种草图": "Lifestyle Scene",
  "信任背书图": "Trust Badge", "纯白底图": "White BG", "纯白底识别图": "White BG (ID)",
  "核心卖点图": "Key Selling", "细节做工图": "Detail Craft", "使用场景图": "Usage Scene",
  "信任质保图": "Trust & Warranty", "低价首图": "Low-Price Hero", "痛点竞品图": "Pain vs Competition",
  "大容量场景图": "Capacity Scene", "规格多SKU图": "Multi-SKU", "商城首图": "Shop Hero",
  "实测对比图": "Test Comparison", "真人种草图": "Lifestyle Photo", "材质特写图": "Material Close-up",
  "真人首图": "Real Person Hero", "痛点效果图": "Pain Effect", "细节溯源图": "Detail Traceability",
  "搜索封面首图": "Search Cover", "差异化对比图": "Differentiation", "工厂资质图": "Factory Credentials",
  // platform section titles — detail modules
  "首屏KV海报": "Hero KV Banner", "痛点共鸣": "Pain Point", "核心卖点矩阵": "Key Selling Points",
  "细节特写举证": "Detail Close-up", "多场景种草": "Multi-Scene", "竞品对比": "Vs Competition",
  "信任背书": "Trust Badge", "规格参数": "Specifications", "常见问题": "FAQ", "售后保障": "After-sales",
  "首屏低价海报": "Low-Price Hero", "痛点竞品": "Pain vs Competition", "核心卖点": "Key Selling",
  "细节举证": "Detail Proof", "大容量场景": "Capacity Scene", "首屏氛围海报": "Atmosphere Hero",
  "实测对比": "Test Comparison", "真人种草": "Lifestyle Photo", "材质特写": "Material Close-up",
  "送礼场景": "Gift Scene", "首屏真人海报": "Real Person Hero", "痛点效果": "Pain Effect",
  "细节溯源": "Detail Traceability", "首屏货源海报": "Source Hero", "差异化对比": "Differentiation",
  "规格多SKU": "Multi-SKU", "细节做工": "Craftsmanship", "工厂资质": "Factory Credentials",
  "代发服务": "Dropship Service",
};
const enLabel = (zh: string) => EN_LABELS[zh] ?? zh;


const RATIOS = [
  { label: "智能", key: "智能比例" },
  { label: "1:1",  key: "1:1"  },
  { label: "4:3",  key: "4:3"  },
  { label: "3:4",  key: "3:4"  },
  { label: "16:9", key: "16:9" },
  { label: "9:16", key: "9:16" },
  { label: "21:9", key: "21:9" },
];

type PlatformPill = { name: string; icon: string; color: string; iconSrc?: string };

const INTL_PLATFORMS: PlatformPill[] = [
  { name: "Amazon",    icon: "a",  color: "#FF9900", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/amazon.svg" },
  { name: "Temu",      icon: "T",  color: "#FF6600", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/temu.svg" },
  { name: "Shopee",    icon: "S",  color: "#EE4D2D", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopee.svg" },
  { name: "TikTok",    icon: "♪",  color: "#010101", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/tiktok.svg" },
  { name: "AliExpress", icon: "A",  color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/aliexpress.svg" },
  { name: "阿里巴巴",   icon: "阿", color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/alibaba.svg" },
  { name: "OZON",      icon: "O",  color: "#005BFF", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ozon.svg" },
  { name: "Lazada",    icon: "L",  color: "#6B2D8B", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/lazada.svg" },
  { name: "DHgate",    icon: "D",  color: "#E60026", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/dhgate.svg" },
  { name: "Coupang",   icon: "C",  color: "#E31837", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/coupang.svg" },
  { name: "11Street",  icon: "11", color: "#E60028" },
  { name: "Wayfair",   icon: "W",  color: "#7B189F", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/wayfair.svg" },
  { name: "Etsy",      icon: "E",  color: "#F1641E", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/etsy.svg" },
  { name: "Noon",      icon: "N",  color: "#FEEE00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/noon.svg" },
  { name: "eBay",      icon: "e",  color: "#E53238", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ebay.svg" },
];

const DOMESTIC_PLATFORMS: PlatformPill[] = [
  { name: "淘宝", icon: "淘", color: "#FF5000", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/taobao.svg" },
  { name: "京东", icon: "J",  color: "#CC0000", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/jd.svg" },
  { name: "拼多多", icon: "拼", color: "#E02E24", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/pinduoduo.svg" },
  { name: "1688", icon: "1",  color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/1688.svg" },
  { name: "小红书", icon: "小", color: "#FF2442", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/xiaohongshu.svg" },
  { name: "抖音", icon: "♪",  color: "#010101", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/douyin.svg" },
];

// Maps a workflow Platform name → full-color brand icon slug under /public/platform-icons.
// Platforms without an entry (Instagram, 11Street, 通用) gracefully fall back to the dot.
const PLATFORM_ICON_SLUGS: Record<string, string> = {
  "小红书": "xiaohongshu",
  "TikTok": "tiktok",
  "TikTok Shop": "tiktok",
  "Amazon": "amazon",
  "抖音": "douyin",
  "Shopee": "shopee",
  "淘宝": "taobao",
  "京东": "jd",
  "拼多多": "pinduoduo",
  "1688": "1688",
  "Temu": "temu",
  "AliExpress": "aliexpress",
  "阿里巴巴": "alibaba",
  "OZON": "ozon",
  "Lazada": "lazada",
  "DHgate": "dhgate",
  "Coupang": "coupang",
  "Wayfair": "wayfair",
  "Etsy": "etsy",
  "Noon": "noon",
  "eBay": "ebay",
};

const POST_ACTIONS = [
  { label: "AI抠图",  cost: 5  },
  { label: "裁剪",    cost: null },
  { label: "局部重绘", cost: 10 },
  { label: "无损放大", cost: 10 },
  { label: "AI超清",  cost: 10 },
];

const RESOLUTION_MAP: Record<string, string> = {
  "480P": "480p", "720P": "720p", "1080P": "1080p",
};

// ── Dropdown pill ─────────────────────────────────────────────────────────────

interface DropOption {
  value: string;
  label: string;
  sub?: string;
  badge?: string;
  dot?: string;
  iconSrc?: string;
}

function DropdownPill({
  label,
  selectedValue,
  selectedLabel,
  options,
  onChange,
  isOpen,
  onToggle,
  alignRight,
}: {
  label: string;
  selectedValue: string | null;
  selectedLabel?: string | null;
  options: DropOption[];
  onChange: (v: string | null) => void;
  isOpen: boolean;
  onToggle: () => void;
  alignRight?: boolean;
}) {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const hasValue = selectedValue !== null;
  const displayLabel = selectedLabel ?? selectedValue ?? label;

  return (
    <div style={{ position: "relative", zIndex: isOpen ? 310 : 1, flexShrink: 0 }}>
      {/* Trigger pill */}
      <button
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          padding: "4px 9px",
          borderRadius: 999,
          fontSize: 12,
          fontFamily: "'Noto Sans SC', sans-serif",
          cursor: "pointer",
          border: hasValue || isOpen
            ? "1px solid rgba(var(--et-accent-rgb),0.55)"
            : `1px solid ${tokens.borderAlpha(0.1)}`,
          background: hasValue || isOpen
            ? "rgba(var(--et-accent-rgb),0.14)"
            : tokens.textAlpha(0.04),
          color: hasValue || isOpen ? tokens.accentSoft : tokens.textAlpha(0.42),
          transition: "all 0.12s ease",
        }}
      >
        {hasValue && (
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: "var(--et-accent-soft)",
              flexShrink: 0,
            }}
          />
        )}
        <span>{displayLabel}</span>
        <svg
          width="8"
          height="8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          viewBox="0 0 24 24"
          style={{
            transform: isOpen ? "rotate(180deg)" : "none",
            transition: "transform 0.14s ease",
          }}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {/* Popover */}
      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            bottom: "calc(100% + 7px)",
            ...(alignRight ? { right: 0 } : { left: 0 }),
            minWidth: 168,
            maxHeight: 240,
            overflowY: "auto",
            background: tokens.cardAlt,
            border: `1px solid ${tokens.borderAlpha(0.1)}`,
            borderRadius: 10,
            boxShadow: "0 -12px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(var(--et-accent-rgb),0.1)",
            zIndex: 310,
          }}
        >
          {/* Clear row */}
          {hasValue && (
            <button
              onClick={() => { onChange(null); onToggle(); }}
              style={{
                width: "100%",
                padding: "7px 12px",
                background: "transparent",
                border: "none",
                borderBottom: `1px solid ${tokens.borderAlpha(0.06)}`,
                color: tokens.textAlpha(0.28),
                fontSize: 11,
                cursor: "pointer",
                textAlign: "left",
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              {t("✕ 清除选择", "✕ Clear selection")}
            </button>
          )}

          {options.map((opt, i) => {
            const active = selectedValue === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => {
                  onChange(active ? null : opt.value);
                  onToggle();
                }}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  background: active ? "rgba(var(--et-accent-rgb),0.14)" : "transparent",
                  border: "none",
                  borderBottom:
                    i < options.length - 1
                      ? `1px solid ${tokens.borderAlpha(0.04)}`
                      : "none",
                  color: active ? tokens.accentSoft : tokens.textAlpha(0.72),
                  fontSize: 12,
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {opt.iconSrc ? (
                  <img
                    src={opt.iconSrc}
                    width={16}
                    height={16}
                    style={{ borderRadius: 4, display: "block", flexShrink: 0, objectFit: "cover" }}
                    alt=""
                  />
                ) : opt.dot ? (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: opt.dot,
                      flexShrink: 0,
                    }}
                  />
                ) : null}
                <span style={{ flex: 1 }}>
                  {opt.label}
                  {opt.sub && (
                    <span
                      style={{
                        display: "block",
                        fontSize: 10,
                        color: tokens.textAlpha(0.28),
                        marginTop: 1,
                      }}
                    >
                      {opt.sub}
                    </span>
                  )}
                </span>
                {opt.badge && (
                  <span
                    style={{
                      fontSize: 10,
                      color: tokens.textAlpha(0.28),
                      background: tokens.textAlpha(0.06),
                      padding: "1px 5px",
                      borderRadius: 4,
                    }}
                  >
                    {opt.badge}
                  </span>
                )}
                {active && (
                  <svg
                    width="10"
                    height="10"
                    fill="none"
                    stroke="#8f7cff"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

// Relative time label for project cards (今天/昨天/N天前/date).
function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const day = 86400000;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < day) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 2 * day) return "昨天";
  if (diff < 7 * day) return `${Math.floor(diff / day)}天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export default function InspirationPage() {
  // ecomType lives above useWorkflow so it can drive market rules into the
  // orchestration template (China vs Western), which feeds the "direct generate"
  // path (AI优化 off). Declared here, used by the settings panel below.
  const [ecomType, setEcomType] = useState<"international" | "domestic">("international");
  // Detected language of the user's current input, threaded into useWorkflow so the
  // FALLBACK commercial-prompt template (used when AI优化 is off/fails) is written in
  // the user's INPUT language, not the market. Default 'zh' (empty/ambiguous → 中文).
  // Kept in sync with the composer text in the input handlers below.
  const [inputLang, setInputLang] = useState<TemplateLang>("zh");
  const wf = useWorkflow(ecomType, inputLang);
  const { orchestration, contextTrail } = wf;
  // Live mirror of the current engine, so async upload callbacks read the
  // up-to-date mode without re-creating the callback on every engine switch.
  const wfRef = useRef(wf);
  wfRef.current = wf;
  const { t, lang } = useI18n();
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  const videoType = wf.deliverable === "种草视频" ? "grass" : wf.deliverable === "品牌宣传" ? "brand" : "main";


  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<string | null>(null);
  // Active project (one conversation = one project). The flat szyqai_* keys hold
  // the live working copy; on every change it's also snapshotted into this project.
  const [currentProjectId, setCurrentProjectId] = useState<string>("");
  const currentProjectIdRef = useRef("");
  currentProjectIdRef.current = currentProjectId;
  const [showHistory, setShowHistory] = useState(false);
  const [projectList, setProjectList] = useState<ProjectMeta[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showParams, setShowParams] = useState(false);
  const [showKBModal, setShowKBModal] = useState(false);
  const [kbPlatform, setKbPlatform] = useState("Amazon");
  const [kbUploading, setKbUploading] = useState(false);
  const [kbSaving, setKbSaving] = useState(false);
  const [kbPreview, setKbPreview] = useState<string | null>(null);

  useEffect(() => {
    try { setMessages(sanitizeStoredMessages(JSON.parse(localStorage.getItem("szyqai_messages") ?? "[]"))); } catch {}
    try { setSelectedImage(localStorage.getItem("szyqai_selectedImage")); } catch {}
    try { setSelectedVideo(localStorage.getItem("szyqai_selectedVideo")); } catch {}
  }, []);
  const [kbImageUrl, setKbImageUrl] = useState<string | null>(null);
  const [kbAnalysis, setKbAnalysis] = useState<string | null>(null);
  const [kbEntries, setKbEntries] = useState<Record<string, string[]>>({});
  // Output language is now SERVER-AUTHORITATIVE from the user's INPUT language
  // (Winston's decision): the LLM prompt + in-image text always match how the user
  // typed, never the market/ecomType toggle. `outputLang` no longer drives the image
  // prompt language (the backend ignores it there); it survives only for overlays /
  // video CTA / manual override. Default 中文 (our base is Chinese sellers); NOT
  // bound to ecomType anymore.
  const [outputLang, setOutputLang] = useState("中文");
  const [imageUnitCost, setImageUnitCost] = useState(20);
  const [promptOptimizeCost, setPromptOptimizeCost] = useState(10);
  // Whether the user has EXPLICITLY picked these pills. The underlying value
  // Specs are pre-selected and shown highlighted from the start so users can see
  // the active defaults (语言 / 画质 / 分辨率 / 视频语言), matching 类型 / 平台 which
  // now also default to a concrete value. Each *Chosen flag starts true; deselecting
  // a pill (onChange → null) flips it back to the placeholder.
  const [langChosen, setLangChosen] = useState(false);
  const [qualityChosen, setQualityChosen] = useState(true);
  const [videoLangChosen, setVideoLangChosen] = useState(true);
  const [resolutionChosen, setResolutionChosen] = useState(true);
  const [openDropdown, setOpenDropdown] = useState<DropdownId | null>(null);
  const [showQueuePanel, setShowQueuePanel] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  // Is the global guided tour running? Used to suppress the version modal during the tour.
  const tourActive = useTourActive();
  // 版本更新弹窗:只在「没看过当前版本」时弹一次(看过即记 localStorage,换版本号才再弹)。
  // 用 useEffect 而非 useState 初始化,避免 SSR 读不到 localStorage 造成 hydration 不一致。
  useEffect(() => {
    try { if (localStorage.getItem("szyqai_version_seen") !== VERSION) setShowVersionModal(true); } catch {}
  }, []);
  useEffect(() => {
    fetch("/api/model-costs")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        const n = Number(d?.imageGenerate);
        if (Number.isFinite(n) && n > 0) setImageUnitCost(Math.floor(n));
        const p = Number(d?.promptOptimize);
        if (Number.isFinite(p) && p > 0) setPromptOptimizeCost(Math.floor(p));
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const explicit = normalizeOutputLang(outputLang);
    // inputLang only drives the legacy zh/en fallback template. Preserve the
    // full language picker value in outputLang for backend prompt generation;
    // otherwise Korean/Japanese/etc. get collapsed to English too early.
    if (explicit === "中文") setInputLang("zh");
    else if (explicit === "English") setInputLang("en");
  }, [outputLang]);
  const outputLangFor = useCallback(
    (text?: string | null) => (langChosen ? outputLang : detectLang(text || "")),
    [langChosen, outputLang],
  );
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  // ── "继续编辑" edit source (Phase 0 chat-iterate) ──────────────────────────
  // When the user taps 继续编辑 on a generated result image, that image's URL is
  // parked here. The next 生成图片 routes it through the existing image-to-image
  // edit path (gpt-image-2/edit) — same plumbing `uploadedImageUrl` already uses,
  // so no backend change. Cleared after submit / on the ✕ chip. Works without the
  // canvas, so it's the only edit affordance available on mobile.
  const [editSourceUrl, setEditSourceUrl] = useState<string | null>(null);
  // Effective image-to-image source: an explicit upload wins, else the parked
  // generated image. Read everywhere the old code read `uploadedImageUrl`.
  const editImageUrl = uploadedImageUrl ?? editSourceUrl;
  // ── Multi-modal upload tray (images ≤7 / video ≤3 / audio ≤1). This is the
  // source of truth for the new chat-box. `uploadedImageUrl` above is kept
  // anchored to the FIRST image via an effect so every existing flow
  // (image-edit, expand-prompt, 详情图, image→video) keeps working untouched.
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [genPhase, setGenPhase] = useState<"idle" | "thinking" | "generating">("idle");
  const [promptDraft, setPromptDraft] = useState("");
  const [promptTab, setPromptTab] = useState<0 | 1 | 2>(0);
  const [expandedPromptCards, setExpandedPromptCards] = useState<Set<number>>(new Set());
  const [useAIOptimization, setUseAIOptimization] = useState(true);
  // 深入思考 / Deep Think: when ON (only meaningful while AI优化 is ON), expand-prompt
  // runs a multi-step reasoning chain instead of a single call → stronger prompt,
  // a few extra seconds. Sent as `deepThink:true` in baseBody.
  const [deepThink, setDeepThink] = useState(false);
  const [aiRewriteLoading, setAiRewriteLoading] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [hasInputText, setHasInputText] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasItems, setCanvasItems] = useState<CanvasItem[]>([]);
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 });
  const [canvasZoom, setCanvasZoom] = useState(0.55);
  const [canvasSelectedIds, setCanvasSelectedIds] = useState<Set<string>>(new Set());
  const [rubberBand, setRubberBand] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null);
  // Smart-alignment guide lines shown while dragging items (canvas-space coords).
  const [alignGuides, setAlignGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [aiToolLoading, setAiToolLoading] = useState<Record<string, string>>({}); // itemId -> tool label (drives the in-place "<label>中..." overlay; map so batch works)
  const [scenePrompt, setScenePrompt] = useState("");
  const [showSceneInput, setShowSceneInput] = useState(false);
  const [recolorPrompt, setRecolorPrompt] = useState("");
  const [showRecolorInput, setShowRecolorInput] = useState(false);
  // new AI-tool UIs (translate / outpaint panels + crop / inpaint overlays)
  const [showTranslateInput, setShowTranslateInput] = useState(false);
  const [showOutpaintPanel, setShowOutpaintPanel] = useState(false);
  const [outpaintDir, setOutpaintDir] = useState<"up" | "down" | "left" | "right" | "all">("all");
  const [outpaintAmount, setOutpaintAmount] = useState(256);
  const [cropTarget, setCropTarget] = useState<ImageItem | null>(null);
  const [inpaintTarget, setInpaintTarget] = useState<ImageItem | null>(null);
  const [inpaintPrompt, setInpaintPrompt] = useState("");
  // C1 — tool mode (select vs hand/pan), transient space-hand, right-click menu
  const [canvasTool, setCanvasTool] = useState<"select" | "hand" | "text">("select");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const addImageInputRef = useRef<HTMLInputElement>(null);
  const canvasDragRef = useRef<{ type: "pan" | "item" | "select"; startMouseX: number; startMouseY: number; startOffsetX: number; startOffsetY: number; itemId?: string; itemStartX?: number; itemStartY?: number; members?: { id: string; x: number; y: number }[] } | null>(null);
  const [editedStyle0, setEditedStyle0] = useState("");
  const [editedStyle1, setEditedStyle1] = useState("");
  const [customStyle, setCustomStyle] = useState("");
  const [customBg, setCustomBg] = useState("");
  const [customHighlight, setCustomHighlight] = useState("");
  const [customExtra, setCustomExtra] = useState("");
  // Default to the lowest (fastest) quality so the 画质 pill shows a selected
  // default and image gen stays well under the Vercel function timeout.
  const [imageQuality, setImageQuality] = useState<"low" | "medium" | "high">("low");
  const [videoLang, setVideoLang] = useState("中文");
  // 视频成片语言独立于分镜脚本语言：脚本始终由客户输入文本判定，
  // 这里仅驱动最终视频的对白、字幕和画面文字。
  const videoOutputLang = normalizeOutputLang(videoLang) ?? "中文";
  const [selectedPlatform, setSelectedPlatform] = useState("Amazon");
  // Single source of truth for picking a platform pill: keep the visual highlight
  // (selectedPlatform → also the agentMode platformHint) and the prompt driver
  // (wf.platform → expand-prompt + orchestration template) in lock-step, so a
  // highlighted platform always actually reaches generation. Every UI pill name
  // is a valid Platform now, so this never silently drops to null.
  const selectPlatform = useCallback((name: string) => {
    setSelectedPlatform(name);
    wf.setPlatform(ALL_PLATFORMS.includes(name as Platform) ? (name as Platform) : null);
  }, [wf]);
  // Remember the chosen platform per market, so switching 国际/国内 and back
  // restores the user's last pick instead of snapping to the first platform.
  const lastPlatformRef = useRef<{ international: string; domestic: string }>({ international: "Amazon", domestic: "淘宝" });
  useEffect(() => {
    if (selectedPlatform) lastPlatformRef.current[ecomType] = selectedPlatform;
  }, [selectedPlatform, ecomType]);
  // Switching 国际/国内 restores that market's last-used platform + in-image text
  // language default. Shared by the settings toggle and the guided tour so they
  // can't drift apart.
  const switchEcomType = useCallback((next: "international" | "domestic") => {
    setEcomType(next);
    selectPlatform(lastPlatformRef.current[next]);
    // NOTE: no longer touches outputLang — language follows the user's INPUT, not
    // the market (Winston's decision). ecomType now drives aesthetics only.
  }, [selectPlatform]);
  // First load: push the default platform into wf.platform so the 平台 pill shows
  // the (already-highlighted) default instead of an empty grey label. Goes through
  // the single-source selectPlatform so selectedPlatform + wf.platform stay in
  // lock-step. Runs once; later project/payload restores override it normally.
  useEffect(() => {
    selectPlatform(lastPlatformRef.current[ecomType]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Shared 电商类型 + 电商平台 controls. Rendered in BOTH image and video modes so
  // image users can pick market + platform too (previously these only existed in
  // video mode, so image generation silently ignored ecomType/platform choices).
  const renderEcomTypeAndPlatform = () => (
    <>
      {/* 电商类型 */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>电商类型</div>
        <div style={{ display: "flex", background: "rgba(var(--et-ink-rgb),0.04)", borderRadius: 9, padding: 3, gap: 2 }}>
          {([
            { value: "international", label: "国际电商", icon: "⊕" },
            { value: "domestic",      label: "国内电商", icon: "CN" },
          ] as const).map((opt) => (
            <button
              key={opt.value}
              onClick={() => switchEcomType(opt.value)}
              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "6px 0", border: ecomType === opt.value ? "1px solid rgba(var(--et-accent-rgb),0.35)" : "1px solid transparent", borderRadius: 7, background: ecomType === opt.value ? "#1c1830" : "transparent", color: ecomType === opt.value ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.32)", fontSize: 12, fontWeight: ecomType === opt.value ? 600 : 400, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}
            >
              <span style={{ fontSize: opt.value === "domestic" ? 10 : 13 }}>{opt.icon}</span>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 电商平台 */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>电商平台</div>
        <div style={{ background: "var(--et-surface)", borderRadius: 10, border: "1px solid rgba(var(--et-ink-rgb),0.07)", padding: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
            {(ecomType === "international" ? INTL_PLATFORMS : DOMESTIC_PLATFORMS).map((p) => (
              <button
                key={p.name}
                onClick={() => selectPlatform(p.name)}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "8px 4px", background: selectedPlatform === p.name ? "rgba(var(--et-ink-rgb),0.1)" : "transparent", border: selectedPlatform === p.name ? "1px solid rgba(var(--et-ink-rgb),0.15)" : "1px solid transparent", borderRadius: 8, cursor: "pointer" }}
              >
                {p.iconSrc ? (
                  <img src={p.iconSrc} width={32} height={32} style={{ borderRadius: 8, display: "block", objectFit: "cover" }} alt={p.name} />
                ) : (
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: p.color === "#010101" ? "#111" : p.color + "22", border: `1px solid ${p.color}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: p.color }}>
                    {p.icon}
                  </div>
                )}
                <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.6)", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "center", lineHeight: 1.2, maxWidth: 44, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
  const [generationMethod, setGenerationMethod] = useState<"full" | "firstlast">("full");
  // Default video resolution → 480P (lowest) so the 分辨率 pill shows a selected
  // default unless the user changes it.
  const [resolution, setResolution] = useState("480P");
  const [ctaText, setCtaText] = useState("");
  const [detailSections, setDetailSections] = useState<Array<{ title: string; url: string }>>([]);
  const [detailProductName, setDetailProductName] = useState("");
  const [isDetailGenerating, setIsDetailGenerating] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState<"jpg" | "png" | "webp">("jpg");
  const [downloadQuality, setDownloadQuality] = useState(90);
  const [isHighDefinitionDownloading, setIsHighDefinitionDownloading] = useState(false);
  const [pendingDownload, setPendingDownload] = useState<"single" | "detail" | "canvas" | null>(null);
  // C7 — canvas export options (only used when pendingDownload === "canvas")
  const [exportScope, setExportScope] = useState<"all" | "selected">("all");
  const [exportMode, setExportMode] = useState<"flatten" | "zip">("flatten");
  const [exportBg, setExportBg] = useState<"white" | "transparent">("white");
  // C8 — layer panel visibility
  const [showLayerPanel, setShowLayerPanel] = useState(false);
  const [mobileModalImage, setMobileModalImage] = useState<string | null>(null);
  const [mobileModalVideo, setMobileModalVideo] = useState<string | null>(null);

  // ── Agent Mode (智能体模式) — additive layer over the manual flow ─────────────
  // A toggle in the prompt input swaps 生成 → 启动智能体; the loop runs server-side
  // (/api/agent/run, SSE) and drops finished assets onto the EXISTING canvas via
  // addImageToCanvas. See .team/contracts/agent-mode-build.md.
  const [agentMode, setAgentMode] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentStatus, setAgentStatus] = useState<UIRunStatus>("idle");
  const [agentGoal, setAgentGoal] = useState("");
  const [agentPlan, setAgentPlan] = useState<string[]>([]);
  const [agentSteps, setAgentSteps] = useState<UIStep[]>([]);
  const [agentSpent, setAgentSpent] = useState(0);
  const [agentMaxCredits, setAgentMaxCredits] = useState(0);
  const [agentEstimate, setAgentEstimate] = useState(0);
  const [agentBalance, setAgentBalance] = useState(0);
  const [agentNeedsConfirm, setAgentNeedsConfirm] = useState(false);
  const [agentError, setAgentError] = useState<string>("");
  const agentRunIdRef = useRef<string | null>(null);
  const agentStopRef = useRef(false); // client-side guard: halt the SSE read loop

  // Set when entering a project so any in-flight video poll reconnects to THIS
  // project; if the user navigates away again, the ref no longer matches and the
  // resumed poll stops touching the (now hidden) conversation.
  const resumeVideoJobsRef = useRef<((msgs: Message[]) => void) | null>(null);

  // Apply a project's stored snapshot into live state + the flat working-copy keys.
  const applyProjectData = useCallback((data: ProjectData) => {
    const msgs = (data.messages as Message[]) ?? [];
    setMessages(msgs);
    // Bug D: re-attach polls for any video still "loading" in this project.
    resumeVideoJobsRef.current?.(msgs);
    setSelectedImage(data.selectedImage ?? null);
    setSelectedVideo(data.selectedVideo ?? null);
    if (data.canvas) {
      setCanvasItems((data.canvas.items as CanvasItem[]) ?? []);
      setCanvasOffset(data.canvas.offset ?? { x: 0, y: 0 });
      setCanvasZoom(typeof data.canvas.zoom === "number" ? data.canvas.zoom : 0.55);
    } else {
      setCanvasItems([]);
    }
    setCanvasSelectedIds(new Set());
    setDetailSections([]);
    setExpandedPromptCards(new Set());
    // Reset the prompt-variant editors so the seed effect re-fills them from this
    // project's latest prompt-select message.
    setEditedStyle0(""); setEditedStyle1(""); setPromptDraft("");
    promptsSeeded.current = false;
    try {
      localStorage.setItem("szyqai_messages", JSON.stringify(msgs));
      if (data.selectedImage) localStorage.setItem("szyqai_selectedImage", data.selectedImage); else localStorage.removeItem("szyqai_selectedImage");
      if (data.selectedVideo) localStorage.setItem("szyqai_selectedVideo", data.selectedVideo); else localStorage.removeItem("szyqai_selectedVideo");
      localStorage.setItem("szyqai_canvas", JSON.stringify(data.canvas ?? { items: [], offset: { x: 0, y: 0 }, zoom: 0.55 }));
    } catch {}
  }, []);

  // Load a project into live state. Layered: apply the local cache instantly (if
  // present), then sync the authoritative server copy down and re-apply. The
  // re-apply is guarded to the still-active project so it can't clobber state if
  // the user navigated to another project while the fetch was in flight.
  // Cross-browser key case: when there's no local copy but the server has it
  // (a fresh browser/device/incognito), fetchProject pulls it down and applies it.
  const loadProjectIntoState = useCallback((id: string) => {
    // Set the ref synchronously so the async server re-apply below can reliably
    // tell whether THIS project is still the active one (setCurrentProjectId only
    // updates the ref on the next render, which may be after the fetch resolves).
    currentProjectIdRef.current = id;
    const local = getProjectLocal(id);
    if (local) applyProjectData(local); // instant paint from cache
    fetchProject(id).then((data) => {
      if (!data) return;
      if (currentProjectIdRef.current !== id) return; // user moved on — don't clobber
      applyProjectData(data); // server is source of truth → overwrite with synced copy
    }).catch(() => {});
  }, [applyProjectData]);

  // Resolve the active project on mount: ?project=<id> opens that conversation,
  // otherwise resume the last project (whose working copy is already loaded from
  // the flat keys by the useState initializers above).
  const projectResolved = useRef(false);
  useEffect(() => {
    if (projectResolved.current) return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("project");
    const fromCreate = params.get("from") === "create";
    if (requested && getProjectLocal(requested)) {
      // Existing project (local cache present) → resume it: paint cache instantly,
      // then sync the authoritative server copy down (loadProjectIntoState).
      setCurrentProjectId(requested);
      setLastProjectId(requested);
      loadProjectIntoState(requested);
    } else if (requested) {
      // A requested id with NO local copy is ambiguous: it's either a brand-new
      // project (新建项目 navigates here with a FRESH ?project=<newId>) OR an existing
      // project living on the server only — a fresh browser/device/incognito
      // (cross-browser sync). Resolve by clearing to BLANK first (preserves the
      // 新建项目 fix — never flash the previous project), honoring the requested id,
      // then fetch: if the server has it, loadProjectIntoState pulls it down and
      // applies it; if not, it stays a blank new project.
      setCurrentProjectId(requested);
      setLastProjectId(requested);
      setMessages([]); setSelectedImage(null); setSelectedVideo(null); setEditSourceUrl(null);
      setCanvasItems([]); setCanvasSelectedIds(new Set()); setDetailSections([]);
      try {
        localStorage.removeItem("szyqai_messages");
        localStorage.removeItem("szyqai_selectedImage");
        localStorage.removeItem("szyqai_selectedVideo");
        localStorage.removeItem("szyqai_canvas");
      } catch {}
      loadProjectIntoState(requested); // cross-browser: hydrate from server if it exists
    } else if (fromCreate) {
      // Fresh 创意 brief with no id → a BLANK new project (same 新建项目 fix).
      const id = newProjectId();
      setCurrentProjectId(id);
      setLastProjectId(id);
      setMessages([]); setSelectedImage(null); setSelectedVideo(null); setEditSourceUrl(null);
      setCanvasItems([]); setCanvasSelectedIds(new Set()); setDetailSections([]);
      try {
        localStorage.removeItem("szyqai_messages");
        localStorage.removeItem("szyqai_selectedImage");
        localStorage.removeItem("szyqai_selectedVideo");
        localStorage.removeItem("szyqai_canvas");
      } catch {}
    } else {
      const id = getLastProjectId() || newProjectId();
      setCurrentProjectId(id);
      setLastProjectId(id);
      // Working copy is already restored from the flat keys by the useState
      // initializers → reconnect any in-flight video poll in it (Bug D).
      resumeVideoJobsRef.current?.(messagesRef.current);
      // Cross-browser sync of the *last* project is intentionally NOT clobbered
      // here: the flat-key working copy is the live truth on this path and the
      // user may already be typing, so a server re-apply could drop in-flight
      // edits. Cross-browser hydration happens on the explicit open paths
      // (?project=, 历史 click, 我的资产) which flush-then-load. The save effect
      // still pushes this project up to the server.
    }
    projectResolved.current = true;
  }, [loadProjectIntoState]);

  // Consume the handoff from the 创意 landing (/agent/create): pre-fill the
  // composer with the carried prompt + engine so the brief continues seamlessly
  // (the landing's 生成 navigates here with ?from=create + a sessionStorage blob).
  const handoffConsumed = useRef(false);
  const handleGenerateRef = useRef<(direct?: boolean) => void>(() => {});
  useEffect(() => {
    if (handoffConsumed.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("from") !== "create") return;
    handoffConsumed.current = true;
    let prompt = params.get("prompt") || "";
    let m = params.get("mode") || "image";
    let payload: Record<string, unknown> = {};
    try {
      const raw = sessionStorage.getItem("szyqai_pending_generation");
      if (raw) payload = JSON.parse(raw) as Record<string, unknown>;
      sessionStorage.removeItem("szyqai_pending_generation");
    } catch {}
    if (typeof payload.prompt === "string" && payload.prompt) prompt = payload.prompt;
    if (typeof payload.mode === "string") m = payload.mode;
    // 首页跳转需要继承创意页的 AI 优化选择：
    // 默认保持开启，这样产品图会先走「扩写提示词 / 风格方案」；
    // 只有用户在创意页明确关闭时，工作台才走直接生成。
    const aiOpt = typeof payload.aiOptimize === "boolean" ? payload.aiOptimize : true;
    setUseAIOptimization(aiOpt);

    // 清空旧会话里的风格卡片 / 旧平台上下文，保证首页跳转永远是干净工作台。
    setMessages([]);
    setSelectedImage(null);
    setSelectedVideo(null);
    setEditSourceUrl(null);
    setDetailSections([]);
    setExpandedPromptCards(new Set());
    setEditedStyle0("");
    setEditedStyle1("");
    setPromptDraft("");
    promptsSeeded.current = false;

    // ── apply the carried 创意 parameters into the workspace ──────────────────
    // 智能体模式 handoff (?mode=agent, no prompt): open the agent layer instead of
    // selecting an image/video engine. No prompt → the auto-generate setTimeout
    // below is guarded off, so nothing fires automatically.
    if (m === "agent") {
      setAgentMode(true);
      setAgentOpen(true);
    } else {
      wf.setEngine(m === "video" ? "视频生成" : "图片生成");
    }
    if (typeof payload.deliverable === "string") wf.setDeliverable(payload.deliverable as Deliverable);
    // carry the 创意 composer's 图片质量 selection (low/medium/high) — an explicit
    // choice there, so reflect it as a SELECTED pill (like 平台 carried below).
    if (payload.imageQuality === "low" || payload.imageQuality === "medium" || payload.imageQuality === "high") {
      setImageQuality(payload.imageQuality);
      setQualityChosen(true);
    }
    const carriedPlatform =
      typeof payload.platform === "string" && ALL_PLATFORMS.includes(payload.platform as Platform)
        ? (payload.platform as Platform)
        : null;
    if (typeof payload.ecomType === "string") {
      const intl = payload.ecomType === "跨境设计" || payload.ecomType === "国际电商";
      setEcomType(intl ? "international" : "domestic");
      if (carriedPlatform) {
        const market = intl ? "international" : "domestic";
        lastPlatformRef.current[market] = carriedPlatform;
        selectPlatform(carriedPlatform);
      }
      // language: restore ONLY an explicit composer 语言 selection. There is no
      // market-derived fallback anymore — output language follows the user's INPUT
      // (Winston's decision), so a restore without an explicit choice leaves the
      // default (中文) / current value untouched rather than re-coupling to ecomType.
      if (typeof payload.language === "string" && payload.language) {
        setOutputLang(payload.language);
        setLangChosen(true);
      }
    } else if (carriedPlatform) {
      selectPlatform(carriedPlatform);
    }
    // carried reference material (uploaded product image(s) → image-to-image).
    // Seed the multi-modal tray (the new source of truth); the anchor effect
    // then mirrors the FIRST one onto uploadedImageUrl, while readyImages keeps
    // the full set for multi-image flows. The 创意 composer carries ALL uploads
    // via `uploadedImageUrls` (array); `uploadedImageUrl` is the legacy single
    // fallback. Seed every url so nothing is dropped on the way over (Bug 3).
    const carriedUrls: string[] = Array.isArray(payload.uploadedImageUrls)
      ? (payload.uploadedImageUrls as unknown[]).filter((u): u is string => typeof u === "string" && !!u)
      : typeof payload.uploadedImageUrl === "string" && payload.uploadedImageUrl
        ? [payload.uploadedImageUrl]
        : [];
    if (carriedUrls.length) {
      const stamp = Date.now();
      setUploadedFiles(carriedUrls.slice(0, UPLOAD_CAPS.image).map((url, i) => ({
        id: `up_handoff_${stamp}_${i}`,
        url,
        kind: "image" as const,
        mime: "image/jpeg",
        name: `reference-${i + 1}`,
        preview: url,
        uploading: false,
      })));
    }

    if (prompt && promptRef.current) {
      promptRef.current.textContent = prompt;
      lastUserTextRef.current = prompt;
      setHasInputText(true);
      promptRef.current.focus();
      showToast(
        t("首页内容已带入工作台，请先点击优化提示词", "Your homepage brief is ready here — optimize the prompt first."),
      );
    }
    try { window.history.replaceState({}, "", "/agent/inspiration"); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced write of the flat working-copy keys on every change.
  useEffect(() => {
    try { localStorage.setItem("szyqai_messages", JSON.stringify(messages)); } catch {}
    try { if (selectedImage) localStorage.setItem("szyqai_selectedImage", selectedImage); else localStorage.removeItem("szyqai_selectedImage"); } catch {}
    try { if (selectedVideo) localStorage.setItem("szyqai_selectedVideo", selectedVideo); else localStorage.removeItem("szyqai_selectedVideo"); } catch {}
  }, [messages, selectedImage, selectedVideo]);

  // Re-seed the prompt-variant editors from the latest prompt-select message after
  // a reload. editedStyle0/1 + promptDraft are ephemeral, but the message (with its
  // prompts) persists — without this the 风格 textareas come back empty.
  const promptsSeeded = useRef(false);
  useEffect(() => {
    if (promptsSeeded.current || !messages.length) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.type === "prompt-select") {
        if (!editedStyle0) setEditedStyle0(m.prompts[0]);
        if (!editedStyle1) setEditedStyle1(m.prompts[1]);
        if (!promptDraft) setPromptDraft(m.prompts[0]);
        promptsSeeded.current = true;
        break;
      }
    }
  }, [messages, editedStyle0, editedStyle1, promptDraft]);

  // ── C8: canvas persistence (localStorage only, desktop only) ──────────────────
  // The canvas isn't rendered on mobile, and the Supabase `conversations` table
  // has no canvas column — adding it to the upsert would error the whole save and
  // break message sync. So canvas state lives only in localStorage.
  const canvasHydrated = useRef(false);
  useEffect(() => {
    if (isMobile) { canvasHydrated.current = true; return; }
    try {
      const raw = localStorage.getItem("szyqai_canvas");
      if (raw) {
        const saved = JSON.parse(raw) as { items?: CanvasItem[]; offset?: { x: number; y: number }; zoom?: number };
        if (Array.isArray(saved.items)) setCanvasItems(saved.items);
        if (saved.offset && typeof saved.offset.x === "number") setCanvasOffset(saved.offset);
        if (typeof saved.zoom === "number") setCanvasZoom(saved.zoom);
      }
    } catch {}
    canvasHydrated.current = true;
  }, [isMobile]);

  const canvasSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (isMobile || !canvasHydrated.current) return; // don't clobber before hydration
    if (canvasSaveTimer.current) clearTimeout(canvasSaveTimer.current);
    canvasSaveTimer.current = setTimeout(() => {
      try { localStorage.setItem("szyqai_canvas", JSON.stringify({ items: stripPlaceholders(canvasItems), offset: canvasOffset, zoom: canvasZoom })); } catch {}
    }, 600);
  }, [canvasItems, canvasOffset, canvasZoom, isMobile]);

  // Snapshot the working copy into the active project (debounced). Empty projects
  // are skipped so a freshly-opened blank conversation never clutters 我的项目.
  const projectSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!currentProjectId || !projectResolved.current) return;
    if (messages.length === 0 && canvasItems.length === 0) return;
    if (projectSaveTimer.current) clearTimeout(projectSaveTimer.current);
    projectSaveTimer.current = setTimeout(() => {
      // pushProject = instant localStorage write + debounced best-effort server PUT
      // (the whole data blob is replaced each PUT, so debounce — don't PUT per keystroke).
      pushProject(currentProjectId, {
        messages, selectedImage, selectedVideo,
        canvas: { items: stripPlaceholders(canvasItems), offset: canvasOffset, zoom: canvasZoom },
      });
    }, 2000);
  }, [messages, selectedImage, selectedVideo, canvasItems, canvasOffset, canvasZoom, currentProjectId]);

  // Flush the active project a final time before unload / tab close.
  useEffect(() => {
    const flush = () => {
      const id = currentProjectIdRef.current;
      if (!id || (messagesRef.current.length === 0 && canvasItemsRef.current.length === 0)) return;
      // pushProject writes localStorage synchronously (guaranteed before unload),
      // then fires a best-effort server PUT (may not land on a hard close — re-pushes
      // next session). Never lose the local copy.
      pushProject(id, {
        messages: messagesRef.current,
        selectedImage: selectedImageRef.current,
        selectedVideo: selectedVideoRef.current,
        canvas: { items: stripPlaceholders(canvasItemsRef.current), offset: canvasOffsetRef.current, zoom: canvasZoomRef.current },
      });
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  // New conversation = new project: flush current, reset all state, fresh id.
  const handleNewProject = useCallback(() => {
    const id = currentProjectIdRef.current;
    if (id && (messagesRef.current.length || canvasItemsRef.current.length)) {
      pushProject(id, { // flush previous project: instant local + best-effort server sync
        messages: messagesRef.current, selectedImage: selectedImageRef.current, selectedVideo: selectedVideoRef.current,
        canvas: { items: stripPlaceholders(canvasItemsRef.current), offset: canvasOffsetRef.current, zoom: canvasZoomRef.current },
      });
    }
    const nid = newProjectId();
    setCurrentProjectId(nid);
    setLastProjectId(nid);
    setMessages([]); setSelectedImage(null); setSelectedVideo(null); setEditSourceUrl(null);
    setCanvasItems([]); setCanvasSelectedIds(new Set()); setCanvasOffset({ x: 0, y: 0 }); setCanvasZoom(0.55);
    setDetailSections([]); setExpandedPromptCards(new Set());
    setEditedStyle0(""); setEditedStyle1(""); setPromptDraft("");
    promptsSeeded.current = false;
    try {
      localStorage.removeItem("szyqai_messages");
      localStorage.removeItem("szyqai_selectedImage");
      localStorage.removeItem("szyqai_selectedVideo");
      localStorage.removeItem("szyqai_canvas");
    } catch {}
    setShowHistory(false);
    showToast(t("已新建对话", "New conversation started"));
  }, []);

  // Open an existing project: flush current, load target into state.
  const openProject = useCallback((id: string) => {
    if (id === currentProjectIdRef.current) { setShowHistory(false); return; }
    const cur = currentProjectIdRef.current;
    if (cur && (messagesRef.current.length || canvasItemsRef.current.length)) {
      pushProject(cur, { // flush previous project: instant local + best-effort server sync
        messages: messagesRef.current, selectedImage: selectedImageRef.current, selectedVideo: selectedVideoRef.current,
        canvas: { items: stripPlaceholders(canvasItemsRef.current), offset: canvasOffsetRef.current, zoom: canvasZoomRef.current },
      });
    }
    // Set current BEFORE loading so loadProjectIntoState's guarded server re-apply
    // matches this id (and cross-browser hydration lands in the right project).
    setCurrentProjectId(id);
    setLastProjectId(id);
    loadProjectIntoState(id);
    setShowHistory(false);
  }, [loadProjectIntoState]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLDivElement>(null);
  // Per-job elapsed timers, keyed by the loading message id. Lets multiple video
  // jobs (incl. resumed ones) each tick their own honest "已用时" independently.
  // Cleared on completion/failure and on unmount.
  const videoJobTimersRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  // Guard so we never start two polls for the same job (e.g. project re-loaded
  // twice, or a resume racing a live poll).
  const activeVideoJobsRef = useRef<Set<string>>(new Set());
  // Same dedup guard for resumed IMAGE jobs (Bug 4): keyed by the loading bubble id.
  const activeImageJobsRef = useRef<Set<string>>(new Set());
  const lastUserTextRef = useRef("");
  // The last REAL product the user worked on (e.g. 加拿大海参), so a follow-up ACTION
  // like "生成详情图" / "出主图" continues with that product instead of being taken
  // literally as the product (which made the detail page render crab, not sea cucumber).
  const lastProductRef = useRef("");
  // 记住并持久化当前产品(ref 在刷新后会清空,但消息会从 localStorage 恢复;再以消息兜底)。
  const setLastProduct = (p: string) => {
    const v = (p || "").trim();
    if (!v) return;
    lastProductRef.current = v;
    try { localStorage.setItem("szyqai_last_product", v); } catch { /* ignore */ }
  };
  // 从历史消息里找最近一次结果/详情气泡记录的产品名(刷新/切换项目后 messages 已恢复,故可找回)。
  const lastProductFromMessages = (): string => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const pn = (messages[i] as { productName?: string }).productName;
      if (typeof pn === "string" && pn.trim()) return pn.trim();
    }
    return "";
  };
  // Resolve the actual PRODUCT for a platform generation: strip action/deliverable
  // tokens; if a real product noun remains → that's the product (remember it); if the
  // input was a pure action (nothing left) → reuse the last product (ref → persisted →
  // message history). NEVER fall back to the raw action phrase ("生成详情图" is not a product).
  const resolveTaobaoProduct = (raw: string): string => {
    const ACTION_TOKENS = [
      "重新生成一张", "重新生成", "再生成一张", "再生成", "再来一张", "再来一组", "帮我生成", "帮我做", "给我生成",
      "产品详情图", "商品详情图", "产品主图", "商品主图", "详情页", "详情图", "主图", "套图", "海报", "长图", "图片",
      "生成", "制作", "做一张", "做一组", "做", "出一张", "出一组", "出", "搞", "整", "帮我", "给我", "来一张", "来一组",
      "这个", "那个", "当前", "该", "此", "产品", "商品",
    ];
    let s = (raw || "").trim();
    for (const tok of ACTION_TOKENS) s = s.split(tok).join("");
    s = s.replace(/[，,。.、!！?？\s]/g, "").replace(/^的+|的+$/g, "").trim();
    if (s.length >= 2) { setLastProduct(s); return s; }
    // 纯动作输入 → 复用上一个产品;绝不把动作词本身当产品(否则会生成"生成详情图"这种错误产品)。
    const reused = lastProductRef.current || lastProductFromMessages();
    if (reused) { setLastProduct(reused); return reused; }
    return ""; // 无产品可复用 → 返回空,由路由明确提示需要产品,而非生成错误产品
  };

  // 刷新后恢复上次产品(ref 不持久,localStorage 持久;配合从消息兜底,保证跨刷新/会话的产品连续性)。
  useEffect(() => {
    try { const p = localStorage.getItem("szyqai_last_product"); if (p) lastProductRef.current = p; } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Cleanup per-job video timers on unmount — prevents orphaned intervals
  useEffect(() => {
    const jobTimers = videoJobTimersRef.current;
    return () => {
      jobTimers.forEach((tmr) => clearInterval(tmr));
      jobTimers.clear();
    };
  }, []);

  // Keyboard: Delete removes selected, Ctrl+A selects all, Escape clears
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement !== document.body && document.activeElement?.tagName !== "DIV") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (canvasSelectedRef.current.size > 0) {
          const ids = canvasSelectedRef.current;
          commitHistory();
          setCanvasItems((prev) => prev.filter((img) => !ids.has(img.id)));
          setCanvasSelectedIds(new Set());
        }
      } else if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (e.key === "y" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        redo();
      } else if (e.key === "a" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setCanvasSelectedIds(new Set(canvasItems.map((img) => img.id)));
      } else if (e.key === "Escape") {
        setCanvasSelectedIds(new Set());
        setShowSceneInput(false);
        setShowRecolorInput(false);
        setShowTranslateInput(false);
        setShowOutpaintPanel(false);
        setCropTarget(null);
        setInpaintTarget(null);
        setContextMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canvasItems]);

  // Space-bar = transient hand/pan tool (held). Guarded so it never steals typing.
  useEffect(() => {
    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable || !!promptRef.current?.contains(el));
    };
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !isTyping()) { e.preventDefault(); setSpaceHeld(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceHeld(false); };
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  // Add an image to the infinite canvas, positioning it in the visible area
  // Canvas mouse/pan/zoom handlers — refs to avoid stale closures
  const canvasOffsetRef = useRef(canvasOffset);
  canvasOffsetRef.current = canvasOffset;
  const canvasZoomRef = useRef(canvasZoom);
  canvasZoomRef.current = canvasZoom;
  const canvasItemsRef = useRef(canvasItems);
  canvasItemsRef.current = canvasItems;
  // Sync refs for project flush (read latest in unload/new/open handlers).
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const selectedImageRef = useRef(selectedImage);
  selectedImageRef.current = selectedImage;
  const selectedVideoRef = useRef(selectedVideo);
  selectedVideoRef.current = selectedVideo;
  const canvasSelectedRef = useRef(canvasSelectedIds);
  canvasSelectedRef.current = canvasSelectedIds;

  // ── Canvas zoom (refs-only so the wheel listener never re-attaches) ──────────
  // Anchor screen-point = bbox centre of (1) the selection if any, else (2) ALL
  // visible items, so zoom always homes onto the pictures and they can never
  // drift off into empty space. Only an empty canvas falls back to cursor/centre.
  const getZoomAnchor = useCallback((fallbackX: number, fallbackY: number) => {
    const bboxCentre = (items: CanvasItem[]) => {
      if (items.length === 0) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const it of items) for (const p of itemCorners(it)) {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const z = canvasZoomRef.current, off = canvasOffsetRef.current;
      return { x: off.x + cx * z, y: off.y + cy * z };
    };
    const sel = canvasSelectedRef.current;
    const selected = sel.size > 0
      ? bboxCentre(canvasItemsRef.current.filter((ci) => sel.has(ci.id) && !ci.hidden))
      : null;
    if (selected) return selected;
    const allVisible = bboxCentre(canvasItemsRef.current.filter((ci) => !ci.hidden));
    if (allVisible) return allVisible;
    return { x: fallbackX, y: fallbackY };
  }, []);

  // Zoom to `nextZoomRaw` (clamped) keeping the anchor screen-point invariant.
  const zoomToPoint = useCallback((nextZoomRaw: number, anchorX: number, anchorY: number) => {
    const cur = canvasZoomRef.current;
    const newZoom = Math.min(4, Math.max(0.15, nextZoomRaw));
    if (newZoom === cur) return;
    const scale = newZoom / cur;
    const off = canvasOffsetRef.current;
    setCanvasZoom(newZoom);
    setCanvasOffset({ x: anchorX - (anchorX - off.x) * scale, y: anchorY - (anchorY - off.y) * scale });
  }, []);

  // +/− buttons: additive ±0.15 step, anchored to selection (or viewport centre).
  const zoomByButton = useCallback((dir: 1 | -1) => {
    const raw = Math.min(4, Math.max(0.15, canvasZoomRef.current + dir * 0.15));
    const next = Math.round(raw * 100) / 100;
    const rect = canvasRef.current?.getBoundingClientRect();
    const anchor = getZoomAnchor(rect ? rect.width / 2 : 0, rect ? rect.height / 2 : 0);
    zoomToPoint(next, anchor.x, anchor.y);
  }, [getZoomAnchor, zoomToPoint]);

  // Native, non-passive wheel listener — a React onWheel is registered passive,
  // so its preventDefault() is ignored and ctrl-wheel / trackpad-pinch zooms the
  // whole PAGE. Attaching here lets preventDefault() actually take effect.
  useEffect(() => {
    if (isMobile) return;
    const el = canvasRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault(); // also neutralises ctrl-wheel / pinch page-zoom
      const rect = el.getBoundingClientRect();
      // Trackpad pinch arrives as a ctrlKey wheel whose deltaY is the actual zoom
      // magnitude — use it proportionally (and clamp per-event) so a fast pinch
      // doesn't compound fixed 10% steps into a runaway jump. A real scroll wheel
      // keeps the steady 0.9/1.1 step.
      const factor = e.ctrlKey
        ? Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.01)
        : (e.deltaY > 0 ? 0.9 : 1.1);
      const anchor = getZoomAnchor(e.clientX - rect.left, e.clientY - rect.top);
      zoomToPoint(canvasZoomRef.current * factor, anchor.x, anchor.y);
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, [isMobile, getZoomAnchor, zoomToPoint]);

  // Bug 1 fix — the per-image tool panels (换背景/换色/图片翻译/智能延展) used to
  // leak across selections: opening 图片翻译 on image A and then clicking image B
  // kept the language picker showing (re-anchored to B). Reset every tool-panel
  // flag whenever the selected item *identity* changes (not on every Set
  // re-creation), so a fresh selection always starts with no panel open.
  const selectionKey = [...canvasSelectedIds].sort().join(",");
  useEffect(() => {
    setShowSceneInput(false);
    setShowRecolorInput(false);
    setShowTranslateInput(false);
    setShowOutpaintPanel(false);
  }, [selectionKey]);

  const canvasToolRef = useRef(canvasTool);
  canvasToolRef.current = canvasTool;
  const spaceHeldRef = useRef(spaceHeld);
  spaceHeldRef.current = spaceHeld;

  // ── C6 — undo/redo ───────────────────────────────────────────────────────
  // Snapshots of canvasItems, committed at operation START (so undo restores the
  // pre-op state). Gestures (move/resize/rotate) park a snapshot in a ref and
  // only push it on the first actual movement — a click without a drag costs
  // nothing. Viewport (offset/zoom) and selection are not part of history.
  const HISTORY_CAP = 50;
  const [past, setPast] = useState<CanvasItem[][]>([]);
  const [future, setFuture] = useState<CanvasItem[][]>([]);
  const pastRef = useRef(past);
  pastRef.current = past;
  const futureRef = useRef(future);
  futureRef.current = future;
  const gestureSnapRef = useRef<CanvasItem[] | null>(null);

  const commitHistory = useCallback(() => {
    setPast((p) => { const n = [...p, canvasItemsRef.current.map((it) => ({ ...it }))]; return n.length > HISTORY_CAP ? n.slice(-HISTORY_CAP) : n; });
    setFuture([]);
  }, []);
  const commitGestureIfPending = useCallback(() => {
    const snap = gestureSnapRef.current;
    if (!snap) return;
    gestureSnapRef.current = null;
    setPast((p) => { const n = [...p, snap]; return n.length > HISTORY_CAP ? n.slice(-HISTORY_CAP) : n; });
    setFuture([]);
  }, []);
  const undo = useCallback(() => {
    const prev = pastRef.current[pastRef.current.length - 1];
    if (!prev) return;
    gestureSnapRef.current = null;
    setFuture((f) => [canvasItemsRef.current.map((it) => ({ ...it })), ...f].slice(0, HISTORY_CAP));
    setPast((p) => p.slice(0, -1));
    setCanvasItems(prev);
    setCanvasSelectedIds(new Set());
    setEditingTextId(null);
  }, []);
  const redo = useCallback(() => {
    const next = futureRef.current[0];
    if (!next) return;
    gestureSnapRef.current = null;
    setPast((p) => { const n = [...p, canvasItemsRef.current.map((it) => ({ ...it }))]; return n.length > HISTORY_CAP ? n.slice(-HISTORY_CAP) : n; });
    setFuture((f) => f.slice(1));
    setCanvasItems(next);
    setCanvasSelectedIds(new Set());
    setEditingTextId(null);
  }, []);

  const addImageToCanvas = useCallback((url: string, sourcePrompt?: string, placement?: { x: number; y: number; width: number }) => {
    // Probe the image off-DOM to capture its real aspect ratio BEFORE pushing,
    // so the item has correct geometry on first paint (no onLoad re-render storm,
    // no rehydrate echo). Already-loaded thumbnails resolve from cache instantly.
    const place = (aspect: number, aspectLoaded: boolean) => {
      let x: number, y: number, width: number;
      if (placement) {
        // Explicit placement (e.g. an AI-tool result sized to match its source).
        ({ x, y, width } = placement);
      } else {
        const el = canvasRef.current;
        const items = canvasItemsRef.current;
        const jitter = (items.length % 5) * 40 + 20;
        if (el) {
          const rect = el.getBoundingClientRect();
          const off = canvasOffsetRef.current;
          const zoom = canvasZoomRef.current;
          const cx = (-off.x + rect.width / 2) / zoom;
          const cy = (-off.y + rect.height / 2) / zoom;
          x = cx - 150 + jitter;
          y = cy - 150 + jitter;
        } else {
          x = 20 + jitter;
          y = 20 + jitter;
        }
        width = 300;
      }
      commitHistory();
      setCanvasItems((prev) => [...prev, {
        kind: "image",
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url, x, y, width, rotation: 0, aspect, aspectLoaded, sourcePrompt,
      }]);
    };
    const probe = new Image();
    probe.onload = () => place(probe.naturalHeight / probe.naturalWidth || 0.75, true);
    probe.onerror = () => place(0.75, false);
    probe.src = url;
  }, []);

  // Drop `count` skeleton placeholders for a generation, in a centered row sized to
  // the chosen ratio, correlated to `loadingId`. Same viewport-center maths as
  // addImageToCanvas. NOT pushed to history (a skeleton must not appear on undo).
  const addPlaceholdersToCanvas = useCallback((loadingId: string, ratio: string, count: number, sourcePrompt?: string) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const off = canvasOffsetRef.current;
    const zoom = canvasZoomRef.current;
    const cx = (-off.x + rect.width / 2) / zoom;
    const cy = (-off.y + rect.height / 2) / zoom;
    const aspect = ratioToAspect(ratio);
    const n = Math.max(1, Math.min(count, 4));
    const width = 300, gap = 20;
    const totalW = n * width + (n - 1) * gap;
    const startX = cx - totalW / 2;
    const now = Date.now();
    const items: ImageItem[] = Array.from({ length: n }, (_, i) => ({
      kind: "image", id: `ph-${loadingId}-${i}`, url: "",
      x: startX + i * (width + gap), y: cy - (width * aspect) / 2,
      width, rotation: 0, aspect, aspectLoaded: true,
      placeholder: true, placeholderFor: loadingId, genStartedAt: now, sourcePrompt,
    }));
    setCanvasItems((prev) => [...prev, ...items]);
  }, []);

  // Swap this generation's placeholders for the finished images, in place (no jump,
  // no second tile). Probes each url's real aspect to snap geometry. Falls back to
  // addImageToCanvas when there are no placeholders (e.g. after a reload) or for
  // surplus urls; removes any leftover placeholders. Idempotent + out-of-order-safe
  // (each loadingId owns its own tiles; a consumed set has nothing left to swap).
  const fulfillPlaceholders = useCallback((loadingId: string, urls: string[], sourcePrompt?: string) => {
    const phs = canvasItemsRef.current
      .filter((it): it is ImageItem => it.kind === "image" && !!it.placeholder && it.placeholderFor === loadingId)
      .sort((a, b) => a.x - b.x);
    if (!phs.length) { urls.forEach((u) => addImageToCanvas(u, sourcePrompt)); return; }

    phs.forEach((ph, i) => {
      const url = urls[i];
      if (!url) return; // leftover placeholder — removed below
      const finalize = (aspect: number, aspectLoaded: boolean) => {
        setCanvasItems((prev) => prev.map((it) =>
          it.id === ph.id && it.kind === "image"
            ? { ...it, url, aspect, aspectLoaded, placeholder: false, placeholderFor: undefined, placeholderError: undefined, genStartedAt: undefined, sourcePrompt: sourcePrompt ?? it.sourcePrompt }
            : it));
      };
      const probe = new Image();
      probe.onload = () => finalize(probe.naturalHeight / probe.naturalWidth || ph.aspect || 0.75, true);
      probe.onerror = () => finalize(ph.aspect || 0.75, false);
      probe.src = url;
    });

    if (urls.length > phs.length) urls.slice(phs.length).forEach((u) => addImageToCanvas(u, sourcePrompt));
    if (phs.length > urls.length) {
      const extra = new Set(phs.slice(urls.length).map((p) => p.id));
      setCanvasItems((prev) => prev.filter((it) => !extra.has(it.id)));
    }
  }, [addImageToCanvas]);

  // Generation failed → mark this id's placeholders as failed (palette-correct),
  // then auto-clear after ~4s. Marking (not instant-removing) avoids a jarring pop.
  const failPlaceholders = useCallback((loadingId: string) => {
    setCanvasItems((prev) => prev.map((it) =>
      it.kind === "image" && it.placeholder && it.placeholderFor === loadingId
        ? { ...it, placeholderError: true } : it));
    setTimeout(() => {
      setCanvasItems((prev) => prev.filter((it) => !(it.kind === "image" && it.placeholder && it.placeholderFor === loadingId)));
    }, 4000);
  }, []);

  // Drop a generated video onto the canvas. Same placement maths as
  // addImageToCanvas; ratio defaults to 16/9 and is back-filled from the
  // <video> onLoadedMetadata once it knows its real videoWidth/videoHeight.
  // De-dupes on url so re-renders / re-saves don't stack the same clip.
  const addVideoToCanvas = useCallback((url: string, ratio?: number, poster?: string, placement?: { x: number; y: number; width: number }) => {
    if (!url) return;
    if (canvasItemsRef.current.some((it) => it.kind === "video" && it.url === url)) return;
    let x: number, y: number, width: number;
    if (placement) {
      ({ x, y, width } = placement);
    } else {
      const el = canvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const off = canvasOffsetRef.current;
      const zoom = canvasZoomRef.current;
      const items = canvasItemsRef.current;
      const cx = (-off.x + rect.width / 2) / zoom;
      const cy = (-off.y + rect.height / 2) / zoom;
      const jitter = (items.length % 5) * 40 + 20;
      x = cx - 150 + jitter;
      y = cy - 150 + jitter;
      width = 300;
    }
    commitHistory();
    setCanvasItems((prev) => [...prev, {
      kind: "video",
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url, x, y, width, rotation: 0, ratio: ratio || 16 / 9, poster,
    }]);
  }, []);

  // ── Reusable video poll (Bug C + Bug D) ──────────────────────────────────
  // Drives a SINGLE already-submitted video job to completion, targeting its
  // loading message by id. Used by every live generation path AND by project
  // re-load resume — so an in-flight render survives navigating away and back.
  //
  //  - Honest progress (Bug C): no fake %. We stamp the real poll status onto the
  //    loading message (videoStatus) and run a per-job 已用时 timer; the renderer
  //    turns that into 提交中 → 渲染中 → 即将完成 + an indeterminate bar.
  //  - Resume (Bug D): the loading message persists requestId/model/provider/
  //    assetId, so on COMPLETED we markGenerationComplete + drop the clip even if
  //    the original promise is long gone. On FAILED / repeated 404 we replace the
  //    loading message with a "couldn't recover, please retry" notice instead of
  //    freezing forever.
  //
  // `applyOverlay` is true for the live path (it owns the CTA + subtitle bake);
  // on resume we skip the overlay step (server sweeper persists the raw clip; the
  // user can re-add captions) and just surface whatever the job produced.
  type PollVideoJobOpts = {
    loadingId: string;
    requestId: string;
    model: string;
    provider?: string;
    assetId?: string;
    context: string;
    applyOverlay: boolean;
    overlay?: { ctaText: string; model: string; duration: number; outputLang: string };
    startElapsed?: number;
    // For routes with no server-persisted pending row (multimodal /api/generate-video):
    // a client-side save fallback invoked with the final url on COMPLETED.
    saveFallback?: (url: string) => void;
  };
  const pollVideoJobRef = useRef<((opts: PollVideoJobOpts) => Promise<void>) | null>(null);

  const pollVideoJob = useCallback(async (opts: PollVideoJobOpts): Promise<void> => {
    const { loadingId, requestId, model, provider, assetId, context, applyOverlay, overlay } = opts;
    // Dedup: never run two polls for the same loading message at once.
    if (activeVideoJobsRef.current.has(loadingId)) return;
    activeVideoJobsRef.current.add(loadingId);

    // Patch helper — only ever touches THE loading message with this id.
    const patchLoading = (patch: Partial<Extract<Message, { type: "loading" }>>) =>
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? { ...m, ...patch } : m)));
    const replaceLoading = (replacement: Message) =>
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? replacement : m)));

    // Per-job honest 已用时 timer (Bug C). Starts from startElapsed so a resumed
    // job keeps counting from where it left off rather than resetting to 0.
    let elapsed = opts.startElapsed ?? 0;
    const existing = videoJobTimersRef.current.get(loadingId);
    if (existing) clearInterval(existing);
    const timer = setInterval(() => {
      elapsed++;
      if (elapsed > 1200) return; // hard safety cap (video can legitimately take minutes)
      patchLoading({ elapsed });
    }, 1000);
    videoJobTimersRef.current.set(loadingId, timer);

    const stopTimer = () => {
      const tmr = videoJobTimersRef.current.get(loadingId);
      if (tmr) clearInterval(tmr);
      videoJobTimersRef.current.delete(loadingId);
    };

    const providerParam = provider ? `&provider=${encodeURIComponent(provider)}` : "";
    const MAX_POLLS = 240;          // ~20 min at 5s — video renders can be slow
    const POLL_INTERVAL = 5000;
    const FETCH_TIMEOUT = 15000;
    const MAX_CONSECUTIVE_FAILS = 6; // ~30s of solid 404/network before giving up to resume

    try {
      let videoUrl: string | null = null;
      let consecutiveFails = 0;
      for (let i = 0; i < MAX_POLLS; i++) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL));
        const ac = new AbortController();
        const timeoutId = setTimeout(() => ac.abort(), FETCH_TIMEOUT);
        try {
          const statusRes = await fetch(
            `/api/video-status?requestId=${encodeURIComponent(requestId)}&model=${encodeURIComponent(model)}${providerParam}`,
            { signal: ac.signal }
          );
          clearTimeout(timeoutId);

          if (!statusRes.ok) {
            // Non-OK (404 job-unknown, or 5xx). A few in a row are transient; a
            // solid run of them means the job is gone (resume case where the
            // backend can no longer resolve this requestId) → give up honestly
            // rather than spin for the full timeout or freeze forever.
            consecutiveFails++;
            patchLoading({ videoStatus: "IN_PROGRESS" });
            if (consecutiveFails >= MAX_CONSECUTIVE_FAILS) {
              throw new Error("__UNRECOVERABLE__");
            }
            continue;
          }
          consecutiveFails = 0;

          const statusData = await statusRes.json();
          // Bug C: stamp the real status so the UI shows an honest phase.
          if (typeof statusData.status === "string") patchLoading({ videoStatus: statusData.status });

          if (statusData.status === "COMPLETED") {
            if (statusData.videoUrl) { videoUrl = statusData.videoUrl; break; }
            throw new Error(statusData.error || "Video completed but no URL returned");
          }
          if (statusData.status === "FAILED") {
            throw new Error(statusData.error || "Video generation failed");
          }
          // IN_QUEUE / IN_PROGRESS / etc. → keep polling.
        } catch (pollErr) {
          clearTimeout(timeoutId);
          if (pollErr instanceof Error && pollErr.name === "AbortError") { consecutiveFails++; continue; }
          throw pollErr;
        }
      }

      if (!videoUrl) throw new Error("Video generation timed out");

      stopTimer();

      // Overlay (live path only). Indeterminate "overlay" phase during the bake.
      let finalVideoUrl = videoUrl;
      if (applyOverlay && overlay && (overlay.model === "veo3" || overlay.model === "seeddance")) {
        patchLoading({ phase: "overlay" });
        try {
          const overlayRes = await fetch("/api/add-overlay", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoUrl, ctaText: overlay.ctaText.trim(), duration: overlay.duration, outputLang: overlay.outputLang, skipSubtitles: false }),
          });
          const overlayData = await overlayRes.json();
          if (overlayData.videoUrl) finalVideoUrl = overlayData.videoUrl;
        } catch (overlayErr) { console.error("[overlay error]", overlayErr); }
      }

      replaceLoading({ type: "video", videoUrl: finalVideoUrl, context });
      setSelectedVideo(finalVideoUrl); setSelectedImage(null);
      addVideoToCanvas(finalVideoUrl);
      // Server-persisted route (assetId present) → markDone the existing row.
      // Multimodal /api/generate-video (no assetId) → client save fallback.
      if (assetId) markGenerationComplete(assetId, finalVideoUrl).catch(() => {});
      else if (opts.saveFallback) opts.saveFallback(finalVideoUrl);
    } catch (err) {
      stopTimer();
      const unrecoverable = err instanceof Error && err.message === "__UNRECOVERABLE__";
      replaceLoading({
        type: "error",
        text: unrecoverable
          ? t("该视频未能恢复,请重试", "This video couldn't be recovered — please try again")
          : String(err),
      });
    } finally {
      activeVideoJobsRef.current.delete(loadingId);
    }
  }, [t, addVideoToCanvas]);
  pollVideoJobRef.current = pollVideoJob;

  // ── Resume an in-flight IMAGE job by polling its persisted row (Bug 4) ────
  // The image path is synchronous + persisted server-side: /api/generate-stream
  // charges, createPending, runs fal, then markDone BEFORE the SSE result. So a
  // job left mid-flight still completes + persists on the (long-lived ECS) server
  // — nothing was cancelled or refunded. This poll reads /api/generate-status:
  //   done    → swap the loading bubble for the finished image (surface in chat)
  //   failed  → the server already refunded → show an error bubble
  //   pending → keep polling (the server fal call is still running)
  // Bounded; if it's still pending after the cap, leave an honest "still in the
  // background, see 我的资产" note rather than spinning forever. Deduped by id.
  const pollImageJobRef = useRef<((m: Extract<Message, { type: "loading" }>) => Promise<void>) | null>(null);
  const pollImageJob = useCallback(async (loading: Extract<Message, { type: "loading" }>): Promise<void> => {
    const loadingId = loading.id;
    const assetId = loading.imageAssetId;
    if (!loadingId || !assetId) return;
    if (activeImageJobsRef.current.has(loadingId)) return;
    activeImageJobsRef.current.add(loadingId);

    const context = loading.imageContext ?? "图片生成";
    const prompt = loading.imagePrompt;

    const replaceLoading = (replacement: Message) =>
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? replacement : m)));

    // Honest 已用时 timer, continuing from the persisted elapsed (don't reset to 0).
    let elapsed = typeof loading.elapsed === "number" ? loading.elapsed : 0;
    const timer = setInterval(() => {
      elapsed++;
      if (elapsed > 600) return;
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? { ...m, elapsed } : m)));
    }, 1000);

    const MAX_POLLS = 90;            // ~7.5 min at 5s — generous for a slow render
    const POLL_INTERVAL = 5000;
    const FETCH_TIMEOUT = 15000;
    const MAX_CONSECUTIVE_FAILS = 6; // ~30s of solid network errors before giving up

    try {
      let urls: string[] | null = null;
      let consecutiveFails = 0;
      for (let i = 0; i < MAX_POLLS; i++) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL));
        const ac = new AbortController();
        const timeoutId = setTimeout(() => ac.abort(), FETCH_TIMEOUT);
        try {
          const res = await fetch(`/api/generate-status?assetId=${encodeURIComponent(assetId)}`, { signal: ac.signal });
          clearTimeout(timeoutId);
          if (!res.ok) {
            consecutiveFails++;
            if (consecutiveFails >= MAX_CONSECUTIVE_FAILS) throw new Error("__UNRECOVERABLE__");
            continue;
          }
          consecutiveFails = 0;
          const data = await res.json();
          if (data.status === "done" && Array.isArray(data.urls) && data.urls.length) {
            urls = (data.urls as unknown[]).filter((u): u is string => typeof u === "string" && !!u);
            break;
          }
          if (data.status === "failed") throw new Error(data.error || "Image generation failed");
          // pending → keep polling.
        } catch (pollErr) {
          clearTimeout(timeoutId);
          if (pollErr instanceof Error && pollErr.name === "AbortError") { consecutiveFails++; continue; }
          throw pollErr;
        }
      }

      clearInterval(timer);

      if (urls && urls.length) {
        setMessages((prev) => prev.filter((m) => m.type !== "loading"));
        setSelectedImage(urls[0]); setSelectedVideo(null);
        // Adopt any skeleton placeholders dropped at request time (resumable path);
        // falls back to a fresh drop if they're gone (e.g. after a full reload).
        fulfillPlaceholders(loadingId, urls, prompt);
      } else {
        // Still pending after the cap → honest note (the server may still finish it;
        // it'll land in 我的资产). Never claim it was cancelled/refunded.
        replaceLoading({
          type: "assistant",
          text: t("上次的图片仍在后台生成，完成后可在「我的资产」查看。", "Your image is still generating in the background — find it in 我的资产 when it's done."),
        });
      }
    } catch (err) {
      clearInterval(timer);
      const unrecoverable = err instanceof Error && err.message === "__UNRECOVERABLE__";
      // Unrecoverable = still backgrounded (keep skeleton); a real failure clears it.
      if (!unrecoverable) failPlaceholders(loadingId);
      replaceLoading(
        unrecoverable
          ? { type: "assistant", text: t("上次的图片仍在后台生成，完成后可在「我的资产」查看。", "Your image is still generating in the background — find it in 我的资产 when it's done.") }
          : { type: "error", text: String(err) }
      );
    } finally {
      activeImageJobsRef.current.delete(loadingId);
    }
  }, [t, addImageToCanvas, fulfillPlaceholders, failPlaceholders]);
  pollImageJobRef.current = pollImageJob;

  // ── Resume in-flight video jobs on project (re)load (Bug D) ──────────────
  // Scans the freshly-loaded messages for video "loading" bubbles that carry a
  // requestId (i.e. a job was submitted but the original poll died when the user
  // navigated away) and reconnects each one. Idempotent — pollVideoJob dedups by
  // loadingId, so calling this twice (mount + explicit open) is safe.
  const resumeVideoJobs = useCallback((msgs: Message[]) => {
    // 1) Re-poll VIDEO jobs that carry a handle (Bug D resume). Iterate the passed
    //    msgs (reliable) — never read a value assigned inside a setState updater.
    const resumableIds = new Set<string>();
    for (const m of msgs) {
      if (m.type !== "loading" || !m.isVideo || !m.requestId || !m.id) continue;
      // Already being polled (e.g. the live submit is still running) → skip.
      if (activeVideoJobsRef.current.has(m.id)) continue;
      resumableIds.add(m.id);
      // Continue counting elapsed from the persisted value so 已用时 doesn't reset.
      pollVideoJobRef.current?.({
        loadingId: m.id,
        requestId: m.requestId,
        model: m.videoModel ?? "",
        provider: m.videoProvider,
        assetId: m.assetId,
        context: m.videoContext ?? "视频",
        applyOverlay: false, // resume surfaces the raw clip rather than re-baking captions
        startElapsed: typeof m.elapsed === "number" ? m.elapsed : 0,
      });
    }
    // 1b) Re-poll IMAGE jobs that carry a persisted-row handle (Bug 4 resume). The
    //     image already completed (or is still completing) + persisted server-side,
    //     so polling /api/generate-status surfaces the finished image rather than
    //     refunding. Deduped by id (pollImageJob guards re-entry).
    for (const m of msgs) {
      if (m.type !== "loading" || m.isVideo || !m.imageAssetId || !m.id) continue;
      if (activeImageJobsRef.current.has(m.id)) continue;
      resumableIds.add(m.id);
      pollImageJobRef.current?.(m);
    }
    // 2) Any OTHER stale loading bubble can't be resumed (#3): a video left during
    //    「提交中」 before its requestId returned, or an image whose pending-row id never
    //    reached the client (DB down at submit). Replace it with an honest note rather
    //    than freezing forever — BOTH images and videos are captured server-side to
    //    我的资产 once submitted, so neither was cancelled/refunded. Runs on project load.
    setMessages((prev) =>
      prev.map((m) => {
        if (m.type !== "loading") return m;
        if (m.id && (resumableIds.has(m.id) || activeVideoJobsRef.current.has(m.id) || activeImageJobsRef.current.has(m.id))) return m;
        return {
          type: "assistant" as const,
          text: m.isVideo
            ? "上次的视频仍在后台生成，完成后可在「我的资产」查看。"
            : "上次的图片仍在后台生成，完成后可在「我的资产」查看。",
        };
      }),
    );
  }, []);
  resumeVideoJobsRef.current = resumeVideoJobs;

  // ── Shared catch for the VIDEO submit/poll paths (Bug D, mirrors the image
  //    fix in handleGenerateWithPrompt). Same principle as images: once a video
  //    job has a requestId, it lives server-side — fal keeps rendering and the
  //    backend captures the clip to 我的资产 regardless of this client's poll
  //    dying (refresh, soft-nav, SSE hiccup). So a catch firing AFTER submit must
  //    NEVER turn a requestId-carrying bubble into a premature "生成失败" (which
  //    destroyed the resumable bubble and falsely implied 算力 was refunded).
  //    Instead, leave the loading bubble so resumeVideoJobs reconnects it on
  //    reload — or, if we're still mounted (non-AbortError), re-attach pollVideoJob
  //    right now via the persisted resume fields (applyOverlay:false, exactly as
  //    resumeVideoJobs does — surface the raw clip rather than re-baking captions).
  //    Only a bubble that never got a requestId (genuine early submit failure) is
  //    a real client-side error worth surfacing. Each video path calls this from
  //    its catch with the same loadingId it created.
  const handleVideoSubmitError = useCallback((loadingId: string, err: unknown) => {
    const aborted = err instanceof Error && err.name === "AbortError";
    const resumable = messagesRef.current.find(
      (m): m is Extract<Message, { type: "loading" }> =>
        m.type === "loading" && m.id === loadingId && !!m.requestId,
    );
    if (resumable) {
      if (!aborted) {
        pollVideoJobRef.current?.({
          loadingId,
          requestId: resumable.requestId!,
          model: resumable.videoModel ?? "",
          provider: resumable.videoProvider,
          assetId: resumable.assetId,
          context: resumable.videoContext ?? "视频",
          applyOverlay: false,
          startElapsed: typeof resumable.elapsed === "number" ? resumable.elapsed : 0,
        });
      }
      return;
    }
    setMessages((prev) => prev.map((m) =>
      m.type === "loading" && m.id === loadingId ? { type: "error" as const, text: String(err) } : m));
  }, []);

  // AI tool: call endpoint, add result to canvas next to the original
  // Add-image (bottom toolbar): upload to fal, then drop on the canvas.
  // Separate from uploadFile (which sets the composer reference image).
  const addImageToCanvasFromFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) { showToast(t("请上传图片文件", "Please upload an image file")); return; }
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.url) addImageToCanvas(data.url);
      else showToast(t("上传失败", "Upload failed"));
    } catch { showToast(t("上传失败", "Upload failed")); }
  }, [addImageToCanvas, t]);

  // C3 — transform handles. One callback drives all 8 resize handles + rotation.
  // Resize: un-rotate the anchor→mouse vector into the item's local frame, derive
  // the new width (images are aspect-locked, so every handle is a uniform scale),
  // keep the OPPOSITE corner/edge-midpoint fixed in world space. Rotation: angle
  // delta about the box center; Shift snaps to 15°. Window-level listeners so the
  // gesture survives leaving the canvas; one state write per move (item is memoized).
  const onTransformHandleDown = useCallback((e: React.MouseEvent, id: string, handle: string) => {
    const it = canvasItemsRef.current.find((i) => i.id === id);
    if (!it) return;
    if (it.kind === "text" && (handle === "n" || handle === "s")) return; // text height flows from content
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = canvasZoomRef.current;
    const off = canvasOffsetRef.current;
    const toCanvas = (cx: number, cy: number) => ({ x: (cx - rect.left - off.x) / zoom, y: (cy - rect.top - off.y) / zoom });
    const startFontSize = it.kind === "text" ? it.fontSize : 0;
    const aspect = it.kind === "image" ? (it.aspect || 0.75) : itemHeight(it) / it.width;
    const startW = it.width, startH = startW * aspect;
    gestureSnapRef.current = canvasItemsRef.current.map((s) => ({ ...s }));
    const c0 = { x: it.x + startW / 2, y: it.y + startH / 2 };
    const rot = it.rotation || 0;
    const rad = (rot * Math.PI) / 180;
    const m0 = toCanvas(e.clientX, e.clientY);

    if (handle === "rotate") {
      const a0 = Math.atan2(m0.y - c0.y, m0.x - c0.x);
      const onMove = (ev: MouseEvent) => {
        commitGestureIfPending();
        const m = toCanvas(ev.clientX, ev.clientY);
        let deg = rot + ((Math.atan2(m.y - c0.y, m.x - c0.x) - a0) * 180) / Math.PI;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = ((deg % 360) + 360) % 360;
        setCanvasItems((prev) => prev.map((ci) => (ci.id === id ? { ...ci, rotation: deg } : ci)));
      };
      const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
      return;
    }

    const H: Record<string, [number, number]> = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
    const [hx, hy] = H[handle] ?? [1, 1];
    const ax = 1 - hx, ay = 1 - hy; // anchor = opposite point (local fractions)
    const sxDir = hx === 0.5 ? 0 : hx > ax ? 1 : -1;
    const syDir = hy === 0.5 ? 0 : hy > ay ? 1 : -1;
    const isCorner = sxDir !== 0 && syDir !== 0;
    // anchor in world space (rotate local anchor about the start center)
    const laX = it.x + ax * startW, laY = it.y + ay * startH;
    const sinR = Math.sin(rad), cosR = Math.cos(rad);
    const anchor = { x: c0.x + (laX - c0.x) * cosR - (laY - c0.y) * sinR, y: c0.y + (laX - c0.x) * sinR + (laY - c0.y) * cosR };

    const onMove = (ev: MouseEvent) => {
      commitGestureIfPending();
      const m = toCanvas(ev.clientX, ev.clientY);
      // anchor→mouse, un-rotated into the local frame
      const wx = m.x - anchor.x, wy = m.y - anchor.y;
      const vx = wx * cosR + wy * sinR;   // rotate by -rot
      const vy = -wx * sinR + wy * cosR;
      // Corner = uniform scale (aspect locked). Edge = stretch/squash that axis
      // only (updates the item's display aspect); Shift on an edge keeps aspect.
      let newW: number;
      let newAspect = aspect;
      if (isCorner) {
        newW = Math.max(40, startW * Math.max(Math.abs(vx) / startW, Math.abs(vy) / startH));
      } else if (sxDir !== 0) {
        newW = Math.max(40, Math.abs(vx));
        if (!ev.shiftKey) newAspect = startH / newW;          // height stays → squash/stretch X
      } else {
        const desiredH = Math.max(40, Math.abs(vy));
        if (ev.shiftKey) {
          newW = Math.max(40, desiredH / aspect);
        } else {
          newW = startW;                                      // width stays → squash/stretch Y
          newAspect = desiredH / startW;
        }
      }
      let newH = newW * newAspect;

      // ── smart alignment while resizing: snap the moving edge/corner to other
      //    items' edges/centres + show guide lines (axis-aligned items only) ──
      if (rot === 0) {
        const TH = 6 / zoom;
        const others = canvasItemsRef.current.filter((o) => o.id !== id && !o.hidden);
        const vLines: number[] = [], hLines: number[] = [];
        for (const o of others) {
          const cs = itemCorners(o);
          const xs = cs.map((p) => p.x), ys = cs.map((p) => p.y);
          const oL = Math.min(...xs), oR = Math.max(...xs), oT = Math.min(...ys), oB = Math.max(...ys);
          vLines.push(oL, (oL + oR) / 2, oR);
          hLines.push(oT, (oT + oB) / 2, oB);
        }
        let guideV: number | null = null, guideH: number | null = null;
        if (isCorner) {
          const ex = anchor.x + sxDir * newW, ey = anchor.y + syDir * newH;
          let bx = TH, lnx: number | null = null; for (const ln of vLines) { const d = Math.abs(ex - ln); if (d < bx) { bx = d; lnx = ln; } }
          let by = TH, lny: number | null = null; for (const ln of hLines) { const d = Math.abs(ey - ln); if (d < by) { by = d; lny = ln; } }
          if (lnx !== null && (lny === null || bx <= by)) { newW = Math.max(40, sxDir * (lnx - anchor.x)); guideV = lnx; }
          else if (lny !== null) { newW = Math.max(40, (syDir * (lny - anchor.y)) / aspect); guideH = lny; }
          newH = newW * newAspect;
        } else if (sxDir !== 0) {
          const ex = anchor.x + sxDir * newW;
          let b = TH, ln: number | null = null; for (const l of vLines) { const d = Math.abs(ex - l); if (d < b) { b = d; ln = l; } }
          if (ln !== null) { newW = Math.max(40, sxDir * (ln - anchor.x)); if (!ev.shiftKey) newAspect = startH / newW; newH = newW * newAspect; guideV = ln; }
        } else if (syDir !== 0) {
          const ey = anchor.y + syDir * newH;
          let b = TH, ln: number | null = null; for (const l of hLines) { const d = Math.abs(ey - l); if (d < b) { b = d; ln = l; } }
          if (ln !== null) { const nh = Math.max(40, syDir * (ln - anchor.y)); if (ev.shiftKey) { newW = Math.max(40, nh / aspect); } else { newAspect = nh / newW; } newH = newW * newAspect; guideH = ln; }
        }
        setAlignGuides({ v: guideV !== null ? [guideV] : [], h: guideH !== null ? [guideH] : [] });
      }

      // new center = anchor + rotate(local center offset)
      const lx = sxDir === 0 ? 0 : (sxDir * newW) / 2;
      const ly = syDir === 0 ? 0 : (syDir * newH) / 2;
      const ncx = anchor.x + lx * cosR - ly * sinR;
      const ncy = anchor.y + lx * sinR + ly * cosR;
      setCanvasItems((prev) => prev.map((ci) => {
        if (ci.id !== id) return ci;
        const base = { ...ci, x: ncx - newW / 2, y: ncy - newH / 2, width: newW };
        if (ci.kind === "image") return { ...base, aspect: newAspect };
        // video: keep ratio (=width/height) in sync so itemHeight matches the
        // dragged box after release — same role aspect plays for an image.
        if (ci.kind === "video") return { ...base, ratio: newH > 0 ? newW / newH : ci.ratio };
        // text: corners scale the font with the box; e/w just re-wraps at the new width
        return isCorner ? { ...base, fontSize: Math.max(6, startFontSize * (newW / startW)) } : base;
      }));
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); setAlignGuides({ v: [], h: [] }); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, []);

  // C5 — text edit session (double-click → textarea; blur/Esc ends).
  // One history snapshot per edit session, taken at session start.
  const onStartTextEdit = useCallback((id: string) => { commitHistory(); setEditingTextId(id); }, [commitHistory]);
  const onEndTextEdit = useCallback(() => setEditingTextId(null), []);

  // C4 — group transform: corner = uniform scale about the OPPOSITE group corner
  // (members' positions/sizes scale linearly; text scales fontSize); rotate =
  // each member's center orbits the group center, member rotation += Δ.
  const onGroupHandleDown = useCallback((e: React.MouseEvent, handle: string) => {
    e.stopPropagation(); e.preventDefault();
    const selIds = canvasSelectedRef.current;
    const members = canvasItemsRef.current.filter((ci) => selIds.has(ci.id) && !ci.hidden);
    if (members.length < 2) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = canvasZoomRef.current, off = canvasOffsetRef.current;
    const toCanvas = (cx: number, cy: number) => ({ x: (cx - rect.left - off.x) / zoom, y: (cy - rect.top - off.y) / zoom });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of members) for (const p of itemCorners(it)) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const W0 = maxX - minX, H0 = maxY - minY;
    if (W0 <= 0 || H0 <= 0) return;
    const starts = members.map((m) => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, width: m.width, rotation: m.rotation || 0, fontSize: m.kind === "text" ? m.fontSize : 0, cx: m.x + m.width / 2, cy: m.y + itemHeight(m) / 2 }));
    const m0 = toCanvas(e.clientX, e.clientY);
    gestureSnapRef.current = canvasItemsRef.current.map((s) => ({ ...s }));

    if (handle === "rotate") {
      const C = { x: minX + W0 / 2, y: minY + H0 / 2 };
      const a0 = Math.atan2(m0.y - C.y, m0.x - C.x);
      const onMove = (ev: MouseEvent) => {
        commitGestureIfPending();
        const m = toCanvas(ev.clientX, ev.clientY);
        let deg = ((Math.atan2(m.y - C.y, m.x - C.x) - a0) * 180) / Math.PI;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        const r = (deg * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r);
        setCanvasItems((prev) => prev.map((ci) => {
          const st = starts.find((ss) => ss.id === ci.id);
          if (!st) return ci;
          const ncx = C.x + (st.cx - C.x) * c - (st.cy - C.y) * s;
          const ncy = C.y + (st.cx - C.x) * s + (st.cy - C.y) * c;
          const h = itemHeight(ci);
          return { ...ci, x: ncx - ci.width / 2, y: ncy - h / 2, rotation: (((st.rotation + deg) % 360) + 360) % 360 };
        }));
      };
      const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
      window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
      return;
    }

    // corner scale: anchor = opposite AABB corner
    const A = { nw: { x: maxX, y: maxY }, ne: { x: minX, y: maxY }, se: { x: minX, y: minY }, sw: { x: maxX, y: minY } }[handle];
    if (!A) return;
    const onMove = (ev: MouseEvent) => {
      commitGestureIfPending();
      const m = toCanvas(ev.clientX, ev.clientY);
      const s = Math.max(0.05, Math.max(Math.abs(m.x - A.x) / W0, Math.abs(m.y - A.y) / H0));
      setCanvasItems((prev) => prev.map((ci) => {
        const st = starts.find((ss) => ss.id === ci.id);
        if (!st) return ci;
        const base = { ...ci, x: A.x + (st.x - A.x) * s, y: A.y + (st.y - A.y) * s, width: Math.max(8, st.width * s) };
        return ci.kind === "text" ? { ...base, fontSize: Math.max(6, st.fontSize * s) } : base;
      }));
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
  }, []);

  // C4 — alignment over the selection's world AABBs (translation only).
  const alignSelection = useCallback((mode: "left" | "right" | "hcenter" | "top" | "bottom" | "vcenter") => {
    const selIds = canvasSelectedRef.current;
    const sel = canvasItemsRef.current.filter((ci) => selIds.has(ci.id) && !ci.hidden);
    if (sel.length < 2) return;
    const boxes = sel.map((it) => {
      const cs = itemCorners(it);
      const xs = cs.map((p) => p.x), ys = cs.map((p) => p.y);
      return { id: it.id, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    });
    const gMinX = Math.min(...boxes.map((b) => b.minX)), gMaxX = Math.max(...boxes.map((b) => b.maxX));
    const gMinY = Math.min(...boxes.map((b) => b.minY)), gMaxY = Math.max(...boxes.map((b) => b.maxY));
    commitHistory();
    setCanvasItems((prev) => prev.map((ci) => {
      const b = boxes.find((bb) => bb.id === ci.id);
      if (!b) return ci;
      let dx = 0, dy = 0;
      if (mode === "left") dx = gMinX - b.minX;
      else if (mode === "right") dx = gMaxX - b.maxX;
      else if (mode === "hcenter") dx = (gMinX + gMaxX) / 2 - (b.minX + b.maxX) / 2;
      else if (mode === "top") dy = gMinY - b.minY;
      else if (mode === "bottom") dy = gMaxY - b.maxY;
      else dy = (gMinY + gMaxY) / 2 - (b.minY + b.maxY) / 2;
      return dx || dy ? { ...ci, x: ci.x + dx, y: ci.y + dy } : ci;
    }));
  }, []);

  // C4 — 合并图层: server-side sharp composite of the selected images at their
  // relative geometry; replaces the members with one image item in place.
  const mergeSelected = useCallback(async () => {
    const sel = canvasItemsRef.current.filter((ci): ci is ImageItem => ci.kind === "image" && canvasSelectedRef.current.has(ci.id) && !ci.hidden);
    if (sel.length < 2) { showToast(t("请选择至少 2 张图片", "Select at least 2 images")); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of sel) for (const p of itemCorners(it)) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const layers = sel.map((it) => ({ url: it.url, x: it.x - minX, y: it.y - minY, w: it.width, h: itemHeight(it), rotation: it.rotation || 0 }));
    setAiToolLoading((m) => { const n = { ...m }; sel.forEach((s) => { n[s.id] = "合并图层"; }); return n; });
    try {
      const res = await fetch("/api/merge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layers, outW: maxX - minX, outH: maxY - minY }),
      });
      const data = await res.json();
      if (data.url) {
        commitHistory();
        const ids = new Set(sel.map((s) => s.id));
        const newItem: CanvasItem = {
          kind: "image", id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: data.url, x: minX, y: minY, width: maxX - minX, rotation: 0,
          aspect: (maxY - minY) / (maxX - minX), aspectLoaded: true,
        };
        setCanvasItems((prev) => [...prev.filter((ci) => !ids.has(ci.id)), newItem]);
        setCanvasSelectedIds(new Set([newItem.id]));
      } else showToast(data.error || t("合并失败", "Merge failed"));
    } catch { showToast(t("合并失败", "Merge failed")); }
    setAiToolLoading((m) => { const n = { ...m }; sel.forEach((s) => { delete n[s.id]; }); return n; });
  }, [t]);

  const applyAITool = useCallback(async (endpoint: string, body: Record<string, unknown>, sourceImg: ImageItem, label: string) => {
    setAiToolLoading((m) => ({ ...m, [sourceImg.id]: label }));
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.url) {
        // Place the result to the right of the source at a MATCHING display size:
        // for a cut-out, scale to the subject's bbox (so it isn't blown up to the
        // default 300px); for full-image edits (recolor/scene/upscale), use the
        // source's own width. Falls back to centered if there's no source geometry.
        const srcH = sourceImg.width * (sourceImg.aspect || 0.75);
        const placement = data.bbox && typeof data.bbox.width === "number"
          ? { x: sourceImg.x + sourceImg.width + 30, y: sourceImg.y + (data.bbox.top ?? 0) * srcH, width: Math.max(40, data.bbox.width * sourceImg.width) }
          : { x: sourceImg.x + sourceImg.width + 30, y: sourceImg.y, width: sourceImg.width };
        addImageToCanvas(data.url, undefined, placement);
      } else {
        showToast(t("处理失败", "Processing failed"));
      }
    } catch { showToast(t("请求失败", "Request failed")); }
    setAiToolLoading((m) => { const n = { ...m }; delete n[sourceImg.id]; return n; });
  }, [addImageToCanvas, t]);

  // Viewport-space rect of an image item (for the crop / mask overlays which
  // render with position:fixed). Uses the AABB — overlays target unrotated items.
  const screenRectOf = useCallback((it: ImageItem) => {
    const z = canvasZoomRef.current, off = canvasOffsetRef.current;
    const r = canvasRef.current?.getBoundingClientRect();
    const bx = r?.left ?? 0, by = r?.top ?? 0;
    return { left: bx + off.x + it.x * z, top: by + off.y + it.y * z, width: it.width * z, height: it.width * (it.aspect || 0.75) * z };
  }, []);

  // Anchor a tool input-panel right next to the selected image (above it, or
  // below if there's no room) instead of floating at the canvas top-centre —
  // keeps the controls close to the object being edited (Canva-style).
  const panelAnchorStyle = useCallback((img: ImageItem, panelW = 290): React.CSSProperties => {
    const z = canvasZoom, off = canvasOffset;
    const left = off.x + img.x * z;
    const top = off.y + img.y * z;
    const h = img.width * (img.aspect || 0.75) * z;
    const vpW = canvasRef.current?.clientWidth ?? 1200;
    const above = top > 150;
    return {
      position: "absolute",
      left: Math.max(8, Math.min(left, vpW - panelW - 16)),
      top: above ? top - 10 : top + h + 10,
      transform: above ? "translateY(-100%)" : "none",
      zIndex: 160,
    };
  }, [canvasZoom, canvasOffset]);

  // 局部重绘: paint a mask → upload it → FLUX Fill inpaint with the prompt.
  const runInpaint = useCallback(async (target: ImageItem, maskBlob: Blob, prompt: string) => {
    setInpaintTarget(null);
    setAiToolLoading((m) => ({ ...m, [target.id]: "局部重绘" }));
    try {
      const fd = new FormData();
      fd.append("file", new File([maskBlob], "mask.png", { type: "image/png" }));
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await up.json();
      if (!upData.url) throw new Error("mask upload failed");
      const res = await fetch("/api/ai-tool/inpaint", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageUrl: target.url, maskUrl: upData.url, prompt }) });
      const data = await res.json();
      if (data.url) addImageToCanvas(data.url, undefined, { x: target.x + target.width + 30, y: target.y, width: target.width });
      else showToast("局部重绘失败");
    } catch { showToast("局部重绘请求失败"); }
    setAiToolLoading((m) => { const n = { ...m }; delete n[target.id]; return n; });
  }, [addImageToCanvas]);

  // 重新生成 — produce a fresh variation of this image. Bug 4 fix: the old flow
  // did text-to-image from the stored sourcePrompt, which drifted the product
  // (a phone sticker became an outfit). Now we run image-to-image via
  // /api/ai-tool/regenerate (gpt-image-2/edit) seeded with the source image, so
  // the product stays identical and only styling/background/composition vary.
  const regenerateCanvasImage = useCallback(async (img: ImageItem) => {
    if (aiToolLoading[img.id]) return;
    setAiToolLoading((m) => ({ ...m, [img.id]: t("重新生成", "Regenerating") }));
    try {
      const res = await fetch("/api/ai-tool/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: img.url }),
      });
      const data = await res.json();
      if (data.url) addImageToCanvas(data.url, img.sourcePrompt, { x: img.x + img.width + 30, y: img.y, width: img.width });
      else showToast(t("重新生成失败", "Regeneration failed"));
    } catch { showToast(t("重新生成失败", "Regeneration failed")); }
    setAiToolLoading((m) => { const n = { ...m }; delete n[img.id]; return n; });
  }, [addImageToCanvas, aiToolLoading, t]);

  // Close dropdown when clicking outside the console
  useEffect(() => {
    if (!openDropdown) return;
    const close = () => setOpenDropdown(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [openDropdown]);

  const toggleDropdown = (id: DropdownId) =>
    setOpenDropdown((prev) => (prev === id ? null : id));

  // ── Reactive cost display ─────────────────────────────────────────────────
  // 视频按「分辨率费率/秒 × 秒数」计费（对应定价表）
  const VIDEO_RESOLUTION_RATE: Record<string, number> = { "480P": 9, "720P": 20, "1080P": 45, "2K": 80, "4K": 180 };
  // 图片按「画质档位/张 × 张数」计费
  const IMAGE_QUALITY_PRICE: Record<string, number> = { low: imageUnitCost, medium: imageUnitCost, high: imageUnitCost };

  // 实际生成张数：从平台 cfg 读取，只计 image 模块（过滤 SVG 文字模块）
  function getImgCount(deliverable: string, platform: string | null, isChinese: boolean): number {
    const cfg = getPlatformConfig(platform);
    if (deliverable === "产品主图") {
      return cfg ? cfg.mainRoles.length : 5;
    }
    if (deliverable === "详情图") {
      // detailModules 含 kind:"text" 的 SVG 模块（规格/FAQ/售后），不走图片生成，不计费
      const imgModules = cfg ? cfg.detailModules.filter((m) => (m as { kind?: string }).kind !== "text") : null;
      return imgModules ? imgModules.length : (isChinese ? 8 : 6);
    }
    return 1; // 白底主图 / 产品单图 → 单张
  }

  const imgGenCount = getImgCount(wf.deliverable ?? "", wf.platform ?? null, ecomType === "domestic");
  const effectiveNumImages = wf.deliverable === "产品单图" ? 1 : wf.numImages;
  const displayCost = orchestration.isVideoMode
    ? Math.ceil((VIDEO_RESOLUTION_RATE[resolution] ?? 20) * wf.videoDuration / 5) * 5
    : IMAGE_QUALITY_PRICE[imageQuality] * imgGenCount;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  const handleExport = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!selectedImage) return;
    if (isHighDefinitionDownloading) {
      showToast(t("高清图正在生成，请稍候...", "Your HD image is being prepared..."));
      return;
    }
    setPendingDownload("single");
    setShowDownloadModal(true);
  };

  // Classify a File into one of the three upload kinds (extension fallback for
  // browsers that don't set a MIME type for HEIC etc.).
  const classifyFile = (file: File): UploadKind | null => {
    if (file.type.startsWith("image/") || /\.(heic|heif|jpg|jpeg|png|webp|gif|bmp|tiff?)$/i.test(file.name)) return "image";
    if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(file.name)) return "video";
    if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name)) return "audio";
    return null;
  };

  // ── Multi-file upload: bucket by kind, respect caps, POST all via `files`. ──
  const uploadFiles = useCallback(
    async (picked: File[]) => {
      if (picked.length === 0) return;

      const inVideoMode = wfRef.current?.engine === "视频生成";

      // Snapshot current per-kind counts to enforce caps as we add.
      setUploadedFiles((prev) => {
        const counts: Record<UploadKind, number> = { image: 0, audio: 0, video: 0 };
        prev.forEach((f) => { counts[f.kind]++; });

        const accepted: { file: File; kind: UploadKind; entry: UploadedFile }[] = [];
        let capHit: UploadKind | null = null;
        let rejectedType = false;

        for (const file of picked) {
          const kind = classifyFile(file);
          if (!kind) { rejectedType = true; continue; }
          // In 图片生成 mode only images are meaningful as input.
          if (!inVideoMode && kind !== "image") { rejectedType = true; continue; }
          if (counts[kind] >= UPLOAD_CAPS[kind]) { capHit = kind; continue; }
          counts[kind]++;
          const entry: UploadedFile = {
            id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            url: null,
            kind,
            mime: file.type,
            name: file.name,
            preview: URL.createObjectURL(file),
            uploading: true,
          };
          accepted.push({ file, kind, entry });
        }

        if (capHit) showToast(CAP_TOAST[capHit]);
        else if (rejectedType && accepted.length === 0) showToast(inVideoMode ? t("仅支持图片 / 音频 / 视频", "Only images / audio / video are supported") : t("请上传图片文件", "Please upload an image file"));

        if (accepted.length === 0) return prev;

        // Fire the upload for the accepted batch (outside this setState updater).
        void (async () => {
          try {
            const fd = new FormData();
            accepted.forEach(({ file }) => fd.append("files", file));
            const res = await fetch("/api/upload", { method: "POST", body: fd });
            if (!res.ok) {
              const text = await res.text();
              console.error("[upload] HTTP error:", res.status, text);
              showToast(`${t("上传失败", "Upload failed")} (${res.status})`);
              setUploadedFiles((cur) => cur.filter((f) => !accepted.some((a) => a.entry.id === f.id)));
              return;
            }
            const data = await res.json();
            const returned: Array<{ url: string; kind: string }> = data.files ?? (data.url ? [{ url: data.url, kind: "image" }] : []);
            if (returned.length === 0) {
              showToast(`${t("上传失败", "Upload failed")}: ${data.error || t("未知错误", "unknown error")}`);
              setUploadedFiles((cur) => cur.filter((f) => !accepted.some((a) => a.entry.id === f.id)));
              return;
            }
            // Map returned urls back onto the optimistic entries in order.
            setUploadedFiles((cur) =>
              cur.map((f) => {
                const idx = accepted.findIndex((a) => a.entry.id === f.id);
                if (idx === -1 || !returned[idx]) return f;
                return { ...f, url: returned[idx].url, uploading: false };
              })
            );
          } catch (err) {
            console.error("[upload] error:", err);
            showToast(t("上传失败，请重试", "Upload failed, please retry"));
            setUploadedFiles((cur) => cur.filter((f) => !accepted.some((a) => a.entry.id === f.id)));
          }
        })();

        return [...prev, ...accepted.map((a) => a.entry)];
      });
    },
    [t]
  );

  const removeUploadedFile = useCallback((id: string) => {
    setUploadedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target && target.preview.startsWith("blob:")) {
        try { URL.revokeObjectURL(target.preview); } catch { /* noop */ }
      }
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length) uploadFiles(files);
      if (e.target) e.target.value = ""; // allow re-picking the same file
    },
    [uploadFiles]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length) uploadFiles(files);
    },
    [uploadFiles]
  );

  // ── Anchor the legacy single-image state to the FIRST uploaded image. ──
  // Every existing flow reads `uploadedImageUrl`; by keeping it pointed at the
  // first ready image we don't have to touch any of those code paths.
  const firstImage = uploadedFiles.find((f) => f.kind === "image");
  useEffect(() => {
    setUploadedImageUrl(firstImage?.url ?? null);
    setIsUploading(!!firstImage?.uploading);
  }, [firstImage?.id, firstImage?.url, firstImage?.uploading]);

  // Multi-modal buckets for the 视频生成 path (only urls that finished uploading).
  const readyImages = uploadedFiles.filter((f) => f.kind === "image" && f.url);
  const audioFile = uploadedFiles.find((f) => f.kind === "audio" && f.url);
  const videoFile = uploadedFiles.find((f) => f.kind === "video" && f.url);
  const anyUploading = uploadedFiles.some((f) => f.uploading);

  // Which fal path the current 视频 inputs will route to (cost / label / ETA).
  const videoRoute = deriveVideoRoute({
    imageCount: readyImages.length,
    hasAudio: !!audioFile,
    hasVideo: !!videoFile,
    duration: wf.videoDuration,
  });

  // ── Multi-modal video generation via POST /api/generate-video. ──
  // Submits images/audio/video (fal urls) + optional prompt, the backend
  // auto-selects the fal model, returns { requestId, model, cost }, then we
  // poll the existing /api/video-status until COMPLETED and drop the clip on
  // the canvas — reusing the same result/save plumbing as the legacy path.
  // ── 视频「AI 编剧分镜」生成(SSE)──────────────────────────────────────────────
  // 调 /api/video-storyboard,流式读进度(编剧中/评优中)更新 loading 条,完成后把 loading
  // 替换成 storyboard 审改卡片。纯 LLM、不出图不出视频、不扣算力。
  const handleGenerateStoryboard = async (userText: string, context: string, ratioSnapshot: string) => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenPhase("generating");
    const loadingId = newLoadingId();
    setMessages((prev) => [
      ...prev,
      { type: "loading" as const, id: loadingId, elapsed: 0, isVideo: false, phase: "storyboard", videoStatus: t("AI 编剧分镜中…", "Writing storyboard…") },
    ]);
    const t0 = Date.now();
    const timer = setInterval(() => {
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId ? { ...m, elapsed: Math.floor((Date.now() - t0) / 1000) } : m));
    }, 1000);
    const setStatus = (label: string) =>
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId ? { ...m, videoStatus: label } : m));

    // 硬超时:LLM 偶发卡死时不让「编剧分镜中」永远转,到点中止报错。
    const ac = new AbortController();
    const killer = setTimeout(() => ac.abort(), 180_000);
    try {
      const res = await fetch("/api/video-storyboard", {
        method: "POST",
        signal: ac.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: userText,
          subject: userText,
          platform: wf.platform || undefined,
          durationS: wf.videoDuration || 0,
          language: detectLang(userText),
          presenter: wf.presenter ?? undefined, // 空 → 引擎按平台/题材默认
          // 对话历史 → 意图门:让「是/这个」确认能解析到上一轮主体、裸主体名结合上下文判生成。
          history: buildChatHistory(messages).history.map((h) => ({ role: h.role, text: h.text })),
        }),
      });
      if (!res.ok || !res.body) {
        let msg = t("分镜生成失败", "Storyboard generation failed");
        try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let batch: StoryboardBatch | null = null;
      let resolved: { subject: string; appearance?: string; groundingRefUrl?: string } | undefined;
      let chatReply: string | null = null;
      let errMsg = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.type === "progress") {
            if (evt.phase === "understanding") setStatus(t("理解需求中…", "Understanding…"));
            else if (evt.phase === "researching") setStatus(t(`联网核查「${evt.query}」真实外观中…`, "Researching real appearance…"));
            else if (evt.phase === "start") setStatus(t(`AI 编剧分镜中(${evt.candidates} 个方案)…`, `Writing ${evt.candidates} storyboards…`));
            else if (evt.phase === "candidate") setStatus(t(`生成方案 ${evt.done}/${evt.total}…`, `Draft ${evt.done}/${evt.total}…`));
            else if (evt.phase === "judging") setStatus(t("评优中…", "Judging…"));
          } else if (evt.type === "plan") {
            // 理解到的「我的理解+计划」→ 短暂展示在 loading 条上,让用户看到它真的懂了。
            if (typeof evt.planSummary === "string" && evt.planSummary) setStatus(`💡 ${evt.planSummary}`);
          } else if (evt.type === "grounded") {
            if (evt.ok) setStatus(t("已核实真实外观,继续编剧…", "Appearance verified, writing…"));
          } else if (evt.type === "chat") {
            // 闲聊/提问:走文字回答、不出分镜(与照片意图门一致)。
            chatReply = (evt.reply as string) || "";
          } else if (evt.type === "result") {
            batch = evt.batch as StoryboardBatch;
            resolved = evt.resolved as typeof resolved;
          } else if (evt.type === "error") {
            errMsg = (evt.error as string) || t("分镜生成失败", "Storyboard generation failed");
          }
        }
      }
      if (errMsg) throw new Error(errMsg);
      // 意图门命中闲聊 → 把 loading 行替换成助手文字气泡,不进入分镜流程。
      if (chatReply !== null) {
        const replyText = chatReply || t("我在,直接说你想做什么视频就行～", "I'm here — tell me what video you'd like.");
        setMessages((prev) => prev.map((m) =>
          m.type === "loading" && m.id === loadingId
            ? { type: "assistant" as const, text: replyText }
            : m));
        return;
      }
      if (!batch || !batch.top?.length) throw new Error(t("未能生成分镜", "No storyboard produced"));
      const finalBatch = batch;
      const finalResolved = resolved;
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId
          ? { type: "storyboard" as const, batch: finalBatch, context, ratio: ratioSnapshot, chosen: 0, resolved: finalResolved }
          : m));
    } catch (err) {
      const msg = ac.signal.aborted ? t("编剧分镜超时,请重试", "Storyboard timed out, retry") : err instanceof Error ? err.message : String(err);
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId
          ? { type: "error" as const, text: msg }
          : m));
    } finally {
      clearTimeout(killer);
      clearInterval(timer);
      setIsGenerating(false);
      setGenPhase("idle");
    }
  };

  // ── 逐镜首帧图生成(多镜成片 · 第④步,SSE)──────────────────────────────────────
  // 调 /api/storyboard-frames:逐镜并行出首帧,流式回填到 storyboard-frames 卡片供审帧。
  const handleGenerateFrames = async (
    sb: Storyboard,
    presenter: PresenterMode,
    context: string,
    ratio: string,
    resolved?: { subject: string; appearance?: string; groundingRefUrl?: string },
  ) => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenPhase("generating");
    const framesId = `frames-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const shots = sb.shots.map((s) => ({ index: s.index, scene: s.scene, camera: s.camera, dialogue: s.dialogue, durationS: s.durationS }));
    setMessages((prev) => [
      ...prev,
      { type: "storyboard-frames" as const, id: framesId, frames: new Array(shots.length).fill(null), shots, presenter, ratio, context },
    ]);
    const patch = (fn: (m: Extract<Message, { type: "storyboard-frames" }>) => Extract<Message, { type: "storyboard-frames" }>) =>
      setMessages((prev) => prev.map((m) => (m.type === "storyboard-frames" && m.id === framesId ? fn(m) : m)));

    // 硬超时:LLM/出图偶发卡死时不让 UI 永远转圈,到点中止并报错。
    const ac = new AbortController();
    const killer = setTimeout(() => ac.abort(), 300_000);
    try {
      const res = await fetch("/api/storyboard-frames", {
        method: "POST",
        signal: ac.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shots: sb.shots.map((s) => ({ index: s.index, scene: s.scene, camera: s.camera, firstFramePrompt: s.firstFramePrompt, anchorHint: s.anchorHint })),
          presenter,
          // #4:用「理解」步抽出的干净主体(如「加拿大甜虾」),不再把整条口语简报当产品名画错。
          subject: resolved?.subject || sb.hook || lastUserTextRef.current,
          // #4:把联网核实到的真实外观喂进首帧提示词,反幻觉(无上传图时尤其关键)。
          appearance: resolved?.appearance || undefined,
          platform: wf.platform || undefined,
          ecomType,
          outputLanguage: videoOutputLang,
          productImageUrl: uploadedImageUrl || undefined,
        }),
      });
      if (!res.ok || !res.body) throw new Error(t("逐镜首帧生成失败", "Per-shot frame generation failed"));

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let errMsg = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.event === "frame" && typeof evt.index === "number") {
            const idx = evt.index as number;
            const url = (typeof evt.url === "string" ? evt.url : null) as string | null;
            patch((m) => ({ ...m, frames: m.frames.map((f, i) => (i === idx ? url : f)) }));
          } else if (evt.event === "done") {
            patch((m) => ({ ...m, done: true }));
          } else if (evt.event === "error") {
            errMsg = (evt.message as string) || t("逐镜首帧生成失败", "Per-shot frame generation failed");
          }
        }
      }
      if (errMsg) throw new Error(errMsg);
      patch((m) => ({ ...m, done: true }));
    } catch (err) {
      patch((m) => ({ ...m, done: true, failed: true }));
      showToast(ac.signal.aborted ? t("逐镜首帧超时,请重试", "Frame generation timed out, retry") : err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(killer);
      setIsGenerating(false);
      setGenPhase("idle");
    }
  };

  // ── 逐镜图生视频 + 拼接成片(多镜成片 · 第⑤+⑥步,SSE)──────────────────────────
  // 拿审帧通过的首帧 → /api/storyboard-video:逐镜火山 image-to-video + ffmpeg 硬切拼接。
  const handleGenerateFilm = async (fm: Extract<Message, { type: "storyboard-frames" }>) => {
    if (isGenerating) return;
    const shotsWithFrames = fm.shots
      .map((s, i) => ({ ...s, frameUrl: fm.frames[i] }))
      .filter((s): s is typeof s & { frameUrl: string } => !!s.frameUrl);
    if (!shotsWithFrames.length) { showToast(t("没有可用首帧,先逐镜出首帧", "No frames yet")); return; }

    setIsGenerating(true);
    setGenPhase("generating");
    const patchFilm = (patch: {
      filmStatus?: string | undefined;
      filmError?: string | undefined;
      filmErrorStage?: "stitching" | undefined;
      filmDone?: boolean | undefined;
    }) =>
      setMessages((prev) => prev.map((m) => (m.type === "storyboard-frames" && m.id === fm.id ? { ...m, ...patch } : m)));
    patchFilm({
      filmStatus: t("逐镜出片中…", "Rendering clips…"),
      filmError: undefined,
      filmErrorStage: undefined,
      filmDone: false,
    });
    const ac = new AbortController();
    const killer = setTimeout(() => ac.abort(), 600_000);
    let errMsg = "";
    let filmErrorStage: "stitching" | undefined;
    try {
      const res = await fetch("/api/storyboard-video", {
        method: "POST",
        signal: ac.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shots: shotsWithFrames.map((s) => ({ index: s.index, frameUrl: s.frameUrl, scene: s.scene, camera: s.camera, dialogue: s.dialogue, durationS: s.durationS })),
          presenter: fm.presenter,
          ratio: fm.ratio,
          resolution: RESOLUTION_MAP[resolution] ?? "720p",
        }),
      });
      if (!res.ok || !res.body) {
        let msg = t("成片失败", "Film failed");
        try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
        throw new Error(msg);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let total = shotsWithFrames.length;
      const submittedShots = new Set<number>();
      const completedShots = new Set<number>();
      let finalUrl = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.event === "start") total = (evt.count as number) || total;
          else if (evt.event === "single") patchFilm({ filmStatus: t("直接生成整条中(≤15s 免拼接)…", "Generating in one take…") });
          else if (evt.event === "clip" && evt.status === "submitted") {
            const shotIndex = Number(evt.index);
            if (Number.isInteger(shotIndex) && shotIndex >= 0) submittedShots.add(shotIndex);
            patchFilm({ filmStatus: t(
              `已提交第 ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} 镜，等待模型出片（已提交 ${submittedShots.size}/${total}，已完成 ${completedShots.size}/${total}）…`,
              `Shot ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} submitted (submitted ${submittedShots.size}/${total}, completed ${completedShots.size}/${total})…`,
            ) });
          }
          else if (evt.event === "clip" && evt.status === "done") {
            const shotIndex = Number(evt.index);
            if (Number.isInteger(shotIndex) && shotIndex >= 0) {
              submittedShots.add(shotIndex);
              completedShots.add(shotIndex);
            }
            patchFilm({ filmStatus: t(
              `第 ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} 镜已出片（已完成 ${completedShots.size}/${total}，已提交 ${submittedShots.size}/${total}）…`,
              `Shot ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} ready (completed ${completedShots.size}/${total}, submitted ${submittedShots.size}/${total})…`,
            ) });
          }
          else if (evt.event === "clip" && evt.status === "retrying") {
            const shotIndex = Number(evt.index);
            patchFilm({ filmStatus: t(
              `第 ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} 镜正在重新提交（已提交 ${submittedShots.size}/${total}，已完成 ${completedShots.size}/${total}）…`,
              `Retrying shot ${Number.isInteger(shotIndex) ? shotIndex + 1 : "?"} (submitted ${submittedShots.size}/${total}, completed ${completedShots.size}/${total})…`,
            ) });
          }
          else if (evt.event === "stitching") patchFilm({ filmStatus: t("拼接成片中…", "Stitching…") });
          else if (evt.event === "done") finalUrl = (evt.videoUrl as string) || "";
          else if (evt.event === "error") {
            errMsg = (evt.message as string) || t("成片失败", "Film failed");
            filmErrorStage = evt.stage === "stitching" ? "stitching" : undefined;
            patchFilm({ filmStatus: errMsg });
          }
        }
      }
      if (errMsg) throw new Error(errMsg);
      if (!finalUrl) throw new Error(t("未能生成成片", "No film produced"));
      patchFilm({
        filmStatus: undefined,
        filmError: undefined,
        filmErrorStage: undefined,
        filmDone: true,
      });
      setMessages((prev) => [...prev, { type: "video" as const, videoUrl: finalUrl, context: fm.context }]);
    } catch (err) {
      errMsg = ac.signal.aborted
        ? t("成片超时,请重试", "Film timed out, retry")
        : err instanceof Error
          ? err.message
          : String(err);
      patchFilm({
        filmStatus: undefined,
        filmError: errMsg,
        filmErrorStage,
        filmDone: false,
      });
      showToast(errMsg);
    } finally {
      clearTimeout(killer);
      setIsGenerating(false);
      setGenPhase("idle");
    }
  };

  // ── ≤15s 直出整条(免逐镜首帧)──────────────────────────────────────────────────
  // 分镜确认后,总时长 ≤15s 直接一次 SeedDance 出整条:有上传图就当参考锚定,没有就文生视频。
  // 不出逐镜首帧(绕开 gpt-image,prod 上 OpenAI 被墙也能跑),不拼接。真人/产品由 storyboard-video 分流。
  const handleGenerateDirectVideo = async (
    sb: Storyboard,
    presenter: PresenterMode,
    context: string,
    ratio: string,
    resolved?: { subject: string; appearance?: string; groundingRefUrl?: string },
  ) => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenPhase("generating");
    const loadingId = newLoadingId();
    setMessages((prev) => [
      ...prev,
      { type: "loading" as const, id: loadingId, elapsed: 0, isVideo: true, videoStatus: t("生成视频中…", "Generating…") },
    ]);
    const t0 = Date.now();
    const timer = setInterval(() => {
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? { ...m, elapsed: Math.floor((Date.now() - t0) / 1000) } : m)));
    }, 1000);
    const setStatus = (label: string) =>
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? { ...m, videoStatus: label } : m)));
    const ac = new AbortController();
    const killer = setTimeout(() => ac.abort(), 600_000);
    try {
      const res = await fetch("/api/storyboard-video", {
        method: "POST",
        signal: ac.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shots: sb.shots.map((s) => ({ index: s.index, scene: s.scene, camera: s.camera, dialogue: s.dialogue, durationS: s.durationS })),
          presenter,
          ratio,
          resolution: RESOLUTION_MAP[resolution] ?? "720p",
          // 有上传图就锚定(火山拒真人图→storyboard-video 会把真人参考自动走 fal);没有就文生视频。
          productImageUrl: uploadedImageUrl || resolved?.groundingRefUrl || undefined,
        }),
      });
      if (!res.ok || !res.body) {
        let msg = t("生成失败", "Generation failed");
        try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
        throw new Error(msg);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let finalUrl = "";
      let errMsg = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          let evt: Record<string, unknown>;
          try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (evt.event === "single") setStatus(evt.mode === "t2v" ? t("文生视频生成整条中…", "Generating…") : t("直接生成整条中…", "Generating…"));
          else if (evt.event === "done") finalUrl = (evt.videoUrl as string) || "";
          else if (evt.event === "error") errMsg = (evt.message as string) || t("生成失败", "Generation failed");
        }
      }
      if (errMsg) throw new Error(errMsg);
      if (!finalUrl) throw new Error(t("未能生成视频", "No video produced"));
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId ? { type: "video" as const, videoUrl: finalUrl, context } : m));
    } catch (err) {
      const msg = ac.signal.aborted ? t("生成超时,请重试", "Timed out, retry") : err instanceof Error ? err.message : String(err);
      setMessages((prev) => prev.map((m) => (m.type === "loading" && m.id === loadingId ? { type: "error" as const, text: msg } : m)));
    } finally {
      clearTimeout(killer);
      clearInterval(timer);
      setIsGenerating(false);
      setGenPhase("idle");
    }
  };

  const handleGenerateMultiModalVideo = async (userText: string) => {
    if (isGenerating) return;
    const { effectiveRatio } = orchestration;
    const context = (contextTrail || "视频生成") + " · " + videoRoute.label;
    const route = videoRoute; // snapshot for cost display after completion

    setIsGenerating(true);
    setGenPhase("generating");
    setDetailSections([]);
    const loadingId = newLoadingId();
    setMessages((prev) => [
      ...prev,
      ...(userText ? [{ type: "user" as const, text: userText, context, ratio: effectiveRatio }] : []),
      { type: "loading" as const, id: loadingId, elapsed: 0, isVideo: true, videoStatus: "IN_QUEUE" },
    ]);

    try {
      // SeedDance multimodal → Volcengine Ark (orchestration.backendRoute is
      // /api/generate-ark here; the 1787 entry guard guarantees isVideoMode).
      // All other multimodal routes (lipsync / 数字人 / 首尾帧) keep using the
      // fal auto-select endpoint. The Ark route accepts this exact body.
      const videoSubmitRoute = wf.videoModel === "seeddance" ? orchestration.backendRoute : "/api/generate-video";
      const submitRes = await fetch(videoSubmitRoute, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userText || undefined,
          images: readyImages.map((f) => f.url).filter(Boolean),
          audioUrl: audioFile?.url ?? undefined,
          videoUrl: videoFile?.url ?? undefined,
          model: "auto",
          ratio: effectiveRatio,
          duration: wf.videoDuration,
          promptPreview: (userText || route.label).slice(0, 280),
          context,
        }),
      });
      const submitData = await submitRes.json();
      if (!submitRes.ok || !submitData.requestId) {
        throw new Error(submitData.error || "Failed to submit video job");
      }
      // assetId present only on the server-persisted routes (generate-ark here);
      // the /api/generate-video multimodal path returns none → client save fallback.
      const { requestId, model: falModel, cost, provider, assetId } = submitData;
      if (typeof cost === "number") showToast(`已提交 · ${route.label} · ${cost} 算力`);

      // Persist resume fields onto the loading bubble (Bug D) so re-entering the
      // project reconnects this poll. No overlay on the multimodal path.
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId
          ? { ...m, requestId, videoModel: falModel, videoProvider: provider, assetId, videoContext: context }
          : m));

      await pollVideoJob({
        loadingId, requestId, model: falModel, provider, assetId, context, applyOverlay: false,
        saveFallback: (url) => saveGeneration({ thumbnailUrl: url, mediaType: "video", promptPreview: (userText || route.label).slice(0, 20), videoUrl: url, context }).catch(() => {}),
      });
    } catch (err) {
      // Resumable (requestId present) → keep the bubble for the resume poll, no
      // premature 生成失败 / false refund. Only an early submit failure surfaces.
      handleVideoSubmitError(loadingId, err);
    } finally {
      setIsGenerating(false); setGenPhase("idle");
    }
  };

  // ── "继续编辑" — park a generated image as the next edit source (Phase 0) ────
  // Selects the clicked result image's URL as the image-to-image source, forces
  // 图片生成 mode (edit is image-only), and focuses the composer with a hint so
  // the next prompt edits THIS image. Used by the result-card button and the
  // mobile fullscreen viewer (the only edit path on mobile — no canvas there).
  const startEditFromResult = (url: string) => {
    setEditSourceUrl(url);
    setSelectedImage(url);
    if (orchestration.isVideoMode) wf.setEngine("图片生成");
    setMobileModalImage(null);
    showToast(t("已选择这张图，下一句描述将基于它修改", "Editing this image — your next prompt will modify it"));
    // Focus + place caret at end so the user can type the edit immediately.
    requestAnimationFrame(() => {
      const el = promptRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (sel) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
    });
  };

  // ── Phase 1: expand prompt → show 3-option selection card ──────────────────
  // directOverride=true (used by the 创意 handoff) skips the variant picker and
  // generates the image directly — 1:1 with Flyelep's submit→photo flow.
  const handleGenerate = async (directOverride?: boolean) => {
    const userText = promptRef.current?.textContent?.trim() ?? "";
    const targetOutputLang = outputLangFor(userText);
    // ── Multi-modal video path (NEW /api/generate-video). Triggered in 视频生成
    // mode whenever the inputs go beyond a single image (≥2 images, or any
    // audio/video). For lipsync (video+audio) a text prompt is optional. ──
    if (orchestration.isVideoMode && videoRoute.useGenerateVideo) {
      if (anyUploading) { showToast(t("素材上传中，请稍候", "Uploading assets, please wait")); return; }
      if (isGenerating) return;
      lastUserTextRef.current = userText;
      if (promptRef.current) promptRef.current.textContent = "";
      setHasInputText(false);
      setShowParams(false);
      setOpenDropdown(null);
      handleGenerateMultiModalVideo(userText);
      return;
    }

    if (!userText) { showToast(t("请输入内容后再生成", "Enter a description before generating")); return; }
    if (isGenerating) return;

    // Snapshot the reference image(s) attached to THIS turn so the user bubble can
    // show them as thumbnails (Bug 5). Only finished uploads (url present); empty
    // when nothing was uploaded → the bubble renders text-only as before. Spread
    // into each user-message push below via `...userImages`.
    const turnImages = readyImages.map((f) => f.url).filter((u): u is string => !!u);
    const userImages = turnImages.length ? { images: turnImages } : {};

    lastUserTextRef.current = userText;
    if (promptRef.current) promptRef.current.textContent = "";
    setHasInputText(false);
    setShowParams(false);
    setOpenDropdown(null);

    const { effectiveRatio, isVideoMode } = orchestration;
    const context = contextTrail || (isVideoMode ? "视频生成" : "图片生成");
    // editImageUrl = uploaded image ?? parked "继续编辑" generated image. In video
    // mode editSourceUrl is always null, so this collapses to the upload as before.
    // The upload tray can finish before its legacy `uploadedImageUrl` mirror has
    // committed. Use the tray first so prompt expansion and image generation both
    // see the product photo from this exact turn.
    const primaryReferenceImage = readyImages[0]?.url ?? editImageUrl;
    const hasImage = !!primaryReferenceImage;
    const modelKey = isVideoMode ? (wf.videoModel === "veo3" ? "veo3" : "video") : "gpt-image-2";

    // ── 视频「AI 编剧分镜」路径(替换视频的 2-变体提示词选择器)──────────────────────
    // 文生视频(非多模态 image→video,那条已在最上面 return)在视频生成模式下,先走题材分流
    // 编剧分镜引擎(best-of-N + 评优),在聊天流里渲染分镜审改卡片。用户在卡片里「用这版」
    // 才继续交给现有视频生成。逐镜首帧→图生视频→拼接是后续阶段。
    if (isVideoMode) {
      setMessages((prev) => [
        ...prev,
        { type: "user", text: userText, context, ratio: effectiveRatio, ...userImages },
      ]);
      handleGenerateStoryboard(userText, context, effectiveRatio);
      return;
    }

    // If AI optimization is off (or the 创意 handoff requested direct mode),
    // skip expand-prompt entirely → direct generation.
    if (!useAIOptimization || directOverride) {
      setMessages((prev) => [
        ...prev,
        { type: "user", text: userText, context, ratio: effectiveRatio, ...userImages },
      ]);
      // Tmall/Taobao 主图 → 5-image set; 详情图 → 10-module set (direct path too).
      if (!isVideoMode && isSupportedPlatform(wf.platform) && wf.deliverable === "产品主图") {
        console.log("[gen-route]", { currentDeliverable: wf.deliverable, platform: wf.platform, decision: "taobao-main-5set", via: "direct" });
        handleGenerateDetailPage(resolveTaobaoProduct(userText), { platformMode: "main" });
        return;
      }
      if (!isVideoMode && isSupportedPlatform(wf.platform) && wf.deliverable === "详情图") {
        console.log("[gen-route]", { currentDeliverable: wf.deliverable, platform: wf.platform, decision: "taobao-detail-10mod", via: "direct" });
        handleGenerateDetailPage(resolveTaobaoProduct(userText), { platformMode: "detail" });
        return;
      }
      // 详情图 has no single-image equivalent — even on the direct (no-card) path it
      // must hit the multi-section detail-page endpoint, never /api/generate-stream.
      // Same current-deliverable-authoritative guard as the prompt-select card.
      if (!isVideoMode && wf.deliverable === "详情图") {
        console.log("[gen-route]", {
          currentDeliverable: wf.deliverable,
          msgIsDetail: undefined,
          decision: "detail-page",
          endpoint: "/api/generate-detail-page",
          via: "direct",
        });
        handleGenerateDetailPage(userText);
        return;
      }
      const rawPrompt = buildCommercialPrompt(userText, orchestration.hiddenPromptTemplate);
      handleGenerateWithPrompt(rawPrompt, isVideoMode, context, effectiveRatio, false);
      return;
    }

    // ── Conversational memory: compact prior turns + full asset map (Phase 2/3).
    // Built from the CURRENT messages (the just-pushed user turn isn't in here yet,
    // which is correct — userInput already carries it). Empty on a fresh 新对话 →
    // baseBody.history === [] → expand-prompt behaves exactly as the old one-shot.
    // Computed ONCE here; reused by both the intent gate below and baseBody.
    const { history, assetManifest, assetList } = buildChatHistory(messages);

    // ── Intent gate (Claude-Code 式 意图识别) ──────────────────────────────────
    // Before spending any compute, ask /api/chat whether this turn is small-talk /
    // a question (→ answer in text, 0 算力) vs a real generation request. Asymmetric
    // by design: any non-"chat" verdict, non-ok response, network/parse failure →
    // fall through to the existing expand+generate flow unchanged (never silently
    // skip generation). Only on the AI-optimization path — the direct path above
    // never reaches here.
    try {
      const chatRes = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userInput: userText, history, assetList, outputLanguage: targetOutputLang }),
      });
      if (chatRes.ok) {
        const chatData = await chatRes.json();
        if (chatData.intent === "chat" && chatData.reply) {
          // Pure conversation: push the user bubble + an assistant text bubble, then
          // return. No setIsGenerating, no loading row, no generation, no 扣费.
          setMessages((prev) => [
            ...prev,
            { type: "user", text: userText, context, ratio: effectiveRatio, ...userImages },
            { type: "assistant", text: chatData.reply },
          ]);
          return;
        }
      }
    } catch {
      // swallow → fall through to generation (asymmetric fallback)
    }

    const baseBody = {
      userInput: userText,
      deliverable: wf.deliverable ?? "",
      platform: wf.platform ?? "",
      style: wf.style ?? "",
      mood: wf.mood ?? "",
      audience: wf.audience ?? "",
      outputLanguage: targetOutputLang,
      imageModel: aliasModel(modelKey),
      hasReferenceImage: hasImage,
      imageUrl: primaryReferenceImage ?? undefined,
      platformContext: orchestration.hiddenPromptTemplate,
      ratio: orchestration.effectiveRatio,
      ecomType,
      // 深入思考: image path runs a multi-step reasoning chain in expand-prompt.
      // Image-only by design (video already has its own pipeline server-side).
      deepThink: !isVideoMode && deepThink,
      billPromptOptimize: !isVideoMode,
      videoDuration: isVideoMode ? wf.videoDuration : undefined,
      // Memory payload (image mode resolves references; video ignores it server-side)
      history,
      assetManifest,
      assetList,
    };

    setIsGenerating(true);
    setGenPhase("thinking");
    setMessages((prev) => [
      ...prev,
      { type: "user", text: userText, context, ratio: effectiveRatio, ...userImages },
      { type: "loading", elapsed: 0, isVideo: isVideoMode },
    ]);

    const fallback = buildCommercialPrompt(userText, orchestration.hiddenPromptTemplate);

    try {
      // 风格二 variant note — same brief, different execution mechanics
      const style2Note = hasImage
        ? "生活场景变体：将商品置于真实使用环境中，加入道具、纹理和叙事感。截然不同。"
        : isVideoMode
        ? "同样严格遵守以上所有参数。在相同风格/平台/情绪约束内，改变运镜方式、场景环境和叙事节奏，产生第二种视频执行方案。"
        : "同样严格遵守以上所有平台/风格/情绪/受众参数。在相同约束内，改变构图角度、背景色调、拍摄景别和光线方向，产生第二种视觉执行方案。";

      // Fetch 2 prompt variants in parallel
      const [res1, res2] = await Promise.all([
        fetch("/api/expand-prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(baseBody) }),
        fetch("/api/expand-prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...baseBody, variantNote: style2Note }) }),
      ]);

      if (res1.status === 402) {
        const d = await res1.json().catch(() => null);
        const needed = Number(d?.needed) || promptOptimizeCost;
        showToast(t(`算力不足，需要 ${needed} 算力生成风格方案`, `Insufficient credits: ${needed} needed for style planning`));
        setMessages((prev) => prev.filter((m) => m.type !== "loading"));
        return;
      }

      // AI 优化依赖失效时，首页 → 工作台这条链路也必须停留在「风格方案确认」步骤，
      // 不能偷偷跳成直接生图；这里回退到基础方案卡片，让用户再确认后显式生成。
      if (!res1.ok && !res2.ok) {
        setPromptDraft(fallback);
        setEditedStyle0(fallback);
        setEditedStyle1(fallback);
        setPromptTab(0);
        setExpandedPromptCards(new Set());
        setMessages((prev) => prev.filter((m) => m.type !== "loading"));
        setMessages((prev) => {
          const without = prev.filter((m) => m.type !== "loading");
          return [
            ...without,
            {
              type: "prompt-select",
              prompts: [fallback, fallback],
              context,
              ratio: effectiveRatio,
              isVideo: isVideoMode,
              isDetail: wf.deliverable === "详情图",
              brief: userText,
              fallbackFlags: [true, true],
            },
          ];
        });
        showToast(t("AI优化暂时不可用，已提供基础方案，请先确认后再生成", "AI prompt enhancement is unavailable — review the base styles before generating."));
        return;
      }

      let p1 = fallback;
      let p2 = fallback;
      // Track whether each style used the English fallback template. Starts true
      // (defaults to fallback); flips to false only when ChatGPT returns a prompt.
      // Drives whether the card shows ChatGPT's Chinese content (success) or the
      // Chinese fallback summary (timeout).
      let s0Fallback = true;
      let s1Fallback = true;
      // Reference resolution (Phase 3): if the model decided this turn edits a
      // SPECIFIC prior image, expand-prompt returns its resolved URL. Park it as
      // the image-to-image source so the chosen-variant generation runs
      // gpt-image-2/edit on exactly that asset (reuses the Phase-0 editSourceUrl
      // path). Only in image mode, and only when no explicit upload overrides it.
      if (res1.ok) {
        const d = await res1.json();
        if (d.expandedPrompt) { p1 = d.expandedPrompt; s0Fallback = false; }
        if (d.suggestedCta && isVideoMode) setCtaText((prev) => prev || d.suggestedCta);
        if (!isVideoMode && !uploadedImageUrl && d.editTargetUrl) {
          setEditSourceUrl(d.editTargetUrl);
          setSelectedImage(d.editTargetUrl);
          showToast(t(`将基于${d.editTargetLabel || "所选图片"}进行修改`, "Editing the referenced image"));
        }
      }
      if (res2.ok) { const d = await res2.json(); if (d.expandedPrompt) { p2 = d.expandedPrompt; s1Fallback = false; } }

      setPromptDraft(p1);
      setEditedStyle0(p1);
      setEditedStyle1(p2);
      setPromptTab(0);
      setExpandedPromptCards(new Set()); // new round → start expanded
      setMessages((prev) => {
        const without = prev.filter((m) => m.type !== "loading");
        return [...without, { type: "prompt-select", prompts: [p1, p2], context, ratio: effectiveRatio, isVideo: isVideoMode, isDetail: wf.deliverable === "详情图", brief: userText, fallbackFlags: [s0Fallback, s1Fallback] }];
      });
    } catch {
      // Always show prompt selector even if expand-prompt fails — use fallback prompts
      setPromptDraft(fallback);
      setEditedStyle0(fallback);
      setEditedStyle1(fallback);
      setPromptTab(0);
      setExpandedPromptCards(new Set()); // new round → start expanded
      setMessages((prev) => {
        const without = prev.filter((m) => m.type !== "loading");
        return [...without, { type: "prompt-select", prompts: [fallback, fallback], context, ratio: effectiveRatio, isVideo: isVideoMode, isDetail: wf.deliverable === "详情图", brief: userText, fallbackFlags: [true, true] }];
      });
    } finally {
      setIsGenerating(false); setGenPhase("idle");
    }
  };
  // keep the handoff auto-trigger pointed at the latest handleGenerate
  handleGenerateRef.current = handleGenerate;

  // ── Phase 2: generate with chosen prompt ────────────────────────────────────
  const handleGenerateWithPrompt = async (
    chosenPrompt: string,
    isVideo: boolean,
    context: string,
    _ratioSnapshot: string,
    expandFirst?: boolean,
    // 分镜「用这版」专用:把已审定分镜当「必遵分镜表」+ 出镜方式,经 expand-prompt 过 buildVideoCOTSystemPrompt 框架。
    videoOpts?: { shotPlan?: string; presenter?: PresenterMode },
  ) => {
    // Always use current effective ratio at generation time, not the snapshot from prompt-select
    const ratio = orchestration.effectiveRatio;
    if (isGenerating) return;

    setIsGenerating(true);
    setGenPhase("thinking");
    setDetailSections([]);       // dismiss any detail overlay so canvas is visible
    const loadingId = newLoadingId();
    setMessages((prev) => [...prev, { type: "loading", id: loadingId, elapsed: 0, isVideo, ...(isVideo ? { videoStatus: "IN_QUEUE" } : {}) }]);

    // Custom tab: run user's short description through LLM expansion first
    // so it gets full e-commerce + product context before hitting the image model
    let finalPrompt = chosenPrompt;
    const shotPlan = videoOpts?.shotPlan;
    if (expandFirst || shotPlan) {
      const userText = lastUserTextRef.current;
      // 分镜路径:brief 作 userInput、分镜作 shotPlan(必遵);自定义路径:沿用"风格要求"拼接。
      const combinedInput = shotPlan
        ? (userText || chosenPrompt)
        : userText ? `${userText}，风格要求：${chosenPrompt}` : chosenPrompt;
      try {
        const res = await fetch("/api/expand-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userInput: combinedInput,
            deliverable: wf.deliverable ?? "",
            platform: wf.platform ?? "",
            style: wf.style ?? "",
            mood: wf.mood ?? "",
            audience: wf.audience ?? "",
            outputLanguage: isVideo ? videoOutputLang : outputLangFor(userText || chosenPrompt),
            imageModel: aliasModel(isVideo ? (wf.videoModel === "veo3" ? "veo3" : "video") : "gpt-image-2"),
            ...(isVideo ? { videoDuration: wf.videoDuration } : {}),
            ...(isVideo && wf.seedanceSkill ? { seedanceSkillContext: getSkillById(wf.seedanceSkill)?.promptInject ?? "" } : {}),
            // 分镜引擎:出镜方式锁定 + 必遵分镜表,让 buildVideoCOTSystemPrompt 按你的框架扩写。
            ...(shotPlan ? { shotPlan, presenter: videoOpts?.presenter } : {}),
            // Memory in the custom (自定义) expand too, so it stays context-aware.
            ...((() => { const h = buildChatHistory(messages); return { history: h.history, assetManifest: h.assetManifest, assetList: h.assetList }; })()),
          }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.expandedPrompt) finalPrompt = d.expandedPrompt;
        }
      } catch { /* fall back to original custom description */ }
    }

    setGenPhase("generating");

    const { backendRoute } = orchestration;

    if (isVideo) {
      try {
        // Step 1: submit the video generation job (returns immediately with requestId)
        const submitRes = await fetch(backendRoute, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: finalPrompt, imageUrl: uploadedImageUrl, duration: wf.videoDuration, ratio, resolution: RESOLUTION_MAP[resolution] ?? "720p", promptPreview: (lastUserTextRef.current || finalPrompt).slice(0, 280), context }),
        });
        const submitData = await submitRes.json();
        if (!submitData.requestId) {
          throw new Error(submitData.error || "Failed to submit video generation job");
        }
        const { requestId, model: falModel, provider, assetId } = submitData;
        const overlayModel = wf.videoModel;

        // Persist resume fields onto the loading bubble (Bug D) so re-entering the
        // project reconnects this exact poll (incl. the overlay it would apply).
        setMessages((prev) => prev.map((m) =>
          m.type === "loading" && m.id === loadingId
            ? { ...m, requestId, videoModel: falModel, videoProvider: provider, assetId, videoContext: context,
                overlayCtaText: ctaText.trim(), overlayModel, overlayDuration: wf.videoDuration, overlayLang: videoOutputLang }
            : m));

        // Step 2/3: poll → overlay → drop clip (Bug C: honest progress, no fake %).
        await pollVideoJob({
          loadingId, requestId, model: falModel, provider, assetId, context, applyOverlay: true,
          overlay: { ctaText: ctaText.trim(), model: overlayModel, duration: wf.videoDuration, outputLang: videoOutputLang },
          saveFallback: (url) => saveGeneration({ thumbnailUrl: url, mediaType: "video", promptPreview: (lastUserTextRef.current || finalPrompt).slice(0, 280), videoUrl: url, context }).catch(() => {}),
        });
      } catch (err) {
        // Resumable (requestId present) → keep the bubble for the resume poll, no
        // premature 生成失败 / false refund. Only an early submit failure surfaces.
        handleVideoSubmitError(loadingId, err);
      } finally {
        setIsGenerating(false); setGenPhase("idle");
      }
      return;
    }

    // Perceived-speed: drop skeleton placeholder tile(s) onto the canvas NOW, sized
    // to the chosen ratio, so the user sees where the image will land while it
    // generates. The `result` handler swaps them in place for the finished images.
    addPlaceholdersToCanvas(loadingId, ratio, effectiveNumImages, finalPrompt);

    // Client-side elapsed timer for image mode
    let imgElapsed = 0;
    const imgTimer = setInterval(() => {
      imgElapsed++;
      setMessages((prev) => prev.map((m) => (m.type === "loading" ? { ...m, elapsed: imgElapsed } : m)));
    }, 1000);

    // Resolve the image-to-image source once: explicit upload wins, else the
    // parked "继续编辑" generated image. Clear the parked source now so the chip
    // disappears the moment this edit submits (a fresh upload is unaffected).
    // `readyImages` is the upload tray's source of truth. Falling back to it
    // prevents a one-render state race from dropping a just-finished product photo
    // and silently turning an image edit into text-to-image generation.
    const sourceImageUrl = readyImages[0]?.url ?? uploadedImageUrl ?? editSourceUrl;
    if (editSourceUrl) setEditSourceUrl(null);

    try {
      const res = await fetch("/api/generate-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: finalPrompt,
          imageUrl: sourceImageUrl,
          // 用户上传多张参考图时,全部传过去(图生图吃全部,不止第一张);
          // 编辑单张生成图(editSourceUrl)时 readyImages 为空,自动回退单图。
          imageUrls: readyImages.map((f) => f.url).filter((u): u is string => !!u),
          ratio,
          numImages: effectiveNumImages,
          imageQuality,
          // Sent so the server can persist the asset with the same display label
          // + gallery grouping the old client-side save used to set.
          promptPreview: (lastUserTextRef.current || finalPrompt).slice(0, 280),
          context,
          // The user's ORIGINAL product text + deliverable — lets the server web-search
          // the product's true appearance (anti-hallucination) when no photo was uploaded.
          productName: lastUserTextRef.current || undefined,
          deliverable: wf.deliverable,
          outputLanguage: outputLangFor(lastUserTextRef.current || finalPrompt),
        }),
      });
      if (!res.body) throw new Error("No response body");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.event === "pending") {
              // Stamp the server pending-row id onto THIS loading bubble (Bug 4).
              // If the user now leaves, the persisted bubble carries this handle so
              // resumeVideoJobs can poll /api/generate-status on return instead of
              // falsely refunding. The fal call finishes + persists server-side.
              if (typeof data.assetId === "string" && data.assetId) {
                setMessages((prev) => prev.map((m) =>
                  m.type === "loading" && m.id === loadingId
                    ? { ...m, imageAssetId: data.assetId, imageContext: context, imagePrompt: finalPrompt }
                    : m));
              }
            } else if (data.event === "generating") {
              // 不直接用服务端的 data.elapsed 覆盖——它与客户端 1s 计时器(imgElapsed)互相竞争，
              // 服务端 tick 偶尔落后会把已走过的秒数往回拉，导致"已用 Ns"倒退、"预计还需"先减后增。
              // 只在服务端值确实领先时单调推进，永不回退；其余时间由 imgElapsed 平滑驱动。
              if (typeof data.elapsed === "number" && data.elapsed > imgElapsed) {
                imgElapsed = data.elapsed;
                setMessages((prev) => prev.map((m) => (m.type === "loading" ? { ...m, elapsed: imgElapsed } : m)));
              }
            } else if (data.event === "result") {
              const imageUrls: string[] = data.imageUrls;
              setMessages((prev) => prev.filter((m) => m.type !== "loading"));
              if (imageUrls[0]) {
                setSelectedImage(imageUrls[0]); setSelectedVideo(null);
                // Swap the skeleton placeholder(s) for the finished images in place.
                fulfillPlaceholders(loadingId, imageUrls, finalPrompt);
                // 已在服务端持久化（/api/generate-stream 收到 fal 结果即落库），客户端不再保存，
                // 避免双写；离开页面也不丢图。
              }
            } else if (data.event === "error") {
              failPlaceholders(loadingId);
              setMessages((prev) => {
                const without = prev.filter((m) => m.type !== "loading");
                return [...without, { type: "error", text: data.message }];
              });
            }
          } catch { /* skip malformed SSE */ }
        }
      }
    } catch (err) {
      clearInterval(imgTimer);
      // If this job was already persisted server-side (carries imageAssetId), the
      // RESULT IS SAFE regardless of this SSE aborting/erroring — /api/generate-stream
      // finishes the fal call + markDone on the long-lived server. So NEVER turn it
      // into a premature "生成失败" (which destroyed the resumable bubble and misled
      // users into thinking 算力 got refunded). Leave the loading bubble so the
      // persisted-row poll (/api/generate-status) surfaces the finished image — on
      // reload via resumeVideoJobs, or right now (soft-nav / SSE hiccup) via
      // pollImageJob. Only a job that never reached the server (no assetId) is a
      // genuine client-side failure worth surfacing as an error.
      const aborted = err instanceof Error && err.name === "AbortError";
      const resumable = messagesRef.current.find(
        (m): m is Extract<Message, { type: "loading" }> => m.type === "loading" && !!m.imageAssetId,
      );
      if (resumable) {
        // Job is alive server-side — keep the skeleton; pollImageJob will swap it.
        if (!aborted) pollImageJobRef.current?.(resumable);
      } else {
        failPlaceholders(loadingId);
        setMessages((prev) => {
          const without = prev.filter((m) => m.type !== "loading");
          const msg = String(err);
          const friendly = msg.includes("content_policy") || msg.includes("safety") || msg.includes("violat")
            ? t("内容不符合生成规范，请修改描述后重试", "Content violates generation rules — please revise and retry")
            : msg.includes("timeout") || msg.includes("network")
            ? t("网络超时，请稍后重试", "Network timeout — please retry later")
            : t("生成失败，请重试", "Generation failed, please retry");
          return [...without, { type: "error", text: friendly }];
        });
      }
    } finally {
      clearInterval(imgTimer);
      setIsGenerating(false); setGenPhase("idle");
    }
  };

  // ── Image → Video upgrade ───────────────────────────────────────────────────
  const handleMakeVideo = async (imageUrlOverride?: string) => {
    const imageToUse = imageUrlOverride ?? selectedImage;
    if (!imageToUse || isGenerating) return;

    if (imageUrlOverride) {
      setSelectedImage(imageUrlOverride);
      setSelectedVideo(null);
    }

    const baseText = lastUserTextRef.current || "product";
    const context = (contextTrail || "创作") + " · 视频";
    // SeedDance → Volcengine Ark (/api/generate-ark). Literal, not
    // orchestration.backendRoute, because this button fires from image-result
    // galleries where isVideoMode can be false (which would resolve backendRoute
    // to /api/generate-stream). The Ark route accepts the legacy imageUrl/imageUrls
    // body and falls back to fal SeedDance when ARK_VIDEO_ENABLED is off.
    const endpoint = wf.videoModel === "veo3" ? "/api/generate-mv1" : "/api/generate-mv3";

    const loadingId = newLoadingId();
    setMessages((prev) => [
      ...prev,
      { type: "loading", id: loadingId, elapsed: 0, isVideo: true, videoStatus: "IN_QUEUE" },
    ]);
    setIsGenerating(true);

    // Expand prompt via LLM using the image-to-video system prompt
    let videoPrompt = buildCommercialPrompt(`${baseText}, cinematic motion`, orchestration.hiddenPromptTemplate);
    try {
      const expRes = await fetch("/api/expand-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userInput: baseText,
          deliverable: wf.deliverable ?? "主图视频",
          platform: wf.platform ?? "",
          style: wf.style ?? "",
          mood: wf.mood ?? "",
          audience: wf.audience ?? "",
          ecomType,
          imageModel: aliasModel(wf.videoModel === "veo3" ? "veo3" : "video"),
          hasReferenceImage: true,
          outputLanguage: videoOutputLang,
          imageUrl: imageToUse,
          videoDuration: wf.videoDuration,
          ...(wf.seedanceSkill ? { seedanceSkillContext: getSkillById(wf.seedanceSkill)?.promptInject ?? "" } : {}),
        }),
      });
      if (expRes.ok) {
        const d = await expRes.json();
        if (d.expandedPrompt) videoPrompt = d.expandedPrompt;
      }
    } catch { /* fall back to commercial prompt */ }

    try {
      // Step 1: submit the video generation job (returns immediately with requestId)
      const submitRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: videoPrompt,
          // Prefer the original clean product photo as the video model's reference anchor.
          // The generated scene image goes to the LLM for prompt expansion (line 757),
          // but the video model needs the original for stable frame-to-frame product appearance.
          imageUrl: uploadedImageUrl ?? imageToUse,
          // SeedDance accepts multiple reference images — pass both so it can anchor
          // the product from the original AND understand the scene from the generated image.
          ...(wf.videoModel !== "veo3" && uploadedImageUrl && imageToUse !== uploadedImageUrl
            ? { imageUrls: [uploadedImageUrl, imageToUse] }
            : {}),
          duration: wf.videoDuration,
          ratio: orchestration.effectiveRatio,
          resolution: RESOLUTION_MAP[resolution] ?? "720p",
          promptPreview: (lastUserTextRef.current || "").slice(0, 280),
          context,
        }),
      });
      const submitData = await submitRes.json();
      if (!submitData.requestId) {
        throw new Error(submitData.error || "Failed to submit video generation job");
      }
      const { requestId, model: falModel, provider, assetId } = submitData;
      const overlayModel = wf.videoModel;

      // Persist resume fields onto the loading bubble (Bug D).
      setMessages((prev) => prev.map((m) =>
        m.type === "loading" && m.id === loadingId
          ? { ...m, requestId, videoModel: falModel, videoProvider: provider, assetId, videoContext: context,
              overlayCtaText: ctaText.trim(), overlayModel, overlayDuration: wf.videoDuration, overlayLang: videoOutputLang }
          : m));

      // Step 2/3: poll → overlay → drop clip (Bug C: honest progress, no fake %).
      await pollVideoJob({
        loadingId, requestId, model: falModel, provider, assetId, context, applyOverlay: true,
        overlay: { ctaText: ctaText.trim(), model: overlayModel, duration: wf.videoDuration, outputLang: videoOutputLang },
        saveFallback: (url) => saveGeneration({ thumbnailUrl: url, mediaType: "video", promptPreview: (lastUserTextRef.current || "").slice(0, 280), videoUrl: url, context }).catch(() => {}),
      });
    } catch (err) {
      // Resumable (requestId present) → keep the bubble for the resume poll, no
      // premature 生成失败 / false refund. Only an early submit failure surfaces.
      handleVideoSubmitError(loadingId, err);
    } finally {
      setIsGenerating(false);
    }
  };

  // ── 详情图 generation ────────────────────────────────────────────────────────
  const handleGenerateDetailPage = async (productDesc: string, opts?: { platformMode?: "main" | "detail" }) => {
    // 产品连续性兜底:解析不出产品(纯动作输入且无历史可复用)→ 友好提示而非生成错误产品。
    if (!productDesc || !productDesc.trim()) {
      setMessages((prev) => [...prev, { type: "assistant", text: "请先描述要生成的产品(例如「加拿大海参」),或在上一条里带上产品名,我才知道给哪个产品出图。" }]);
      return;
    }
    setLastProduct(productDesc);
    setDetailSections([]);
    setDetailProductName(productDesc);
    setIsDetailGenerating(true);
    setIsGenerating(true);
    setGenPhase("thinking");

    const accumulated: Array<{ title: string; url: string }> = [];
    let streamedTotalSections =
      opts?.platformMode === "main" ? 5
      : opts?.platformMode === "detail" ? 8
      : (ecomType === "domestic" ? 8 : 6);

    setMessages((prev) => [
      ...prev,
      { type: "loading", elapsed: 0, isVideo: false },
    ]);

    let elapsed = 0;
    const timer = setInterval(() => {
      elapsed++;
      setMessages((prev) =>
        prev.map((m) => (m.type === "loading" ? { ...m, elapsed } : m))
      );
    }, 1000);

    try {
      // Tmall/Taobao: 主图 → 5-image set route, 详情图 → 10-module route; else → generic detail-page.
      // All speak the SAME SSE protocol (planning/plan/section/done) so the loop below is shared.
      const platformMode = opts?.platformMode;
      const endpoint =
        platformMode === "main" ? "/api/generate-platform-main"
        : platformMode === "detail" ? "/api/generate-platform-detail"
        : "/api/generate-detail-page";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          platformMode
            ? {
                platform: wf.platform ?? "",
                productName: productDesc,
                imageUrl: uploadedImageUrl ?? undefined,
                // 传全部已上传参考图(不止第一张),引擎每个角色都吃,模型灵活取角度。
                imageUrls: readyImages.map((f) => f.url).filter((u): u is string => !!u),
                imageQuality,
                outputLanguage: outputLangFor(productDesc),
              }
            : { productDesc, imageUrl: uploadedImageUrl ?? undefined, outputLanguage: outputLangFor(productDesc), imageQuality, ecomType },
        ),
      });

      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let data: Record<string, unknown>;
          try { data = JSON.parse(line.slice(6)); } catch { continue; }

          if (data.event === "error") throw new Error(data.message as string);

          if (data.event === "planning") {
            if (typeof data.totalSections === "number" && data.totalSections > 0) {
              streamedTotalSections = data.totalSections;
            }
            setGenPhase("thinking");
          }

          if (data.event === "plan") {
            if (typeof data.totalSections === "number" && data.totalSections > 0) {
              streamedTotalSections = data.totalSections;
            }
            setGenPhase("generating");
          }

          if (data.event === "section") {
            const idx = typeof data.index === "number" ? data.index : accumulated.length;
            accumulated[idx] = { title: data.title as string, url: data.url as string };
            // NB: do NOT populate detailSections here — that would auto-open the
            // fullscreen overlay. Sections only drop onto the canvas; the overlay
            // opens only when the user clicks the chat thumbnail (detail-sections msg).
            // Auto-insert each section into the canvas as it streams in,
            // arranged in a vertical column centred on the current viewport.
            if (data.url) {
              const el = canvasRef.current;
              const SLOT_W = 360;
              const SLOT_H = opts?.platformMode === "main" ? 360 : 540; // taobao 主图 1:1 square, else portrait
              const GAP = 20;
              let placement: { x: number; y: number; width: number };
              if (el) {
                const rect = el.getBoundingClientRect();
                const off = canvasOffsetRef.current;
                const zoom = canvasZoomRef.current;
                const cx = (-off.x + rect.width / 2) / zoom;
                const cy = (-off.y + rect.height / 2) / zoom;
                const numSections = Math.max(streamedTotalSections, accumulated.filter(Boolean).length || 1);
                const totalH = numSections * (SLOT_H + GAP) - GAP;
                const startY = cy - totalH / 2;
                placement = { x: cx - SLOT_W / 2, y: startY + idx * (SLOT_H + GAP), width: SLOT_W };
              } else {
                placement = { x: 40, y: 40 + idx * (SLOT_H + GAP), width: SLOT_W };
              }
              addImageToCanvas(
                data.url as string,
                data.title as string,
                placement,
              );
            }
          }

          if (data.event === "done") {
            clearInterval(timer);
            const sections = accumulated.filter(Boolean);
            setMessages((prev) => {
              const without = prev.filter((m) => m.type !== "loading");
              if (!sections.length) return without;
              return [
                ...without,
                {
                  type: "detail-sections",
                  sections,
                  productName: productDesc,
                  label: opts?.platformMode === "main" ? "主图套图" : "详情图",
                },
              ];
            });
          }
        }
      }
    } catch (err) {
      clearInterval(timer);
      setMessages((prev) => {
        const without = prev.filter((m) => m.type !== "loading");
        return [...without, { type: "error", text: String(err) }];
      });
    } finally {
      clearInterval(timer);
      setIsDetailGenerating(false);
      setIsGenerating(false);
      setGenPhase("idle");
    }
  };

  // ── Agent Mode driver (智能体模式) ──────────────────────────────────────────
  // Opens the /api/agent/run SSE stream, switches on the StepEvents (spec §3.3),
  // routes `asset` events into the EXISTING addImageToCanvas path, and handles the
  // video submit→poll→observe handoff. Resumable: on a `paused` (video) it polls
  // /api/video-status, reports back via /api/agent/run/observe, then re-opens the
  // stream with ?runId= to continue. Mirrors the manual flow's SSE reader.

  // Patch a single step row by id (or append if new).
  const upsertAgentStep = useCallback((patch: Partial<UIStep> & { id: string }) => {
    setAgentSteps((prev) => {
      const i = prev.findIndex((s) => s.id === patch.id);
      if (i < 0) {
        return [
          ...prev,
          {
            index: patch.index ?? prev.length,
            tool: patch.tool ?? "",
            title: patch.title ?? "",
            status: patch.status ?? "planned",
            cost: patch.cost ?? 0,
            ...patch,
          } as UIStep,
        ];
      }
      const next = [...prev];
      next[i] = { ...next[i], ...patch };
      return next;
    });
  }, []);

  // Drop an asset event onto the canvas — reuse the manual flow's addImageToCanvas.
  // Images: scatter (default placement). Detail sections: vertical column by index.
  const placeAgentAsset = useCallback(
    (kind: string, url: string | undefined, urls: string[] | undefined, meta: Record<string, unknown> | undefined) => {
      if (kind === "detail" && url) {
        const idx = typeof meta?.sectionIndex === "number" ? (meta.sectionIndex as number) : 0;
        const total = typeof meta?.totalSections === "number" ? (meta.totalSections as number) : 8;
        const el = canvasRef.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          const off = canvasOffsetRef.current;
          const zoom = canvasZoomRef.current;
          const cx = (-off.x + rect.width / 2) / zoom;
          const cy = (-off.y + rect.height / 2) / zoom;
          const SLOT_W = 360, SLOT_H = 540, GAP = 20;
          const totalH = total * (SLOT_H + GAP) - GAP;
          const startY = cy - totalH / 2;
          addImageToCanvas(url, (meta?.sectionTitle as string) ?? undefined, {
            x: cx - SLOT_W / 2,
            y: startY + idx * (SLOT_H + GAP),
            width: SLOT_W,
          });
        } else {
          addImageToCanvas(url);
        }
        return;
      }
      // image (+ any video thumbnail) → default scatter placement + select it.
      const list = urls && urls.length ? urls : url ? [url] : [];
      list.forEach((u) => addImageToCanvas(u, (meta?.prompt as string) ?? undefined));
      if (list[0]) {
        setSelectedImage(list[0]);
        setSelectedVideo(null);
      }
    },
    [addImageToCanvas],
  );

  // Poll the existing /api/video-status for a submitted video step, then report
  // the result back to the loop via /api/agent/run/observe so it can continue.
  const observeAgentVideo = useCallback(
    async (runId: string, stepId: string, requestId: string, model: string) => {
      const MAX_POLLS = 120, POLL_INTERVAL = 5000, FETCH_TIMEOUT = 15000;
      let videoUrl: string | null = null;
      let failed = false;
      for (let i = 0; i < MAX_POLLS; i++) {
        if (agentStopRef.current) break;
        await new Promise((r) => setTimeout(r, POLL_INTERVAL));
        const ac = new AbortController();
        const to = setTimeout(() => ac.abort(), FETCH_TIMEOUT);
        try {
          const r = await fetch(
            `/api/video-status?requestId=${encodeURIComponent(requestId)}&model=${encodeURIComponent(model)}`,
            { signal: ac.signal },
          );
          clearTimeout(to);
          if (!r.ok) continue;
          const d = await r.json();
          if (d.status === "COMPLETED") {
            if (d.videoUrl) { videoUrl = d.videoUrl; break; }
            failed = true; break;
          }
          if (d.status === "FAILED") { failed = true; break; }
        } catch (e) {
          clearTimeout(to);
          if (e instanceof Error && e.name === "AbortError") continue;
          failed = true; break;
        }
      }
      if (!videoUrl) failed = true;

      // Record the outcome into the run's steps[] (refunds 算力 on failure server-side).
      await fetch("/api/agent/run/observe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(failed ? { runId, stepId, failed: true } : { runId, stepId, videoUrl }),
      }).catch(() => {});

      if (videoUrl) {
        upsertAgentStep({ id: stepId, status: "done", note: undefined });
        setSelectedVideo(videoUrl);
        setSelectedImage(null);
        addVideoToCanvas(videoUrl);
      } else {
        upsertAgentStep({ id: stepId, status: "failed" });
      }
      return !failed;
    },
    [upsertAgentStep],
  );

  // Open (or re-open) the SSE stream and consume StepEvents until it closes.
  // `body` is the POST payload; pass { runId } to resume, { goal,... } to start.
  const streamAgent = useCallback(
    async (body: Record<string, unknown>): Promise<void> => {
      const res = await fetch(`/api/agent/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.body) throw new Error("No response body");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";

      while (true) {
        if (agentStopRef.current) { try { await reader.cancel(); } catch {} break; }
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let ev: Record<string, unknown>;
          try { ev = JSON.parse(line.slice(6)); } catch { continue; }

          switch (ev.event) {
            case "run_started":
              agentRunIdRef.current = ev.runId as string;
              setAgentGoal((ev.goal as string) ?? "");
              setAgentOpen(true);
              break;
            case "planning":
              setAgentStatus("planning");
              break;
            case "plan":
              setAgentPlan((ev.plan as string[]) ?? []);
              setAgentEstimate((ev.estimatedCredits as number) ?? 0);
              setAgentMaxCredits((ev.maxCredits as number) ?? 0);
              setAgentBalance((ev.balance as number) ?? 0);
              setAgentNeedsConfirm(!!ev.needsConfirm);
              setAgentStatus(ev.needsConfirm ? "paused" : "running");
              break;
            case "step_started":
              upsertAgentStep({
                id: ev.id as string,
                index: ev.index as number,
                tool: ev.tool as string,
                title: ev.title as string,
                status: "running",
              });
              setAgentStatus("running");
              break;
            case "step_progress":
              // Detail-page section counts are tracked off `asset` events; here we
              // only surface the live elapsed tick / note label for the row.
              upsertAgentStep({
                id: ev.id as string,
                elapsed: typeof ev.elapsed === "number" ? (ev.elapsed as number) : undefined,
                note: (ev.note as string) ?? undefined,
              });
              break;
            case "asset": {
              const stepId = ev.stepId as string;
              placeAgentAsset(
                ev.kind as string,
                ev.url as string | undefined,
                ev.urls as string[] | undefined,
                ev.meta as Record<string, unknown> | undefined,
              );
              // bump the per-step asset / section counter for the row sub-progress
              setAgentSteps((prev) =>
                prev.map((s) => {
                  if (s.id !== stepId) return s;
                  const added = (ev.urls as string[] | undefined)?.length ?? (ev.url ? 1 : 0);
                  const meta = ev.meta as Record<string, unknown> | undefined;
                  return {
                    ...s,
                    assetCount: (s.assetCount ?? 0) + added,
                    sectionsDone: ev.kind === "detail" ? (s.sectionsDone ?? 0) + 1 : s.sectionsDone,
                    totalSections:
                      ev.kind === "detail" && typeof meta?.totalSections === "number"
                        ? (meta.totalSections as number)
                        : s.totalSections,
                  };
                }),
              );
              break;
            }
            case "step_done":
              upsertAgentStep({ id: ev.id as string, status: "done", cost: (ev.cost as number) ?? 0, note: undefined });
              break;
            case "step_retry":
              upsertAgentStep({ id: ev.id as string, status: "retrying" });
              break;
            case "budget":
              setAgentSpent((ev.spentCredits as number) ?? 0);
              break;
            case "paused": {
              setAgentStatus("paused");
              // Video submit → poll + observe, then resume the loop.
              if (ev.reason === "video_polling" && ev.pending && ev.stepId) {
                const pending = ev.pending as { requestId: string; model: string };
                const stepId = ev.stepId as string;
                const runId = agentRunIdRef.current!;
                upsertAgentStep({ id: stepId, note: t("视频生成中…", "Rendering video…") });
                // Drain this stream first, then poll, then re-open to continue.
                try { await reader.cancel(); } catch {}
                const ok = await observeAgentVideo(runId, stepId, pending.requestId, pending.model);
                void ok;
                if (!agentStopRef.current) await streamAgent({ runId });
                return;
              }
              if (ev.reason === "insufficient_credits") {
                setAgentError(t("算力不足，请充值后继续", "Insufficient credits — top up to continue"));
              }
              break;
            }
            case "stopped":
              setAgentStatus("stopped");
              break;
            case "done":
              setAgentSpent((ev.totalCredits as number) ?? 0);
              setAgentStatus("done");
              break;
            case "error":
              setAgentError((ev.message as string) ?? t("发生错误", "An error occurred"));
              if (!agentRunIdRef.current) setAgentStatus("failed");
              break;
          }
        }
      }
    },
    [observeAgentVideo, placeAgentAsset, t, upsertAgentStep],
  );

  // Entry point: validate goal, reset state, set the budget cap, open the stream.
  const runAgent = useCallback(async () => {
    const goal = (promptRef.current?.textContent ?? "").trim();
    if (!goal) { showToast(t("请描述你想要智能体完成的目标", "Describe the goal for the agent")); return; }
    if (agentStatus === "planning" || agentStatus === "running") return;

    agentStopRef.current = false;
    agentRunIdRef.current = null;
    setAgentGoal(goal);
    setAgentPlan([]);
    setAgentSteps([]);
    setAgentSpent(0);
    setAgentMaxCredits(0);
    setAgentEstimate(0);
    setAgentNeedsConfirm(false);
    setAgentError("");
    setAgentStatus("planning");
    setAgentOpen(true);

    try {
      await streamAgent({
        goal,
        ecomType,
        outputLanguage: outputLangFor(goal),
        referenceImageUrl: uploadedImageUrl ?? undefined,
        platformHint: selectedPlatform,
        deliverableHint: wf.deliverable ?? undefined,
        imageQuality,
      });
    } catch (err) {
      setAgentError(String(err));
      setAgentStatus("failed");
    }
  }, [agentStatus, ecomType, outputLang, uploadedImageUrl, selectedPlatform, wf.deliverable, imageQuality, streamAgent, t]);

  // 继续 — user confirmed the estimate gate: re-open the stream with confirmed:true.
  const confirmAgentRun = useCallback(async () => {
    const runId = agentRunIdRef.current;
    if (!runId) return;
    setAgentNeedsConfirm(false);
    setAgentStatus("running");
    try {
      await streamAgent({ runId, confirmed: true });
    } catch (err) {
      setAgentError(String(err));
    }
  }, [streamAgent]);

  // 取消 — abandon a run awaiting confirmation (also used by the timeline gate).
  const cancelAgentRun = useCallback(async () => {
    const runId = agentRunIdRef.current;
    agentStopRef.current = true;
    if (runId) {
      fetch("/api/agent/run/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId }),
      }).catch(() => {});
    }
    setAgentStatus("stopped");
    setAgentNeedsConfirm(false);
  }, []);

  // 停止 — interrupt a live run (spec §4.3). Flips the server flag + the client read loop.
  const stopAgentRun = useCallback(async () => {
    const runId = agentRunIdRef.current;
    agentStopRef.current = true;
    if (runId) {
      fetch("/api/agent/run/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId }),
      }).catch(() => {});
    }
    setAgentStatus("stopped");
  }, []);

  const handleDownloadDetailPage = () => {
    if (!detailSections.length) return;
    setPendingDownload("detail");
    setShowDownloadModal(true);
  };

  const downloadVideo = async (url: string | null) => {
    if (!url) return;
    showToast(t("正在下载视频...", "Downloading video..."));
    try {
      await downloadGeneratedVideo({
        url,
        filename: `aivo-video-${Date.now()}.mp4`,
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("视频下载失败，请稍后重试", "Video download failed. Please try again."));
    }
  };

  const executeDownload = async () => {
    setShowDownloadModal(false);
    if (pendingDownload === "single" && selectedImage) {
      setIsHighDefinitionDownloading(true);
      showToast(t("正在生成高清图...", "Preparing HD image..."));
      try {
        await downloadHighDefinitionImage({
          url: selectedImage,
          filename: "aivo-image-hd",
        });
      } catch (downloadError) {
        showToast(downloadError instanceof Error ? downloadError.message : t("下载失败，请稍后重试", "Download failed. Please try again."));
      } finally {
        setIsHighDefinitionDownloading(false);
        setPendingDownload(null);
      }
      return;
    } else if (pendingDownload === "detail" && detailSections.length) {
      showToast(t("正在下载...", "Downloading..."));
      let downloaded = 0;
      for (let i = 0; i < detailSections.length; i++) {
        try {
          await downloadGeneratedImage({
            url: detailSections[i].url,
            filename: `detail-${i + 1}-${detailSections[i].title}.${downloadFormat}`,
            format: downloadFormat,
            quality: downloadQuality,
          });
          downloaded++;
          await new Promise(r => setTimeout(r, 300));
        } catch { /* skip */ }
      }
      if (downloaded < detailSections.length) {
        showToast(t(`已下载 ${downloaded}/${detailSections.length} 张，请稍后重试未完成项`, `Downloaded ${downloaded}/${detailSections.length}. Please retry the remaining items.`));
      }
    }
    setPendingDownload(null);
  };

  // ── C7: canvas export ────────────────────────────────────────────────────────
  // True when the canvas has any visible video — flatten ("合并为一张") is then
  // impossible (a frame can't composite a clip), so the modal forces zip mode.
  const canvasHasVideo = canvasItems.some((ci) => ci.kind === "video" && !ci.hidden);
  const openCanvasExport = () => {
    const exportable = canvasItems.filter((ci) => (ci.kind === "image" || ci.kind === "video") && !ci.hidden && !(ci.kind === "image" && ci.placeholder));
    if (exportable.length === 0) { showToast("画布上没有可导出的素材"); return; }
    // A video on the canvas can only be packaged per-item, never flattened.
    if (canvasItems.some((ci) => ci.kind === "video" && !ci.hidden)) setExportMode("zip");
    setDownloadFormat("webp");
    setDownloadQuality(92);
    setPendingDownload("canvas");
    setShowDownloadModal(true);
  };

  const executeCanvasExport = async () => {
    setShowDownloadModal(false);
    // Images + videos. Scope: all visible, or just the current selection.
    let media = canvasItems.filter(
      (ci): ci is ImageItem | VideoItem => (ci.kind === "image" || ci.kind === "video") && !ci.hidden && !(ci.kind === "image" && ci.placeholder)
    );
    if (exportScope === "selected") media = media.filter((ci) => canvasSelectedIds.has(ci.id));
    if (media.length === 0) { showToast("没有可导出的素材"); setPendingDownload(null); return; }
    if (media.length > 40) { showToast("素材过多（最多 40 个），请减少后再导出"); setPendingDownload(null); return; }
    if (canvasItems.some((ci) => ci.kind === "text" && !ci.hidden)) showToast("文字图层暂不支持导出，已跳过");

    const hasVideo = media.some((it) => it.kind === "video");
    // Video can't be flattened — backend rejects it too. Force zip defensively.
    const mode = hasVideo || exportMode === "zip" ? "items" : "flatten";

    // Bounding box in canvas units (same mapping as 合并图层) — used by flatten only.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of media) for (const p of itemCorners(it)) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    // Each layer carries its kind: videos pass through, images convert/composite.
    let layers = media.map((it) =>
      it.kind === "video"
        ? { url: it.url, kind: "video" as const }
        : { url: it.url, x: it.x - minX, y: it.y - minY, w: it.width, h: itemHeight(it), rotation: it.rotation || 0, kind: "image" as const }
    );

    try {
      const imageLayerCount = layers.filter((layer) => layer.kind === "image").length;
      let completedHighDefinitionLayers = 0;
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        if (layer.kind !== "image") continue;
        completedHighDefinitionLayers++;
        showToast(`正在生成 ${imageLayerCount} 张高清图（${completedHighDefinitionLayers}/${imageLayerCount}）...`);
        layers[i] = { ...layer, url: await requestHighDefinitionImageUrl(layer.url) };
      }

      showToast("正在导出高清图...");
      const res = await fetch("/api/export", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layers, outW: maxX - minX, outH: maxY - minY,
          format: "webp", quality: 92,
          mode,
          background: exportBg,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || "export failed"); }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = mode === "items" ? "canvas-hd.zip" : "canvas-hd.webp";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(`导出失败: ${String(err).slice(0, 40)}`);
    }
    setPendingDownload(null);
  };

  // ── Deliverable options for the Type dropdown (engine-aware) ─────────────────
  const deliverableOptions: DropOption[] = wf.availableDeliverables.map((d) => ({
    value: d,
    label: t(DELIVERABLE_SHORT[d], enLabel(DELIVERABLE_SHORT[d])),
    sub: t(DELIVERABLE_CONFIGS[d].description, enLabel(DELIVERABLE_CONFIGS[d].description)),
    badge: t(`${IMAGE_QUALITY_PRICE[imageQuality] * getImgCount(d, wf.platform ?? null, ecomType === "domestic")}算力`, `${IMAGE_QUALITY_PRICE[imageQuality] * getImgCount(d, wf.platform ?? null, ecomType === "domestic")} cr`),
  }));

  const platformOptions: DropOption[] = ALL_PLATFORMS.map((p) => ({
    value: p,
    label: t(p, enLabel(p)),
    dot: PLATFORM_CONFIGS[p].color,
    iconSrc: PLATFORM_ICON_SLUGS[p] ? `https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/${PLATFORM_ICON_SLUGS[p]}.svg` : undefined,
    badge: PLATFORM_CONFIGS[p].ratioDefault,
  }));

  const audienceOptions: DropOption[] = ALL_AUDIENCES.map((a) => ({
    value: a,
    label: t(a, enLabel(a)),
  }));

  const moodOptions: DropOption[] = ALL_MOODS.map((m) => ({ value: m, label: t(m, enLabel(m)) }));

  const styleOptions: DropOption[] = ALL_STYLE_TAGS.map((s) => ({ value: s, label: t(s, enLabel(s)) }));

  // ── Pill option arrays surfaced from the settings panel ──────────────────────
  const imageLangOptions: DropOption[] = ["中文", "English", "한국어", "日本語", "العربية", "Português"].map((l) => ({ value: l, label: l }));
  const videoLangOptions: DropOption[] = ["英文", "中文", "日文", "韩文"].map((l) => ({ value: l, label: l }));
  const qualityOptions: DropOption[] = [
    { value: "low", label: t("快速", "Fast"), sub: t("速度优先", "Speed"), badge: "~15s" },
    { value: "medium", label: t("标准", "Standard"), sub: t("平衡", "Balanced"), badge: "~30s" },
    { value: "high", label: t("精细", "Best"), sub: t("最佳质量", "Top quality"), badge: "~60s" },
  ];
  const resolutionOptions: DropOption[] = ["480P", "720P", "1080P"].map((r) => ({ value: r, label: r }));
  // 视频模式现以多镜成片为主线,时长 = 目标【成片总时长】(引擎据此推算镜头数)。短档=单镜/短种草,长档=宣传片。
  const durationOptions: DropOption[] = (wf.videoModel === "veo3" ? [8, 15, 30, 45, 60] : [10, 15, 30, 45, 60]).map((s) => ({ value: String(s), label: `${s}秒` }));

  // 受众 / 情绪 / 风格 — moved out of the pill row into the settings panel.
  const settingsTagGroups: { label: string; opts: DropOption[]; val: string | null; set: (v: string | null) => void }[] = [
    { label: "受众", opts: audienceOptions, val: wf.audience, set: (v) => wf.setAudience(v as Audience | null) },
    { label: "情绪", opts: moodOptions, val: wf.mood, set: (v) => wf.setMood(v as Mood | null) },
    { label: "风格", opts: styleOptions, val: wf.style, set: (v) => wf.setStyle(v as StyleTag | null) },
  ];

  // ── Render ──────────────────────────────────────────────────────────────────
  // Canvas work-area theming: in dark mode the canvas floor + controls used
  // hardcoded dark values; in light mode we swap to a clean light workspace so
  // the right canvas matches the light chat panel. Dark path keeps its original
  // values exactly. `accentActiveText` = readable active-state accent text
  // (pale lavender is invisible on a light surface → brand purple instead).
  const isLightCanvas = mode === "light";
  const accentActiveText = isLightCanvas ? "#5A3FE0" : "#c4b5ff";
  const canvasCtrlShadow = isLightCanvas ? "0 6px 24px rgba(20,21,26,0.10)" : "0 6px 28px rgba(0,0,0,0.45)";
  return (
    <div
      style={{
        height: isMobile ? "calc(100dvh - 60px)" : "100dvh",
        background: tokens.bg,
        display: "flex",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {showVersionModal && !tourActive && (
        <VersionModal onClose={() => { try { localStorage.setItem("szyqai_version_seen", VERSION); } catch {} setShowVersionModal(false); }} />
      )}

      {/* Knowledge Base Modal */}
      {showKBModal && (
        <div
          style={{ position: "fixed", inset: 0, background: tokens.overlay, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => { setShowKBModal(false); setKbPreview(null); setKbImageUrl(null); setKbAnalysis(null); }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: tokens.card, borderRadius: 16, padding: 24, width: 480, maxHeight: "80vh", overflowY: "auto", border: `1px solid ${tokens.borderAlpha(0.08)}` }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <span style={{ color: tokens.text, fontWeight: 700, fontSize: 15, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("知识库 — 上传参考广告", "Knowledge Base — Upload reference ad")}</span>
              <button onClick={() => { setShowKBModal(false); setKbPreview(null); setKbImageUrl(null); setKbAnalysis(null); }} style={{ background: "none", border: "none", color: tokens.textAlpha(0.4), cursor: "pointer", fontSize: 18 }}>✕</button>
            </div>

            {/* Platform selector */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: tokens.textAlpha(0.42), marginBottom: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("选择平台", "Platform")}</div>
              <select
                value={kbPlatform}
                onChange={e => setKbPlatform(e.target.value)}
                style={{ width: "100%", padding: "8px 10px", background: tokens.sidebar, border: `1px solid ${tokens.borderAlpha(0.1)}`, borderRadius: 8, color: tokens.text, fontSize: 13, fontFamily: "'Noto Sans SC', sans-serif" }}
              >
                {["Amazon", "TikTok", "TikTok Shop", "小红书", "Instagram", "抖音", "Shopee", "Lazada", "通用"].map(p => (
                  <option key={p} value={p}>{t(p, enLabel(p))}</option>
                ))}
              </select>
            </div>

            {/* Upload zone */}
            <div
              onClick={() => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.onchange = async (ev) => {
                const file = (ev.target as HTMLInputElement).files?.[0]; if (!file) return;
                setKbUploading(true); setKbAnalysis(null);
                const preview = URL.createObjectURL(file); setKbPreview(preview);
                const fd = new FormData(); fd.append("file", file);
                const r = await fetch("/api/upload", { method: "POST", body: fd });
                const d = await r.json();
                setKbImageUrl(d.url);
                setKbUploading(false);
              }; inp.click(); }}
              style={{ border: "2px dashed rgba(var(--et-accent-rgb),0.4)", borderRadius: 12, padding: 20, textAlign: "center", cursor: "pointer", marginBottom: 14, background: "rgba(var(--et-accent-rgb),0.04)" }}
            >
              {kbPreview ? (
                <img src={kbPreview} style={{ maxHeight: 160, maxWidth: "100%", borderRadius: 8, objectFit: "contain" }} alt="preview" />
              ) : (
                <div style={{ color: "rgba(var(--et-ink-rgb),0.35)", fontSize: 13, fontFamily: "'Noto Sans SC', sans-serif" }}>
                  {kbUploading ? t("上传中...", "Uploading...") : t("点击上传参考广告图片", "Click to upload a reference ad image")}
                </div>
              )}
            </div>

            {/* Analyze & Save */}
            {kbImageUrl && !kbAnalysis && (
              <button
                onClick={async () => {
                  setKbSaving(true);
                  const r = await fetch("/api/knowledge-base", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: kbPlatform, imageUrl: kbImageUrl }) });
                  const d = await r.json();
                  if (d.success) { setKbAnalysis(d.example); const kb = await fetch("/api/knowledge-base").then(r => r.json()); setKbEntries(kb); }
                  else setKbAnalysis(t("分析失败：", "Analysis failed: ") + d.error);
                  setKbSaving(false);
                }}
                disabled={kbSaving}
                style={{ width: "100%", padding: "10px 0", background: "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))", border: "none", borderRadius: 9, color: "#fff", fontSize: 13, fontWeight: 700, cursor: kbSaving ? "not-allowed" : "pointer", fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 14 }}
              >
                {kbSaving ? t("AI分析中...", "AI analyzing...") : t("分析并保存到知识库", "Analyze & save to knowledge base")}
              </button>
            )}

            {kbAnalysis && (
              <div style={{ background: "rgba(var(--et-accent-rgb),0.1)", border: "1px solid rgba(var(--et-accent-rgb),0.3)", borderRadius: 8, padding: 12, marginBottom: 14 }}>
                <div style={{ fontSize: 10, color: "var(--et-accent-soft)", marginBottom: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("已保存 — AI提示词描述", "Saved — AI prompt description")}</div>
                <div style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.7)", lineHeight: 1.5 }}>{kbAnalysis}</div>
              </div>
            )}

            {/* Existing entries */}
            {Object.entries(kbEntries).map(([plat, examples]) => (
              <div key={plat} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", marginBottom: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>{plat} ({examples.length}条)</div>
                {examples.map((ex, idx) => (
                  <div key={idx} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 6 }}>
                    <div style={{ flex: 1, fontSize: 11, color: "rgba(var(--et-ink-rgb),0.5)", lineHeight: 1.4, background: "rgba(var(--et-ink-rgb),0.03)", borderRadius: 6, padding: "6px 8px" }}>{ex.slice(0, 100)}{ex.length > 100 ? "..." : ""}</div>
                    <button onClick={async () => { await fetch("/api/knowledge-base", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: plat, index: idx }) }); const kb = await fetch("/api/knowledge-base").then(r => r.json()); setKbEntries(kb); }} style={{ background: "none", border: "none", color: "rgba(255,100,100,0.6)", cursor: "pointer", fontSize: 13, padding: "2px 4px" }}>✕</button>
                  </div>
                ))}
              </div>
            ))}

            {Object.keys(kbEntries).length === 0 && !kbAnalysis && (
              <div style={{ color: "rgba(var(--et-ink-rgb),0.25)", fontSize: 12, textAlign: "center", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("知识库为空 — 上传广告图片开始学习", "Knowledge base is empty — upload reference ad images to start learning")}</div>
            )}
          </div>
        </div>
      )}

      {/* Expand strip — only visible when panel is collapsed */}
      {!isMobile && leftPanelCollapsed && (
        <button
          onClick={() => setLeftPanelCollapsed(false)}
          title="展开面板"
          style={{
            position: "absolute",
            left: 0,
            top: "50%",
            transform: "translateY(-50%)",
            zIndex: 50,
            width: 22,
            height: 60,
            background: tokens.card,
            border: `1px solid ${tokens.borderAlpha(0.1)}`,
            borderLeft: "none",
            borderRadius: "0 10px 10px 0",
            cursor: "pointer",
            color: tokens.textAlpha(0.5),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 0,
          }}
        >
          <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /><line x1="21" y1="4" x2="21" y2="20" /></svg>
        </button>
      )}

      {/* ════════════════════ LEFT PANEL ════════════════════ */}
      <div
        style={{
          width: isMobile ? "100%" : (leftPanelCollapsed ? 0 : 420),
          flexShrink: 0,
          display: "flex",
          flexDirection: "column",
          background: "var(--et-surface)",
          borderRight: "1px solid rgba(var(--et-ink-rgb),0.06)",
          height: isMobile ? "100%" : "100dvh",
          overflow: leftPanelCollapsed ? "hidden" : "visible",
          transition: "width 0.22s ease",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "9px 14px",
            borderBottom: "1px solid rgba(var(--et-ink-rgb),0.06)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexShrink: 0,
          }}
        >
          {/* New conversation = new project */}
          <button
            onClick={handleNewProject}
            title={t("新建对话（新项目）", "New conversation")}
            style={{
              height: 30, padding: "0 12px",
              display: "flex", alignItems: "center", gap: 6,
              background: "rgba(var(--et-accent-rgb),0.14)",
              border: "1px solid rgba(var(--et-accent-rgb),0.4)",
              borderRadius: 999,
              color: "#c4b5ff",
              fontSize: 12, fontWeight: 600, cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
              whiteSpace: "nowrap", flexShrink: 0,
            }}
          >
            <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            {t("新对话", "New Chat")}
          </button>
          {/* History flyout — lists projects, click to reopen */}
          <div style={{ position: "relative", flexShrink: 0 }}>
            <button
              onClick={() => { if (!showHistory) { setProjectList(listProjectsLocal()); fetchProjects().then(setProjectList).catch(() => {}); } setShowHistory((v) => !v); }}
              title={t("历史记录", "History")}
              style={{
                height: 30, padding: "0 11px",
                display: "flex", alignItems: "center", gap: 5,
                background: showHistory ? "rgba(var(--et-ink-rgb),0.08)" : "rgba(var(--et-ink-rgb),0.04)",
                border: "1px solid rgba(var(--et-ink-rgb),0.09)",
                borderRadius: 999,
                color: "rgba(var(--et-ink-rgb),0.7)",
                fontSize: 12, cursor: "pointer",
                fontFamily: "'Noto Sans SC', sans-serif",
                whiteSpace: "nowrap",
              }}
            >
              <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
              {t("历史", "History")}
            </button>
            {showHistory && (
              <>
                <div onClick={() => setShowHistory(false)} style={{ position: "fixed", inset: 0, zIndex: 130 }} />
                <div style={{ position: "absolute", top: 38, left: 0, width: 300, maxHeight: 420, overflowY: "auto", zIndex: 131, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 12, backdropFilter: "blur(16px)", boxShadow: "0 16px 50px rgba(0,0,0,0.6)", padding: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 8px 8px" }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(var(--et-ink-rgb),0.8)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("历史对话", "Conversations")}</span>
                    <Link href="/agent/asset" style={{ textDecoration: "none" }}>
                      <span style={{ fontSize: 10, color: "var(--et-accent-soft)", cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("我的项目 ›", "My Projects ›")}</span>
                    </Link>
                  </div>
                  {projectList.length === 0 && (
                    <div style={{ padding: "24px 12px", textAlign: "center", fontSize: 11, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("暂无历史对话", "No conversations yet")}</div>
                  )}
                  {projectList.map((p) => (
                    <button key={p.id} onClick={() => openProject(p.id)}
                      onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(var(--et-accent-rgb),0.12)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = p.id === currentProjectId ? "rgba(var(--et-accent-rgb),0.08)" : "transparent"; }}
                      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px", background: p.id === currentProjectId ? "rgba(var(--et-accent-rgb),0.08)" : "transparent", border: "none", borderRadius: 9, cursor: "pointer", textAlign: "left", transition: "background 0.12s" }}>
                      <div style={{ width: 40, height: 40, borderRadius: 7, flexShrink: 0, overflow: "hidden", background: "rgba(var(--et-ink-rgb),0.05)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {p.thumbnail ? <img src={p.thumbnail} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <svg width="16" height="16" fill="none" stroke="rgba(var(--et-ink-rgb),0.25)" strokeWidth="1.6" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.85)", fontFamily: "'Noto Sans SC', sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.title}</div>
                        <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif", marginTop: 2 }}>{relativeTime(p.updatedAt)}</div>
                      </div>
                      {p.id === currentProjectId && <span style={{ fontSize: 9, color: "var(--et-accent-soft)", flexShrink: 0 }}>{t("当前", "Current")}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div style={{ flex: 1 }} />
          {!isMobile && (
            <>
          <button
            onClick={async () => {
              setShowKBModal(true);
              const kb = await fetch("/api/knowledge-base").then(r => r.json());
              setKbEntries(kb);
            }}
            style={{
              height: 28, padding: "0 10px",
              display: "flex", alignItems: "center", gap: 5,
              background: "rgba(var(--et-accent-rgb),0.12)",
              border: "1px solid rgba(var(--et-accent-rgb),0.35)",
              borderRadius: 999,
              color: "var(--et-accent-soft)",
              fontSize: 11, cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
              whiteSpace: "nowrap", flexShrink: 0,
            }}
          >
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20M4 19.5A2.5 2.5 0 006.5 22H20V2H6.5A2.5 2.5 0 004 4.5v15z" /></svg>
            {t("知识库", "Knowledge Base")}
          </button>
          <button
            onClick={() => setLeftPanelCollapsed(true)}
            title="收起面板"
            style={{
              marginLeft: 6, width: 28, height: 28, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(var(--et-ink-rgb),0.04)", border: "1px solid rgba(var(--et-ink-rgb),0.09)",
              borderRadius: 999, color: "rgba(var(--et-ink-rgb),0.5)", cursor: "pointer",
            }}
          >
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /><line x1="3" y1="4" x2="3" y2="20" /></svg>
          </button>
            </>
          )}
        </div>

        {/* ── Message history ── */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "16px 16px",
          }}
        >
          {messages.length === 0 && (
            <div style={{ paddingTop: 20 }}>
              <p style={{ color: "rgba(var(--et-ink-rgb),0.85)", fontSize: 17, fontWeight: 700, marginBottom: 4, fontFamily: "'Noto Sans SC', sans-serif" }}>
                Hi~
              </p>
              <p style={{ color: "var(--et-accent)", fontSize: 17, fontWeight: 700, fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 12 }}>
                {t("描述你的产品，AI来创作", "Describe your product, let AI create")}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 12 }}>
                {[t("粉色玻璃瓶精华液", "Pink glass bottle serum"), t("咖啡色皮革手提包", "Brown leather handbag"), t("白色无线降噪耳机", "White wireless noise-cancelling earbuds")].map((ex) => (
                  <button
                    key={ex}
                    onClick={() => {
                      if (promptRef.current) {
                        promptRef.current.textContent = ex;
                        promptRef.current.focus();
                      }
                    }}
                    style={{
                      textAlign: "left",
                      padding: "7px 11px",
                      background: "rgba(var(--et-ink-rgb),0.03)",
                      border: "1px solid rgba(var(--et-ink-rgb),0.07)",
                      borderRadius: 8,
                      color: "rgba(var(--et-ink-rgb),0.38)",
                      fontSize: 12,
                      cursor: "pointer",
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    {ex} ›
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => {
            if (msg.type === "user") {
              return (
                <div key={i} style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <div>
                    <div style={{ textAlign: "right", fontSize: 9, color: "rgba(var(--et-ink-rgb),0.18)", marginBottom: 3, fontFamily: "'Noto Sans SC', sans-serif" }}>
                      {msg.context.split(" · ").map(p => lang === "en" ? (enLabel(p) || p) : p).join(" · ")} · {msg.ratio}
                    </div>
                    {/* reference image(s) attached to this turn (Bug 5) — thumbnails
                        above the text, right-aligned to the bubble; tap to enlarge. */}
                    {msg.images && msg.images.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "flex-end", marginBottom: 5, maxWidth: 268 }}>
                        {msg.images.map((src, ii) => (
                          <img
                            key={ii}
                            src={src}
                            alt=""
                            onClick={() => { if (isMobile) setMobileModalImage(src); else { setSelectedImage(src); setSelectedVideo(null); } }}
                            style={{ width: msg.images!.length > 1 ? 56 : 84, height: msg.images!.length > 1 ? 56 : 84, objectFit: "cover", borderRadius: 10, border: "1px solid rgba(var(--et-ink-rgb),0.18)", cursor: "pointer" }}
                          />
                        ))}
                      </div>
                    )}
                    <div
                      style={{
                        background: "rgba(var(--et-accent-rgb),0.8)",
                        color: "#fff",
                        padding: "8px 12px",
                        borderRadius: "16px 2px 16px 16px",
                        fontSize: 13,
                        fontWeight: 300,
                        maxWidth: 268,
                        lineHeight: 1.5,
                        fontFamily: "'Noto Sans SC', sans-serif",
                      }}
                    >
                      {msg.text}
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.type === "loading") {
              const isOverlay = msg.phase === "overlay";
              const isThinking = genPhase === "thinking";
              // The real video render wait: video, past the "thinking" expand step,
              // and not yet in the subtitle-overlay phase. 火山/fal 不返回真实进度，所以
              // 这里走「诚实指示」——只显示已用时 + 阶段文案 + 不确定态进度条，绝不显示假百分比。
              const isVideoRender = !!msg.isVideo && !isThinking && !isOverlay;
              // AI 编剧分镜:纯 LLM、无真实百分比 → 复用「不确定态」进度条 + videoStatus 当文案。
              const isStoryboard = msg.phase === "storyboard";
              const indeterminate = isVideoRender || isStoryboard;

              // 图片：保留原有「平滑、单调、封顶 95%」曲线（不动）。视频不参与本计算。
              const estTotal = imageQuality === "low" ? 60 : imageQuality === "medium" ? 120 : 180;
              const tau = estTotal / 2.5;
              const progress = 1 - Math.exp(-msg.elapsed / tau);
              const pct = Math.min(95, Math.round(progress * 100));
              const remaining = Math.max(0, Math.round(tau * Math.log(1 / (1 - 0.95)) - msg.elapsed));

              // Honest video phase, driven by the real poll status (Bug C). No %, no ETA.
              const videoPhaseLabel = (() => {
                const s = msg.videoStatus;
                if (!s || s === "IN_QUEUE" || s === "PENDING" || s === "SUBMITTED") return t("提交中...", "Submitting...");
                if (s === "COMPLETED") return t("即将完成...", "Almost done...");
                return t("视频渲染中...", "Rendering video...");
              })();
              const phaseLabel = isStoryboard
                ? (msg.videoStatus || t("AI 编剧分镜中…", "Writing storyboard…"))
                : isOverlay
                ? t("添加字幕中...", "Adding captions...")
                : isThinking
                  ? (deepThink && !msg.isVideo
                      ? t("深入思考中...", "Thinking deeply...")
                      : t("分析优化提示词...", "Analyzing & optimizing prompt..."))
                  : isVideoRender
                    ? videoPhaseLabel
                    : t("AI图片生成中...", "AI generating image...");
              // 图片才有 ETA / 百分比；视频用 indeterminate，故 etaLabel 仅作图片用途。
              const etaLabel = remaining > 0
                ? t(`预计还需 ${remaining}s`, `~${remaining}s remaining`)
                : t("即将完成...", "Almost done...");
              // 视频本来就可能要几分钟：超过 120s 追加耐心文案，而不是给假数字。
              const slowHint = isVideoRender && msg.elapsed >= 120
                ? t("视频渲染较慢,请耐心等待…", "Rendering is taking a while — please hang on…")
                : "";
              return (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      background: "var(--et-surface)",
                      borderRadius: 12,
                      padding: "12px 14px",
                      maxWidth: 290,
                      border: "1px solid rgba(var(--et-accent-rgb),0.15)",
                    }}
                  >
                    {/* Top row */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <div style={{ width: 13, height: 13, border: "2px solid rgba(var(--et-accent-rgb),0.25)", borderTopColor: "var(--et-accent-soft)", borderRadius: "50%", animation: "spin 0.8s linear infinite", flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: 12, fontWeight: 600, background: "linear-gradient(90deg, #c971ff, #d9d2ea)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", fontFamily: "'Noto Sans SC', sans-serif" }}>
                        {phaseLabel}
                      </span>
                      {!isOverlay && (
                        <span style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.35)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          {msg.elapsed}s
                        </span>
                      )}
                    </div>
                    {/* Progress bar */}
                    <div style={{ height: 3, background: "rgba(var(--et-ink-rgb),0.07)", borderRadius: 99, overflow: "hidden", marginBottom: 6 }}>
                      {indeterminate ? (
                        // Indeterminate: a 40%-wide segment sweeps across — no fake fill width.
                        <div style={{
                          height: "100%",
                          width: "40%",
                          background: "linear-gradient(90deg, rgba(var(--et-accent-rgb),0) 0%, var(--et-accent) 50%, var(--et-accent-soft) 100%)",
                          borderRadius: 99,
                          animation: "indeterminate-slide 1.4s ease-in-out infinite",
                        }} />
                      ) : (
                        <div style={{
                          height: "100%",
                          width: isOverlay ? "70%" : isThinking ? "15%" : `${pct}%`,
                          background: "linear-gradient(90deg, var(--et-accent), var(--et-accent-soft))",
                          borderRadius: 99,
                          transition: isOverlay ? "none" : "width 1s linear",
                          animation: isOverlay ? "pulse-bar 1.5s ease-in-out infinite" : "none",
                        }} />
                      )}
                    </div>
                    {/* Bottom row */}
                    {isStoryboard ? (
                      <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif", minHeight: 13 }}>
                        {t("多方案编剧 + 评优,约 10–40 秒", "Multi-draft writing + judging, ~10–40s")}
                      </div>
                    ) : isVideoRender ? (
                      // Honest video footer: phase hint only, never a percentage.
                      <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif", minHeight: 13 }}>
                        {slowHint || (msg.videoStatus === "COMPLETED" ? t("正在收尾...", "Finishing up...") : t("视频生成可能需要几分钟", "Video can take a few minutes"))}
                      </div>
                    ) : (
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                        <span>{isOverlay ? "" : isThinking ? t("准备中", "Preparing") : etaLabel}</span>
                        <span>{isThinking || isOverlay ? "" : `${pct}%`}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            if (msg.type === "storyboard") {
              const b = msg.batch;
              const tops = b.top ?? [];
              const sel = Math.min(msg.chosen ?? 0, Math.max(0, tops.length - 1));
              const sb = tops[sel];
              if (!sb) return null;
              const stamp = (patch: Partial<Extract<Message, { type: "storyboard" }>>) =>
                setMessages((prev) => prev.map((mm, idx) => (idx === i && mm.type === "storyboard" ? { ...mm, ...patch } : mm)));
              const planLabel = (k: number) => `方案${["一", "二", "三", "四", "五", "六"][k] ?? k + 1}`;
              const editing = !!msg.editing;
              // ≤15s:SeedDance 单次直出免首帧;>15s:逐镜出首帧+拼接。
              const totalSec = sb.totalDurationS || sb.shots.reduce((a, s) => a + (s.durationS || 0), 0);
              const directOk = totalSec <= 15;
              // #5:内联改写当前这版分镜脚本(写回 batch.top[sel].shots[j])。改 scene 同步进 firstFramePrompt,
              // 让用户改的画面描述真正驱动后续首帧;改旁白/字幕只动对应字段。
              const editShot = (j: number, field: "scene" | "dialogue" | "caption", value: string) =>
                setMessages((prev) => prev.map((mm, idx) => {
                  if (idx !== i || mm.type !== "storyboard") return mm;
                  const newTop = mm.batch.top.map((sbb, k) =>
                    k !== sel ? sbb : {
                      ...sbb,
                      shots: sbb.shots.map((ss, jj) =>
                        jj !== j ? ss : (field === "scene" ? { ...ss, scene: value, firstFramePrompt: value } : { ...ss, [field]: value })),
                    });
                  return { ...mm, batch: { ...mm.batch, top: newTop } };
                }));
              const editFieldStyle: React.CSSProperties = {
                width: "100%", background: "rgba(var(--et-ink-rgb),0.04)", border: "1px solid rgba(var(--et-accent-rgb),0.25)",
                borderRadius: 6, color: "rgba(var(--et-ink-rgb),0.82)", fontFamily: "'Noto Sans SC', sans-serif",
                padding: "5px 7px", outline: "none", resize: "vertical", boxSizing: "border-box",
              };
              return (
                <div key={i} style={{ marginBottom: 12, maxWidth: 340 }}>
                  <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.25)", fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px", marginBottom: 6 }}>
                    {t(`AI 编剧分镜 · 题材【${b.genre}】· 出镜【${PRESENTER_LABELS[b.presenter] ?? "纯产品"}】· ${tops.length} 版方案,选一版`, `AI storyboard · ${b.genre} · ${PRESENTER_LABELS[b.presenter] ?? "product"} · pick one of ${tops.length}`)}
                  </div>
                  <div style={{ background: "var(--et-surface-2)", border: "1px solid rgba(var(--et-accent-rgb),0.18)", borderRadius: 14, overflow: "hidden" }}>
                    {/* Plan tabs (top-K) */}
                    {tops.length > 1 && (
                      <div style={{ display: "flex", background: "rgba(var(--et-ink-rgb),0.03)", borderBottom: "1px solid rgba(var(--et-ink-rgb),0.05)" }}>
                        {tops.map((_, k) => (
                          <button
                            key={k}
                            onClick={() => stamp({ chosen: k })}
                            style={{
                              flex: 1, padding: "9px 0", background: "transparent", border: "none",
                              borderBottom: sel === k ? "2px solid var(--et-accent)" : "2px solid transparent",
                              color: sel === k ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.28)",
                              fontSize: 11, fontWeight: sel === k ? 700 : 400, cursor: "pointer",
                              fontFamily: "'Noto Sans SC', sans-serif", transition: "all 0.12s ease",
                            }}
                          >
                            {planLabel(k)}
                          </button>
                        ))}
                      </div>
                    )}
                    {/* Body */}
                    <div style={{ padding: "12px 14px" }}>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 3 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: "rgba(var(--et-ink-rgb),0.82)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          🎬 {sb.hook || planLabel(sel)}
                        </div>
                        {/* #5:编辑/完成 分镜脚本 */}
                        <button
                          onClick={() => stamp({ editing: !editing })}
                          style={{
                            flexShrink: 0, padding: "3px 9px", borderRadius: 7, cursor: "pointer",
                            background: editing ? "var(--et-accent)" : "transparent",
                            border: `1px solid ${editing ? "var(--et-accent)" : "rgba(var(--et-ink-rgb),0.14)"}`,
                            color: editing ? "#fff" : "rgba(var(--et-ink-rgb),0.5)",
                            fontSize: 10.5, fontWeight: 600, fontFamily: "'Noto Sans SC', sans-serif", transition: "all 0.12s",
                          }}
                        >
                          {editing ? t("✓ 完成", "✓ Done") : t("✎ 编辑", "✎ Edit")}
                        </button>
                      </div>
                      <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.4)", fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 10 }}>
                        {sb.tone}{sb.tone ? " · " : ""}{sb.totalDurationS}s / {sb.shots.length}{t("镜", " shots")}
                        {editing ? t(" · 可改写每镜画面/旁白/字幕", " · edit each shot") : ""}
                      </div>
                      {/* Shots */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {sb.shots.map((s, j) => (
                          <div key={j} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                            <div style={{ flexShrink: 0, width: 34, textAlign: "center" }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#c4b5ff", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("镜", "")}{j + 1}</div>
                              <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif" }}>{s.durationS}s</div>
                            </div>
                            <div style={{ flex: 1, borderLeft: "1px solid rgba(var(--et-accent-rgb),0.18)", paddingLeft: 9 }}>
                              <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.32)", fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 2 }}>{s.camera}</div>
                              {editing ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                  <textarea
                                    value={s.scene}
                                    onChange={(e) => editShot(j, "scene", e.target.value)}
                                    rows={2}
                                    placeholder={t("画面描述", "Scene")}
                                    style={{ ...editFieldStyle, fontSize: 11.5, lineHeight: 1.4 }}
                                  />
                                  <input
                                    value={s.dialogue ?? ""}
                                    onChange={(e) => editShot(j, "dialogue", e.target.value)}
                                    placeholder={t("🎙 旁白/口播(可空)", "🎙 Voiceover (optional)")}
                                    style={{ ...editFieldStyle, fontSize: 10.5 }}
                                  />
                                  <input
                                    value={s.caption ?? ""}
                                    onChange={(e) => editShot(j, "caption", e.target.value)}
                                    placeholder={t("字幕(可空)", "Caption (optional)")}
                                    style={{ ...editFieldStyle, fontSize: 10 }}
                                  />
                                </div>
                              ) : (
                                <>
                                  <div style={{ fontSize: 11.5, color: "rgba(var(--et-ink-rgb),0.72)", fontFamily: "'Noto Sans SC', sans-serif", lineHeight: 1.45 }}>{s.scene}</div>
                                  {s.dialogue && (
                                    <div style={{ fontSize: 10.5, color: "rgba(var(--et-ink-rgb),0.5)", fontFamily: "'Noto Sans SC', sans-serif", marginTop: 2 }}>🎙 {s.dialogue}</div>
                                  )}
                                  {s.caption && (
                                    <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.38)", fontFamily: "'Noto Sans SC', sans-serif", marginTop: 2 }}>{t("字幕", "Caption")} {s.caption}</div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                      {/* Judge note */}
                      {b.judge?.why && (
                        <div style={{ marginTop: 11, padding: "8px 10px", background: "rgba(var(--et-accent-rgb),0.07)", borderRadius: 9, fontSize: 10, color: "rgba(var(--et-ink-rgb),0.5)", fontFamily: "'Noto Sans SC', sans-serif", lineHeight: 1.5 }}>
                          <span style={{ color: "#c4b5ff", fontWeight: 600 }}>{t("评优", "Verdict")} · </span>{b.judge.why}
                        </div>
                      )}
                      {/* Action — ≤15s 一次直出(免首帧);>15s 逐镜出首帧+拼接 */}
                      <button
                        onClick={() => {
                          if (editing) { stamp({ editing: false }); }
                          if (directOk) handleGenerateDirectVideo(sb, b.presenter, msg.context, msg.ratio, msg.resolved);
                          else handleGenerateFrames(sb, b.presenter, msg.context, msg.ratio, msg.resolved);
                        }}
                        style={{
                          width: "100%", marginTop: 12, padding: "9px 0", borderRadius: 9,
                          background: "var(--et-accent)", border: "none", color: "#fff",
                          fontSize: 12, fontWeight: 600, cursor: "pointer",
                          fontFamily: "'Noto Sans SC', sans-serif", transition: "opacity 0.12s",
                        }}
                      >
                        {directOk ? t(`🎬 生成视频(${totalSec}s 直出)`, "🎬 Generate video") : t("🎬 逐镜出首帧", "🎬 Generate per-shot frames")}
                      </button>
                      {/* 次要:≤15s 也可改走逐镜审帧;>15s 备旧单镜快出 */}
                      <button
                        onClick={() => {
                          if (editing) { stamp({ editing: false }); }
                          if (directOk) { handleGenerateFrames(sb, b.presenter, msg.context, msg.ratio, msg.resolved); }
                          else { const plan = composeStoryboardPrompt(sb); handleGenerateWithPrompt(plan, true, msg.context, msg.ratio, true, { shotPlan: plan, presenter: b.presenter }); }
                        }}
                        style={{
                          width: "100%", marginTop: 6, padding: "6px 0", borderRadius: 8,
                          background: "transparent", border: "1px solid rgba(var(--et-ink-rgb),0.1)",
                          color: "rgba(var(--et-ink-rgb),0.4)", fontSize: 11, cursor: "pointer",
                          fontFamily: "'Noto Sans SC', sans-serif",
                        }}
                      >
                        {directOk ? t("或:逐镜出首帧后审帧再出片", "or: per-shot frames first") : t("或:快速出一段(单镜)", "or: quick single clip")}
                      </button>
                      <div style={{ marginTop: 7, fontSize: 9, color: "rgba(var(--et-ink-rgb),0.26)", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "center", lineHeight: 1.5 }}>
                        {directOk ? t("≤15s 一次直出免拼接(有上传图就锚定,没有就文生)", "≤15s one-take · no frames/stitch") : t("逐镜出首帧 → 审帧 → 图生视频 → 拼接成片(多镜)", "Per-shot frames → review → video → stitch")}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.type === "storyboard-frames") {
              const total = msg.frames.length;
              const doneCount = msg.frames.filter(Boolean).length;
              const failedCount = msg.done ? total - doneCount : 0;
              const stitchFailed = msg.filmErrorStage === "stitching";
              return (
                <div key={i} style={{ marginBottom: 12, maxWidth: 360 }}>
                  <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.25)", fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px", marginBottom: 6 }}>
                    {msg.done
                      ? t(`逐镜首帧 · ${total} 镜${failedCount ? ` · ${failedCount} 镜失败` : ""} · 审帧`, `Per-shot frames · ${total}${failedCount ? ` · ${failedCount} failed` : ""}`)
                      : t(`逐镜出首帧中 · ${doneCount}/${total}…`, `Generating frames · ${doneCount}/${total}…`)}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {msg.shots.map((shot, idx) => {
                      const url = msg.frames[idx];
                      return (
                        <div key={idx} style={{ width: 102 }}>
                          <div style={{ position: "relative", width: 102, aspectRatio: "9 / 16", borderRadius: 8, overflow: "hidden", background: "var(--et-surface)", border: "1px solid rgba(var(--et-accent-rgb),0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={url} alt={`镜${idx + 1}`} onClick={() => setMobileModalImage(url)} style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "zoom-in" }} />
                            ) : msg.done ? (
                              <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("失败", "failed")}</span>
                            ) : (
                              <div style={{ width: 16, height: 16, border: "2px solid rgba(var(--et-accent-rgb),0.25)", borderTopColor: "var(--et-accent-soft)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                            )}
                            <span style={{ position: "absolute", top: 4, left: 4, fontSize: 9, fontWeight: 700, color: "#fff", background: "rgba(0,0,0,0.45)", borderRadius: 4, padding: "1px 5px", fontFamily: "'Noto Sans SC', sans-serif" }}>
                              {t("镜", "S")}{idx + 1}
                            </span>
                          </div>
                          <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.32)", fontFamily: "'Noto Sans SC', sans-serif", marginTop: 3, lineHeight: 1.3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                            {shot.scene}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {msg.done && doneCount > 0 && (
                    <>
                      {msg.filmError && (
                        <div role="alert" style={{ marginTop: 10, borderRadius: 9, padding: "9px 10px", background: "rgba(220, 69, 69, 0.10)", border: "1px solid rgba(220, 69, 69, 0.28)", color: "rgba(190, 46, 46, 0.92)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          <div style={{ fontSize: 11, fontWeight: 700 }}>{stitchFailed ? t("拼接失败，请重试", "Stitching failed. Retry.") : t("出片失败，请重试", "Rendering failed. Retry.")}</div>
                          <div style={{ marginTop: 3, fontSize: 10, lineHeight: 1.45, color: "rgba(190, 46, 46, 0.78)" }}>{msg.filmError}</div>
                        </div>
                      )}
                      <button
                        disabled={isGenerating || !!msg.filmStatus}
                        onClick={() => handleGenerateFilm(msg)}
                        style={{
                          width: "100%", marginTop: 10, padding: "9px 0", borderRadius: 9,
                          background: msg.filmStatus ? "rgba(var(--et-ink-rgb),0.06)" : "var(--et-accent)",
                          border: "none", color: msg.filmStatus ? "rgba(var(--et-ink-rgb),0.4)" : "#fff",
                          fontSize: 12, fontWeight: 600, cursor: msg.filmStatus || isGenerating ? "default" : "pointer",
                          fontFamily: "'Noto Sans SC', sans-serif", display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                        }}
                      >
                        {msg.filmStatus ? (
                          <>
                            <span style={{ width: 12, height: 12, border: "2px solid rgba(var(--et-ink-rgb),0.2)", borderTopColor: "var(--et-accent-soft)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                            {msg.filmStatus}
                          </>
                        ) : msg.filmDone ? t("✓ 已成片(可重出)", "✓ Film done (re-run)") : msg.filmError ? (stitchFailed ? t("↻ 重试逐镜出片", "↻ Retry render & stitch") : t("↻ 重试出片", "↻ Retry render")) : t("▶ 逐镜出片 · 拼接成片", "▶ Render & stitch film")}
                      </button>
                      <div style={{ marginTop: 6, fontSize: 9, color: "rgba(var(--et-ink-rgb),0.26)", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "center", lineHeight: 1.5 }}>
                        {t("点图看大图 · 出片约 2–4 分钟(逐镜火山出片 + 拼接)", "Tap to enlarge · ~2–4 min (per-shot render + stitch)")}
                      </div>
                    </>
                  )}
                </div>
              );
            }

            if (msg.type === "prompt-select") {
              const isLatest = i === messages.length - 1;
              // New (ungenerated) cards default to EXPANDED so the user can review/edit the AI
              // prompt; once generated (chosenStyle stamped) they auto-collapse to a strip. The
              // manual expand toggle (expandedPromptCards) re-opens a collapsed card.
              const isCollapsed = msg.chosenStyle != null && !expandedPromptCards.has(i);
              const tabLabels = [t("风格一", "Style A"), t("风格二", "Style B"), t("自定义", "Custom")];

              // Collapsed strip — compact one-liner to save space
              if (isCollapsed) {
                // This card's OWN chosen style (stamped at generate), NOT the shared promptTab —
                // so switching the latest card's style doesn't relabel every earlier card's strip.
                const cardStyle = msg.chosenStyle ?? promptTab;
                const chosenLabel = cardStyle === 2 ? t("自定义方案", "Custom") : tabLabels[cardStyle];
                return (
                  <div key={i} style={{ marginBottom: 8, maxWidth: 300 }}>
                    <div
                      onClick={() => setExpandedPromptCards((prev) => { const n = new Set(prev); n.add(i); return n; })}
                      style={{
                        background: "var(--et-surface)",
                        border: "1px solid rgba(var(--et-accent-rgb),0.12)",
                        borderRadius: 10,
                        padding: "7px 12px",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        cursor: "pointer",
                        transition: "all 0.15s",
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(var(--et-accent-rgb),0.35)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "rgba(var(--et-accent-rgb),0.12)"; }}
                    >
                      <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.25)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("已选", "Used")}</span>
                      <span style={{ flex: 1, fontSize: 11, fontWeight: 600, color: "rgba(var(--et-ink-rgb),0.55)", fontFamily: "'Noto Sans SC', sans-serif" }}>{chosenLabel}</span>
                      <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.18)" }}>▸</span>
                    </div>
                  </div>
                );
              }

              // Build custom prompt from guided builder fields
              const builtCustomPrompt = (() => {
                const parts: string[] = [];
                if (customStyle) parts.push(customStyle + "风格");
                if (customBg) parts.push(customBg);
                if (customHighlight) parts.push("重点展示" + customHighlight);
                if (customExtra) parts.push(customExtra);
                return parts.length > 0 ? parts.join("，") : "";
              })();

              const chosenPrompt = promptTab === 2
                ? (builtCustomPrompt || promptDraft)
                : promptTab === 0 ? editedStyle0 : editedStyle1;

              const customIsReady = promptTab === 0 ? !!editedStyle0.trim()
                : promptTab === 1 ? !!editedStyle1.trim()
                : !!(builtCustomPrompt || promptDraft.trim());

              const STYLE_CHIPS = ["极简", "高端", "种草", "活泼", "专业", "复古"];
              const BG_CHIPS = ["白底", "渐变背景", "生活场景", "纯色背景"];

              return (
                <div key={i} style={{ marginBottom: 12, maxWidth: 300 }}>
                  <div style={{ display: "flex", alignItems: "center", marginBottom: 6 }}>
                    <span style={{ flex: 1, fontSize: 9, color: "rgba(var(--et-ink-rgb),0.22)", fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px" }}>
                      {t("AI 准备了 2 种创作风格，选一个或自定义", "AI prepared 2 styles — pick one or customize")}
                    </span>
                    <button
                        onClick={() => setExpandedPromptCards((prev) => { const n = new Set(prev); n.delete(i); return n; })}
                        style={{
                          background: "none", border: "1px solid rgba(var(--et-ink-rgb),0.08)", borderRadius: 5,
                          color: "rgba(var(--et-ink-rgb),0.3)", fontSize: 9, cursor: "pointer",
                          padding: "2px 8px", fontFamily: "'Noto Sans SC', sans-serif",
                        }}
                      >
                        {t("收起 ▲", "Collapse ▲")}
                      </button>
                  </div>
                  <div style={{ background: "var(--et-surface-2)", border: "1px solid rgba(var(--et-accent-rgb),0.18)", borderRadius: 14, overflow: "hidden" }}>

                    {/* Tab strip */}
                    <div style={{ display: "flex", background: "rgba(var(--et-ink-rgb),0.03)", borderBottom: "1px solid rgba(var(--et-ink-rgb),0.05)" }}>
                      {tabLabels.map((tab, t) => (
                        <button
                          key={t}
                          onClick={() => setPromptTab(t as 0 | 1 | 2)}
                          style={{
                            flex: 1, padding: "9px 0",
                            background: "transparent", border: "none",
                            borderBottom: promptTab === t ? "2px solid var(--et-accent)" : "2px solid transparent",
                            color: promptTab === t ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.28)",
                            fontSize: 11, fontWeight: promptTab === t ? 700 : 400,
                            cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                            transition: "all 0.12s ease",
                          }}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>

                    {/* Content */}
                    <div style={{ padding: "12px 14px" }}>
                      {promptTab === 2 ? (
                        /* Custom tab — guided builder */
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {/* Style chips */}
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", marginBottom: 5, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("画面风格", "Visual style")}</div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                              {STYLE_CHIPS.map(s => (
                                <button key={s} onClick={() => setCustomStyle(customStyle === s ? "" : s)}
                                  style={{
                                    padding: "4px 10px", borderRadius: 999, fontSize: 11,
                                    cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                                    background: customStyle === s ? "rgba(var(--et-accent-rgb),0.28)" : "rgba(var(--et-ink-rgb),0.05)",
                                    border: customStyle === s ? "1px solid rgba(var(--et-accent-rgb),0.6)" : "1px solid rgba(var(--et-ink-rgb),0.1)",
                                    color: customStyle === s ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.55)",
                                    transition: "all 0.12s",
                                  }}>{s}</button>
                              ))}
                            </div>
                          </div>

                          {/* Background chips */}
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", marginBottom: 5, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("背景环境", "Background")}</div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                              {BG_CHIPS.map(b => (
                                <button key={b} onClick={() => setCustomBg(customBg === b ? "" : b)}
                                  style={{
                                    padding: "4px 10px", borderRadius: 999, fontSize: 11,
                                    cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                                    background: customBg === b ? "rgba(var(--et-accent-rgb),0.28)" : "rgba(var(--et-ink-rgb),0.05)",
                                    border: customBg === b ? "1px solid rgba(var(--et-accent-rgb),0.6)" : "1px solid rgba(var(--et-ink-rgb),0.1)",
                                    color: customBg === b ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.55)",
                                    transition: "all 0.12s",
                                  }}>{b}</button>
                              ))}
                            </div>
                          </div>

                          {/* Product highlight */}
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", marginBottom: 5, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("重点展示什么？", "What to highlight?")}</div>
                            <input
                              value={customHighlight}
                              onChange={e => setCustomHighlight(e.target.value)}
                              placeholder={t("例：产品细节、颜色、使用场景", "e.g. product details, color, usage scene")}
                              style={{
                                width: "100%", background: "rgba(var(--et-ink-rgb),0.05)",
                                border: "1px solid rgba(var(--et-accent-rgb),0.2)", borderRadius: 7,
                                color: "rgba(var(--et-ink-rgb),0.85)", fontSize: 11,
                                padding: "7px 10px", fontFamily: "'Noto Sans SC', sans-serif",
                                outline: "none", boxSizing: "border-box",
                              }}
                            />
                          </div>

                          {/* Optional extra */}
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", marginBottom: 5, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("其他要求（可选）", "Other requirements (optional)")}</div>
                            <input
                              value={customExtra}
                              onChange={e => setCustomExtra(e.target.value)}
                              placeholder={t("例：加上价格标签、适合618大促", "e.g. add price tag, promo campaign style")}
                              style={{
                                width: "100%", background: "rgba(var(--et-ink-rgb),0.05)",
                                border: "1px solid rgba(var(--et-accent-rgb),0.2)", borderRadius: 7,
                                color: "rgba(var(--et-ink-rgb),0.85)", fontSize: 11,
                                padding: "7px 10px", fontFamily: "'Noto Sans SC', sans-serif",
                                outline: "none", boxSizing: "border-box",
                              }}
                            />
                          </div>

                          {/* Preview assembled prompt */}
                          {builtCustomPrompt && (
                            <div style={{ padding: "6px 9px", background: "rgba(var(--et-accent-rgb),0.08)", borderRadius: 6, border: "1px solid rgba(var(--et-accent-rgb),0.15)" }}>
                              <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.25)", marginBottom: 2, fontFamily: "'Noto Sans SC', sans-serif" }}>{t("生成描述预览", "Prompt preview")}</div>
                              <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.55)", lineHeight: 1.5, fontFamily: "'Noto Sans SC', sans-serif" }}>{builtCustomPrompt}</div>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Style tabs — editable raw prompt */
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                          {/* Tip */}
                          <div style={{ padding: "7px 10px", background: "rgba(var(--et-accent-rgb),0.07)", borderRadius: 7, border: "1px solid rgba(var(--et-accent-rgb),0.15)" }}>
                            <div style={{ fontSize: 9, color: "#9b7eff", marginBottom: 3, fontWeight: 700, fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px" }}>{t("提示词小贴士", "Prompt Tips")}</div>
                            <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.38)", lineHeight: 1.6, fontFamily: "'Noto Sans SC', sans-serif" }}>
                              {msg.isVideo
                                ? t(
                                    "AI 已按你的需求生成专业视频方案（运镜 + 叙事节奏 + 声音设计已自动配置）。如需自定义，切到「自定义」标签按引导填写即可。",
                                    "AI prepared a pro video plan (camera motion · pacing · sound auto-configured). To customize, use the Custom tab's guided builder."
                                  )
                                : t(
                                    "AI 已按你的需求生成专业出图方案（构图 + 背景 + 光线 + 画质已自动配置）。如需自定义，切到「自定义」标签按引导填写即可。",
                                    "AI prepared a pro image plan (composition · background · lighting · quality auto-configured). To customize, use the Custom tab's guided builder."
                                  )
                              }
                            </div>
                          </div>
                          {/* What this box shows depends on whether ChatGPT succeeded:
                            *  • SUCCESS (fallbackFlags[i] === false) → show ChatGPT's real returned
                            *    content (editedStyle0/1 for the latest card, msg.prompts[i] for
                            *    history). For a Chinese-input brief that content IS Chinese (promptLang
                            *    follows the input language — see expand-prompt route), so no English
                            *    leaks here.
                            *  • TIMEOUT/FAIL (fallbackFlags[i] !== false, default true) → the backend
                            *    prompt is the English fallback template, so we DON'T show it — render
                            *    the Chinese buildCnPromptDisplay summary instead.
                            * Read-only by design: fine-tuning happens via the 自定义 tab. */}
                          {(() => {
                            const styleIdx: 0 | 1 = promptTab === 0 ? 0 : 1;
                            const fellBack = msg.fallbackFlags?.[styleIdx] ?? true;
                            const text = fellBack
                              ? buildCnPromptDisplay({
                                  brief: msg.brief ?? lastUserTextRef.current ?? "",
                                  context: msg.context,
                                  isVideo: msg.isVideo,
                                  styleIndex: styleIdx,
                                })
                              : (isLatest
                                  ? (styleIdx === 0 ? editedStyle0 : editedStyle1)
                                  : msg.prompts[styleIdx]);
                            return (
                              <div
                                style={{
                                  width: "100%", boxSizing: "border-box",
                                  background: "rgba(0,0,0,0.25)", border: "1px solid rgba(var(--et-accent-rgb),0.2)",
                                  borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.8)", fontSize: 11,
                                  padding: "9px 10px", fontFamily: "'Noto Sans SC', sans-serif",
                                  lineHeight: 1.7, whiteSpace: "pre-wrap",
                                }}
                              >
                                {text}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>

                    {/* Save as example + Generate buttons */}
                    {isLatest && (
                      <div style={{ padding: "0 14px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                        {/* Save to knowledge base */}
                        {promptTab !== 2 && chosenPrompt && (
                          <button
                            onClick={async () => {
                              try {
                                const platform = wf.platform ?? "";
                                const res = await fetch("/api/knowledge-base", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ platform, promptText: chosenPrompt }),
                                });
                                const d = await res.json();
                                if (d.success) alert(t(`已保存到知识库（${platform || "通用"}，共${d.total}条）`, `Saved to knowledge base (${platform || "general"}, ${d.total} total)`));
                                else alert(t("保存失败：", "Save failed: ") + d.error);
                              } catch { alert(t("保存失败，请重试", "Save failed, please retry")); }
                            }}
                            style={{
                              width: "100%", padding: "7px 0",
                              background: "rgba(var(--et-ink-rgb),0.04)",
                              border: "1px solid rgba(var(--et-ink-rgb),0.1)",
                              borderRadius: 9, color: "rgba(var(--et-ink-rgb),0.55)",
                              fontSize: 12, cursor: "pointer",
                              fontFamily: "'Noto Sans SC', sans-serif",
                            }}
                          >
                            {t("保存为示例（训练知识库）", "Save as example (train knowledge base)")}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            // Stamp THIS card's chosen style so its collapsed strip shows the style
                            // the user actually used here, and so the card auto-collapses after
                            // generating (isCollapsed keys off chosenStyle).
                            setMessages((prev) => prev.map((mm, idx) =>
                              idx === i && mm.type === "prompt-select" ? { ...mm, chosenStyle: promptTab } : mm));
                            // Route to detail-page on the CURRENT deliverable, not just the card's
                            // stale isDetail snapshot. The card's isDetail is fixed at creation time
                            // (wf.deliverable === "详情图" then); if the user switched deliverables
                            // after this card was made, that flag is stale. The live wf.deliverable is
                            // authoritative and can FORCE detail-page on — guaranteeing 详情图 never
                            // mis-routes to the single-image /api/generate-stream path.
                            // Tmall/Taobao: 产品主图 → 5-image set, 详情图 → 10-module set; else generic.
                            const routeTaobaoMain = isSupportedPlatform(wf.platform) && wf.deliverable === "产品主图" && !msg.isVideo;
                            const routeTaobaoDetail = isSupportedPlatform(wf.platform) && wf.deliverable === "详情图";
                            const routeDetail = wf.deliverable === "详情图" || !!msg.isDetail;
                            console.log("[gen-route]", {
                              currentDeliverable: wf.deliverable,
                              platform: wf.platform,
                              msgIsDetail: msg.isDetail,
                              decision: routeTaobaoMain ? "taobao-main-5set" : routeTaobaoDetail ? "taobao-detail-10mod" : routeDetail ? "detail-page" : "single-image",
                            });
                            if (routeTaobaoMain) handleGenerateDetailPage(resolveTaobaoProduct(lastUserTextRef.current || chosenPrompt), { platformMode: "main" });
                            else if (routeTaobaoDetail) handleGenerateDetailPage(resolveTaobaoProduct(lastUserTextRef.current || chosenPrompt), { platformMode: "detail" });
                            else if (routeDetail) handleGenerateDetailPage(lastUserTextRef.current || chosenPrompt);
                            else handleGenerateWithPrompt(chosenPrompt, msg.isVideo, msg.context, msg.ratio, promptTab === 2);
                          }}
                          disabled={isGenerating || !customIsReady}
                          style={{
                            width: "100%", padding: "10px 0",
                            background: isGenerating ? "rgba(var(--et-accent-rgb),0.2)" : "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                            border: "none", borderRadius: 9,
                            color: "#fff", fontSize: 13, fontWeight: 700,
                            cursor: isGenerating || !customIsReady ? "not-allowed" : "pointer",
                            fontFamily: "'Noto Sans SC', sans-serif",
                            boxShadow: isGenerating || !customIsReady ? "none" : "0 2px 16px rgba(var(--et-accent-rgb),0.35)",
                            transition: "all 0.15s ease",
                            opacity: !customIsReady ? 0.5 : 1,
                          }}
                        >
                          {isGenerating
                            ? t("生成中...", "Generating...")
                            : (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                <span>{promptTab === 2 ? t("用我的方案生成", "Generate with my style") : t(`用${tabLabels[promptTab]}生成`, `Generate with ${tabLabels[promptTab]}`)}</span>
                                {!msg.isVideo && (
                                  <span style={{ fontSize: 10, opacity: 0.85, background: "rgba(255,255,255,0.18)", padding: "1px 6px", borderRadius: 999 }}>
                                    {displayCost}{t("算力", " cr")}
                                  </span>
                                )}
                              </span>
                            )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            if (msg.type === "result") {
              const batchSelectedUrl = msg.images.find((u) => u === selectedImage) ?? msg.images[0];
              return (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.18)", marginBottom: 4, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {msg.context}
                  </div>
                  <div
                    style={{
                      background: "rgba(var(--et-ink-rgb),0.03)",
                      borderRadius: "2px 12px 12px 12px",
                      overflow: "hidden",
                      maxWidth: 290,
                      border: "1px solid rgba(var(--et-ink-rgb),0.06)",
                    }}
                  >
                    {msg.images.length === 1 ? (
                      <img
                        src={msg.images[0]}
                        alt="generated"
                        style={{ width: "100%", display: "block", cursor: "pointer" }}
                        onClick={() => { if (isMobile) { setMobileModalImage(msg.images[0]); } else { setSelectedImage(msg.images[0]); setSelectedVideo(null); addImageToCanvas(msg.images[0], msg.prompt); } }}
                      />
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 2, padding: 2 }}>
                        {msg.images.map((url, j) => (
                          <img
                            key={j}
                            src={url}
                            alt={`result ${j + 1}`}
                            style={{
                              width: "100%",
                              aspectRatio: "1",
                              objectFit: "cover",
                              display: "block",
                              cursor: "pointer",
                              borderRadius: 3,
                              border: selectedImage === url ? "2px solid var(--et-accent)" : "2px solid transparent",
                            }}
                            onClick={() => { if (isMobile) { setMobileModalImage(url); } else { setSelectedImage(url); setSelectedVideo(null); addImageToCanvas(url, msg.prompt); } }}
                          />
                        ))}
                      </div>
                    )}
                    {/* Result actions: 继续编辑 (Phase 0 image-to-image iterate) + 直接生成视频.
                        继续编辑 parks batchSelectedUrl as the edit source for the next
                        prompt — works on desktop AND mobile (no canvas needed). */}
                    <div style={{ display: "flex", borderTop: "1px solid rgba(var(--et-accent-rgb),0.2)" }}>
                      <button
                        onClick={() => startEditFromResult(batchSelectedUrl)}
                        disabled={isGenerating}
                        style={{
                          flex: 1,
                          padding: "7px 0",
                          background: editSourceUrl === batchSelectedUrl ? "rgba(var(--et-accent-rgb),0.28)" : "rgba(var(--et-accent-rgb),0.08)",
                          border: "none",
                          borderRight: "1px solid rgba(var(--et-accent-rgb),0.18)",
                          color: isGenerating ? "rgba(196,181,255,0.4)" : "#c4b5ff",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: isGenerating ? "not-allowed" : "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          fontFamily: "'Noto Sans SC', sans-serif",
                        }}
                      >
                        <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                        {editSourceUrl === batchSelectedUrl ? t("正在编辑这张", "Editing") : t("继续编辑", "Edit")}
                      </button>
                      <button
                        onClick={() => handleMakeVideo(batchSelectedUrl)}
                        disabled={isGenerating}
                        style={{
                          flex: 1,
                          padding: "7px 0",
                          background: isGenerating ? "rgba(var(--et-accent-rgb),0.1)" : "rgba(var(--et-accent-rgb),0.15)",
                          border: "none",
                          color: isGenerating ? "rgba(196,181,255,0.4)" : "#c4b5ff",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: isGenerating ? "not-allowed" : "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          fontFamily: "'Noto Sans SC', sans-serif",
                        }}
                      >
                        <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" />
                        </svg>
                        {isGenerating ? t("生成中...", "Generating...") : t("直接生成视频", "Make Video")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            if (msg.type === "video") {
              return (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.18)", marginBottom: 4, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {msg.context}
                  </div>
                  <div
                    style={{
                      background: "#0a0a17",
                      borderRadius: "2px 12px 12px 12px",
                      overflow: "hidden",
                      maxWidth: 290,
                      minHeight: 180,
                      border: "1px solid rgba(var(--et-ink-rgb),0.06)",
                      cursor: msg.videoUrl ? "pointer" : "default",
                      position: "relative",
                    }}
                    onClick={() => {
                      if (!msg.videoUrl) return;
                      if (isMobile) { setMobileModalVideo(msg.videoUrl); }
                      else { setSelectedVideo(msg.videoUrl); setSelectedImage(null); }
                    }}
                  >
                    {msg.videoUrl ? (
                      <video
                        src={msg.videoUrl}
                        style={{ width: "100%", display: "block", background: "#0a0a17" }}
                        controls
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) => {
                          console.log("[video] metadata loaded:", {
                            src: e.currentTarget.src.slice(0, 100),
                            duration: e.currentTarget.duration,
                            width: e.currentTarget.videoWidth,
                            height: e.currentTarget.videoHeight,
                          });
                        }}
                        onError={(e) => {
                          const v = e.currentTarget;
                          console.error("[video] failed to load", {
                            src: v.src,
                            networkState: v.networkState,
                            readyState: v.readyState,
                            error: v.error && {
                              code: v.error.code,
                              message: v.error.message,
                            },
                          });
                        }}
                      />
                    ) : (
                      <div style={{ padding: 16, color: "rgba(var(--et-ink-rgb),0.5)", fontSize: 12, fontFamily: "'Noto Sans SC', sans-serif" }}>
                        视频生成完成，但未返回 URL
                      </div>
                    )}
                  </div>
                  {msg.videoUrl && (
                    <a
                      href={msg.videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: "inline-block",
                        marginTop: 4,
                        fontSize: 9,
                        color: "rgba(var(--et-accent-rgb),0.6)",
                        textDecoration: "none",
                        fontFamily: "'Noto Sans SC', sans-serif",
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      在新窗口打开 ↗
                    </a>
                  )}
                </div>
              );
            }

            if (msg.type === "detail-sections") {
              return (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.18)", marginBottom: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {t(msg.label ?? "详情图", enLabel(msg.label ?? "详情图"))} · {msg.sections.length} {t("张", "images")}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4, maxWidth: 290 }}>
                    {msg.sections.map((s, si) => (
                      <div
                        key={si}
                        style={{ cursor: "pointer", borderRadius: 4, overflow: "hidden", border: "1px solid rgba(var(--et-ink-rgb),0.06)" }}
                        onClick={() => {
                          setDetailSections(msg.sections);
                          setDetailProductName(msg.productName);
                          setSelectedImage(null);
                          setSelectedVideo(null);
                        }}
                      >
                        <img src={s.url} alt={s.title} style={{ width: "100%", display: "block", aspectRatio: "2/3", objectFit: "cover" }} />
                        <div style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.4)", textAlign: "center", padding: "2px 0", background: "rgba(0,0,0,0.4)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          {lang === "en" ? enLabel(s.title) : s.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (msg.type === "error") {
              return (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      background: "rgba(255,60,60,0.06)",
                      border: "1px solid rgba(255,80,80,0.12)",
                      borderRadius: "2px 10px 10px 10px",
                      padding: "10px 12px",
                      maxWidth: 268,
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    <div style={{ fontSize: 12, color: "rgba(255,120,120,0.9)", fontWeight: 600, marginBottom: 3 }}>{t("生成未成功", "Generation failed")}</div>
                    <div style={{ fontSize: 11, color: "rgba(255,150,150,0.6)", lineHeight: 1.5 }}>{msg.text}</div>
                  </div>
                </div>
              );
            }

            if (msg.type === "assistant") {
              // 意图闸命中"闲聊/提问" → 助手以左对齐文字气泡作答（无图、不扣算力）。
              return (
                <div key={i} style={{ display: "flex", justifyContent: "flex-start", marginBottom: 12 }}>
                  <div
                    style={{
                      background: "var(--et-surface)",
                      border: "1px solid rgba(var(--et-ink-rgb),0.06)",
                      color: "rgba(var(--et-ink-rgb),0.92)",
                      padding: "10px 13px",
                      borderRadius: "2px 16px 16px 16px",
                      fontSize: 13,
                      fontWeight: 300,
                      maxWidth: 290,
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                      fontFamily: "'Noto Sans SC', sans-serif",
                    }}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            }
            return null;
          })}

          <div ref={messagesEndRef} />
        </div>

        {/* ════════ CREATIVE CONSOLE ════════ */}
        <div
          style={{
            borderTop: "1px solid rgba(var(--et-ink-rgb),0.06)",
            flexShrink: 0,
            position: "relative",
          }}
        >
          {/* ── Params panel ── */}
          {showParams && (
            <div
              style={{
                position: "absolute",
                bottom: "100%",
                left: 0,
                right: 0,
                background: "var(--et-surface)",
                borderTop: "1px solid rgba(var(--et-ink-rgb),0.07)",
                padding: "14px 16px",
                zIndex: 200,
                boxShadow: mode === "light" ? "0 -12px 40px rgba(20,21,26,0.12)" : "0 -12px 40px rgba(0,0,0,0.6)",
                // 面板 bottom:100% 向上长,72vh 会超过组合框上方的可用空间、顶部冒出视口外滚不到。
                // 给底部组合框区留约 320px,面板就始终落在视口内、内部正常滚动。
                maxHeight: "calc(100vh - 320px)",
                overflowY: "auto",
                overscrollBehavior: "contain",
              }}
            >
              {/* IMAGE MODE: 受众 / 情绪 / 风格 — moved here from the pill row */}
              {!orchestration.isVideoMode && settingsTagGroups.map((grp) => (
                <div key={grp.label} style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {grp.label}
                  </div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    {grp.opts.map((o) => {
                      const sel = grp.val === o.value;
                      return (
                        <button
                          key={o.value}
                          onClick={() => grp.set(sel ? null : o.value)}
                          style={{
                            padding: "5px 10px",
                            background: sel ? "rgba(var(--et-accent-rgb),0.22)" : "rgba(var(--et-ink-rgb),0.04)",
                            border: `1px solid ${sel ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                            borderRadius: 8,
                            color: sel ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)",
                            cursor: "pointer",
                            fontSize: 12,
                            fontFamily: "'Noto Sans SC', sans-serif",
                          }}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* IMAGE MODE: 电商类型 + 电商平台 — image users pick market + platform too
                  (drives market rules + platform aesthetics into the prompt). */}
              {!orchestration.isVideoMode && renderEcomTypeAndPlatform()}


              {/* 生成张数 — hidden for 详情图: its section count is fixed server-side by
                  ecomType (8 国内 / 6 国际) and never reads numImages, so the knob is a
                  no-op there. Also hidden for 产品单图 (always 1). */}
              {!orchestration.isVideoMode && wf.deliverable !== "产品单图" && wf.deliverable !== "详情图" && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    生成张数
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        onClick={() => wf.setNumImages(n)}
                        style={{
                          width: 38,
                          height: 38,
                          background: wf.numImages === n ? "rgba(var(--et-accent-rgb),0.22)" : "rgba(var(--et-ink-rgb),0.04)",
                          border: `1px solid ${wf.numImages === n ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                          borderRadius: 8,
                          color: wf.numImages === n ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)",
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}


              {/* IMAGE MODE: 画质 is now a pill in the control bar (see pill row). */}

              {/* VIDEO MODE: full settings panel */}
              {orchestration.isVideoMode && (
                <>
                  {/* 视频模板 — 常规生成 vs 数字人主播宣传片(后者进入专属向导,避免把多步输入塞进通用面板)。 */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>视频模板</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ padding: "5px 12px", background: "rgba(var(--et-accent-rgb),0.2)", border: "1px solid rgba(var(--et-accent-rgb),0.6)", borderRadius: 8, color: "#c4b5ff", fontSize: 12, fontFamily: "'Noto Sans SC', sans-serif" }}>常规视频</span>
                      <Link href="/agent/hotel-promo" style={{ textDecoration: "none" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 12px", background: "rgba(var(--et-ink-rgb),0.04)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.55)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          {t("数字人主播宣传片", "AI-host promo")} <span style={{ fontSize: 10, opacity: 0.7 }}>→</span>
                        </span>
                      </Link>
                    </div>
                  </div>

                  {/* 视频类型 */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>视频类型</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {([
                        { value: "main",  label: "主图视频" },
                        { value: "grass", label: "种草视频" },
                        { value: "brand", label: "品牌宣传" },
                      ] as const).map((opt) => (
                        <button key={opt.value} onClick={() => { const m = { main: "主图视频", grass: "种草视频", brand: "品牌宣传" } as const; wf.setDeliverable(m[opt.value]); }} style={{ padding: "5px 12px", background: videoType === opt.value ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)", border: `1px solid ${videoType === opt.value ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`, borderRadius: 8, color: videoType === opt.value ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 模型 */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>模型</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {([
                        { value: "seeddance", label: "AIVO Video 2.0 Pro" },
                        { value: "veo3",      label: "Google Veo 3.1 ✦" },
                      ] as const).map((v) => (
                        <button key={v.value} onClick={() => wf.setVideoModel(v.value)} style={{ padding: "5px 14px", background: wf.videoModel === v.value ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)", border: `1px solid ${wf.videoModel === v.value ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`, borderRadius: 8, color: wf.videoModel === v.value ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>
                          {v.label}
                        </button>
                      ))}
                    </div>
                    {/* Recommend Veo 3 when product image is uploaded and SeedDance is selected */}
                    {uploadedImageUrl && wf.videoModel === "seeddance" && (
                      <div
                        onClick={() => wf.setVideoModel("veo3")}
                        style={{ marginTop: 8, padding: "7px 10px", background: "rgba(var(--et-accent-rgb),0.12)", border: "1px solid rgba(var(--et-accent-rgb),0.35)", borderRadius: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 7 }}
                      >
                        <span style={{ fontSize: 14 }}>✦</span>
                        <span style={{ fontSize: 11, color: "#c4b5ff", fontFamily: "'Noto Sans SC', sans-serif", lineHeight: 1.4 }}>
                          已上传产品图 — 推荐切换至 <strong>Google Veo 3.1</strong>，可精准还原产品外观
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 电商类型 + 电商平台 (shared with image mode) */}
                  {renderEcomTypeAndPlatform()}

                  {/* 出镜方式 — 真人口播带货 / 真人场景 / 数字人 / 纯产品(驱动分镜编剧) */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                      出镜方式
                    </div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      <button
                        key="_auto"
                        onClick={() => wf.setPresenter(null)}
                        title={t("跟随平台/题材默认", "Follow platform default")}
                        style={{
                          padding: "5px 11px", borderRadius: 7, fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                          background: !wf.presenter ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                          border: `1px solid ${!wf.presenter ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                          color: !wf.presenter ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)", transition: "all 0.12s",
                        }}
                      >
                        {t("自动", "Auto")}
                      </button>
                      {PRESENTER_MODES_UI.map(({ mode, label, hint }) => {
                        const sel = wf.presenter === mode;
                        return (
                          <button
                            key={mode}
                            onClick={() => wf.setPresenter(mode)}
                            title={hint}
                            style={{
                              padding: "5px 11px", borderRadius: 7, fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                              background: sel ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                              border: `1px solid ${sel ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                              color: sel ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)", transition: "all 0.12s",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.25)", marginTop: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>
                      {wf.presenter
                        ? t(`已选:${PRESENTER_LABELS[wf.presenter]}`, `Selected: ${PRESENTER_LABELS[wf.presenter]}`)
                        : t(`自动:${wf.platform || "未选平台"} → ${PRESENTER_LABELS[defaultPresenter(wf.platform || undefined)]}`, `Auto: ${wf.platform || "no platform"} → ${PRESENTER_LABELS[defaultPresenter(wf.platform || undefined)]}`)}
                    </div>
                  </div>

                  {/* 语言 is now a pill in the control bar (see pill row). */}

                  {/* 视频时长 is now a pill in the control bar (see pill row). */}

                  {/* Seedance 风格技能 — only for SeedDance */}
                  {wf.videoModel === "seeddance" && (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                        风格技能
                      </div>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        <button
                          key="_none"
                          onClick={() => wf.setSeedanceSkill(null)}
                          style={{
                            padding: "5px 11px", borderRadius: 7, fontSize: 11, cursor: "pointer",
                            fontFamily: "'Noto Sans SC', sans-serif",
                            background: !wf.seedanceSkill ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                            border: `1px solid ${!wf.seedanceSkill ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                            color: !wf.seedanceSkill ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)",
                            transition: "all 0.12s",
                          }}
                        >
                          默认
                        </button>
                        {SEEDANCE_SKILLS.map((skill) => {
                          const isSelected = wf.seedanceSkill === skill.id;
                          return (
                            <button
                              key={skill.id}
                              onClick={() => wf.setSeedanceSkill(skill.id)}
                              title={skill.label}
                              style={{
                                padding: "5px 11px", borderRadius: 7, fontSize: 11, cursor: "pointer",
                                fontFamily: "'Noto Sans SC', sans-serif",
                                background: isSelected ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                                border: `1px solid ${isSelected ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                                color: isSelected ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)",
                                transition: "all 0.12s",
                              }}
                            >
                              {skill.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      {wf.seedanceSkill && (
                        <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.25)", marginTop: 6, fontFamily: "'Noto Sans SC', sans-serif" }}>
                          已选：{getSkillById(wf.seedanceSkill)?.label} · 将注入专业的镜头、光影、节奏方案
                        </div>
                      )}
                    </div>
                  )}

                  {/* 生成方式 */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>生成方式</div>
                    <div style={{ display: "flex", background: "rgba(var(--et-ink-rgb),0.04)", borderRadius: 9, padding: 3, gap: 2 }}>
                      <button onClick={() => setGenerationMethod("full")} style={{ flex: 1, padding: "6px 0", border: generationMethod === "full" ? "1px solid rgba(var(--et-accent-rgb),0.35)" : "1px solid transparent", borderRadius: 7, background: generationMethod === "full" ? "#1c1830" : "transparent", color: generationMethod === "full" ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.32)", fontSize: 12, fontWeight: generationMethod === "full" ? 600 : 400, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>
                        全能参考
                      </button>
                      <button disabled style={{ flex: 1, padding: "6px 0", border: "1px solid transparent", borderRadius: 7, background: "transparent", color: "rgba(var(--et-ink-rgb),0.18)", fontSize: 11, cursor: "not-allowed", fontFamily: "'Noto Sans SC', sans-serif", display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                        <span>首尾帧</span>
                        <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.22)" }}>即将上线</span>
                      </button>
                    </div>
                  </div>

                  {/* 分辨率 is now a pill in the control bar (see pill row). */}

                  {/* CTA文字 overlay */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                      CTA文字
                      {wf.videoModel === "veo3" && <span style={{ color: "rgba(var(--et-ink-rgb),0.25)", fontWeight: 400, marginLeft: 6 }}>· Veo 3自动生成字幕</span>}
                    </div>
                    <input
                      type="text"
                      value={ctaText}
                      onChange={(e) => setCtaText(e.target.value)}
                      placeholder={wf.videoModel === "veo3" ? "可选：追加CTA叠加文字" : "AI将自动生成，可编辑（如：立即购买）"}
                      style={{ width: "100%", padding: "8px 12px", background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.8)", fontSize: 12, fontFamily: "'Noto Sans SC', sans-serif", boxSizing: "border-box", outline: "none" }}
                    />
                  </div>
                </>
              )}

              {/* Ratio (both modes) */}
              <div>
                <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.42)", fontWeight: 600, marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                  画面比例
                  {wf.ratio === "智能比例" && (
                    <span style={{ color: "var(--et-accent-soft)", marginLeft: 6, fontWeight: 400 }}>
                      智能 → {orchestration.effectiveRatio}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {RATIOS.map((r) => {
                    const active = wf.ratio === r.key;
                    // Visual shape for each ratio: [width, height] in px
                    const shapes: Record<string, [number, number]> = {
                      "智能比例": [12, 12], "1:1": [12, 12], "4:3": [14, 10],
                      "3:4": [10, 14], "16:9": [16, 9], "9:16": [9, 16], "21:9": [18, 8],
                    };
                    const [sw, sh] = shapes[r.key] ?? [12, 12];
                    return (
                      <button
                        key={r.key}
                        onClick={() => wf.setRatio(r.key)}
                        style={{
                          padding: "5px 10px",
                          background: active ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                          border: `1px solid ${active ? "rgba(var(--et-accent-rgb),0.6)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                          borderRadius: 7,
                          color: active ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.38)",
                          fontSize: 11,
                          cursor: "pointer",
                          fontFamily: "'Noto Sans SC', sans-serif",
                          display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                        }}
                      >
                        <div style={{
                          width: sw, height: sh,
                          border: `1.5px solid ${active ? "var(--et-accent-soft)" : "rgba(var(--et-ink-rgb),0.3)"}`,
                          borderRadius: 1,
                          display: r.key === "智能比例" ? "none" : "block",
                        }} />
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ── Console card ── */}
          <div style={{ padding: "10px 12px 10px" }} onClick={() => setOpenDropdown(null)}>
            <div
              style={{
                background: mode === "light" ? "var(--et-surface)" : "rgb(17,17,27)",
                borderRadius: 14,
                border: mode === "light" ? "1px solid var(--et-border)" : "1px solid rgba(var(--et-ink-rgb),0.07)",
                overflow: "visible",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* ── Engine switch (top-level, always visible) ── */}
              <div style={{ padding: "10px 12px 8px" }}>
                <div
                  style={{
                    display: "flex",
                    background: "rgba(var(--et-ink-rgb),0.04)",
                    borderRadius: 9,
                    padding: 3,
                    gap: 2,
                  }}
                >
                  {(["图片生成", "视频生成", "智能体模式"] as const).map((e) => {
                    const engineLabel: Record<string, string> = { "图片生成": t("图片生成", "Images"), "视频生成": t("视频生成", "Videos"), "智能体模式": t("智能体模式", "Agent") };
                    const isAgentTab = e === "智能体模式";
                    const active = isAgentTab ? agentMode : (!agentMode && wf.engine === e);
                    const onTab = () => {
                      if (isAgentTab) { setAgentMode(true); setAgentOpen(true); }
                      else { setAgentMode(false); wf.setEngine(e as Engine); }
                    };
                    return (
                      <button
                        key={e}
                        onClick={onTab}
                        style={{
                          flex: 1,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: isMobile ? 3 : 6,
                          padding: "7px 0",
                          border: active
                            ? "1px solid rgba(var(--et-accent-rgb),0.35)"
                            : "1px solid transparent",
                          borderRadius: 7,
                          background: active ? (mode === "light" ? "rgba(var(--et-accent-rgb),0.12)" : "#1c1830") : "transparent",
                          color: active ? (mode === "light" ? tokens.accentSoft : "#c4b5ff") : "rgba(var(--et-ink-rgb),0.32)",
                          fontSize: isMobile ? 11 : 12,
                          fontWeight: active ? 600 : 400,
                          cursor: "pointer",
                          fontFamily: "'Noto Sans SC', sans-serif",
                          transition: "all 0.15s ease",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                        }}
                      >
                        {e === "图片生成" ? (
                          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <path d="M21 15l-5-5L5 21" />
                          </svg>
                        ) : e === "视频生成" ? (
                          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <polygon points="23 7 16 12 23 17 23 7" />
                            <rect x="1" y="5" width="15" height="14" rx="2" />
                          </svg>
                        ) : (
                          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                        {engineLabel[e]}
                        {e === "视频生成" && (
                          <span style={{ fontSize: 9, background: "#E8132C", color: "#fff", padding: "1px 5px", borderRadius: 4, fontWeight: 700, marginLeft: 2 }}>
                            New
                          </span>
                        )}
                        {isAgentTab && (
                          <span style={{ fontSize: 9, background: "var(--et-accent)", color: "#fff", padding: "1px 5px", borderRadius: 4, fontWeight: 700, marginLeft: 2 }}>
                            beta
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── "正在编辑这张图" chip (Phase 0) — shows the parked generated image the
                  next prompt will edit. Hidden when an explicit upload overrides it
                  (the upload wins as the edit source). ✕ clears the parked source. */}
              {editSourceUrl && !uploadedImageUrl && (
                <div style={{ padding: "6px 12px 0", display: "flex", alignItems: "center" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "4px 6px 4px 4px", background: "rgba(var(--et-accent-rgb),0.12)", border: "1px solid rgba(var(--et-accent-rgb),0.4)", borderRadius: 999, maxWidth: "100%" }}>
                    <img src={editSourceUrl} alt="编辑源" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: "1px solid rgba(var(--et-ink-rgb),0.15)" }} />
                    <span style={{ fontSize: 11, color: "#c4b5ff", fontWeight: 600, fontFamily: "'Noto Sans SC', sans-serif", whiteSpace: "nowrap" }}>
                      {t("正在编辑这张图", "Editing this image")}
                    </span>
                    <button
                      onClick={() => setEditSourceUrl(null)}
                      title={t("取消编辑这张图", "Cancel edit")}
                      style={{ width: 18, height: 18, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(var(--et-ink-rgb),0.08)", border: "none", borderRadius: "50%", color: "rgba(var(--et-ink-rgb),0.6)", cursor: "pointer", padding: 0 }}
                    >
                      <svg width="9" height="9" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}

              {/* ── Multi-modal mode badge ── */}
              {uploadedFiles.length > 0 && (
                <div style={{ padding: "4px 12px 0", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {orchestration.isVideoMode ? (
                    <>
                      <span style={{ fontSize: 9, padding: "2px 7px", background: "rgba(var(--et-accent-rgb),0.2)", border: "1px solid rgba(var(--et-accent-rgb),0.4)", borderRadius: 999, color: "#b8a8ff", fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px" }}>
                        {videoRoute.label}
                      </span>
                      <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                        {videoRoute.kind === "lipsync" ? "视频 + 音频，自动对口型"
                          : videoRoute.kind === "talkingAvatar" ? "图片 + 音频，生成口播数字人"
                          : videoRoute.kind === "firstLastFrame" ? "多张图片，首尾帧运镜成片"
                          : "将基于素材生成商业视频"}
                      </span>
                    </>
                  ) : uploadedImageUrl && !isUploading ? (
                    <>
                      <span style={{ fontSize: 9, padding: "2px 7px", background: "rgba(var(--et-accent-rgb),0.2)", border: "1px solid rgba(var(--et-accent-rgb),0.4)", borderRadius: 999, color: "#b8a8ff", fontFamily: "'Noto Sans SC', sans-serif", letterSpacing: "0.3px" }}>
                        图生图模式
                      </span>
                      <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                        已上传参考图，将基于原图生成新效果
                      </span>
                    </>
                  ) : null}
                </div>
              )}

              {/* ── Upload tray (thumbnails + per-item remove + counter) ── */}
              <UploadTray files={uploadedFiles} onRemove={removeUploadedFile} />

              {/* ── Upload entry + Prompt ── */}
              <div
                style={{
                  padding: "4px 12px 8px",
                  display: "flex",
                  gap: 8,
                  alignItems: "flex-start",
                  borderTop: uploadedFiles.length ? "none" : "1px solid rgba(var(--et-ink-rgb),0.04)",
                }}
              >
                {/* Upload entry — opens the multi-file picker */}
                <label
                  htmlFor="composer-media-upload"
                  title={orchestration.isVideoMode ? "上传图片 / 音频 / 视频（图片≤7·视频≤3·音频≤1）" : "上传图片（≤7张）"}
                  style={{
                    width: 36,
                    height: 50,
                    flexShrink: 0,
                    background: "rgba(var(--et-ink-rgb),0.05)",
                    border: "1px dashed rgba(var(--et-ink-rgb),0.13)",
                    borderRadius: 8,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                    color: "rgba(var(--et-ink-rgb),0.25)",
                    position: "relative",
                  }}
                >
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span style={{ fontSize: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {orchestration.isVideoMode ? t("素材", "Media") : t("图片", "Image")}
                  </span>
                </label>

                <div
                  ref={promptRef}
                  data-tour="composer"
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder={
                    editSourceUrl && !uploadedImageUrl
                      ? t("描述想怎么改，例如：换个角度 / 背景换成原木桌面", "Describe the edit, e.g. different angle / wood background")
                      : uploadedImageUrl
                      ? t("描述你想要的风格、背景或效果", "Describe the style, background or effect you want")
                      : orchestration.isVideoMode
                      ? t("描述视频场景，或将图片拖放到此处", "Describe the video scene, or drag an image here")
                      : t("描述产品，或将图片拖放到此处", "Describe your product, or drag an image here")
                  }
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={handleDrop}
                  onPaste={(e) => {
                    e.preventDefault();
                    const text = e.clipboardData?.getData("text/plain") ?? "";
                    // Insert plain text at cursor — strips invisible rich-text styling from source
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0) {
                      const range = sel.getRangeAt(0);
                      range.deleteContents();
                      range.insertNode(document.createTextNode(text));
                      // Move cursor to end of pasted text
                      range.collapse(false);
                      sel.removeAllRanges();
                      sel.addRange(range);
                    }
                  }}
                  style={{
                    flex: 1,
                    minHeight: 46,
                    maxHeight: 120,
                    outline: "none",
                    // Composer sits on a white card in light mode — white typed
                    // text would be invisible. Use near-black ink there.
                    color: mode === "light" ? "var(--et-text)" : "#fff",
                    fontSize: 13,
                    lineHeight: 1.55,
                    fontFamily: "'Noto Sans SC', sans-serif",
                    wordBreak: "break-word",
                    overflowY: "auto",
                    paddingTop: 2,
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleGenerate();
                    }
                  }}
                  onInput={() => { const txt = promptRef.current?.textContent ?? ""; setHasInputText(!!txt.trim()); setInputLang(detectTemplateLang(txt)); }}
                  onFocus={() => { setInputFocused(true); const txt = promptRef.current?.textContent ?? ""; setHasInputText(!!txt.trim()); setInputLang(detectTemplateLang(txt)); }}
                  onBlur={(e) => {
                    // Delay to allow button clicks to register before hiding
                    setTimeout(() => setInputFocused(false), 200);
                  }}
                />
              </div>

              {/* ── AI 优化 toggle + AI 重写 ── */}
              <div
                style={{
                  padding: "0px 12px 4px",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <button
                  onClick={() => setUseAIOptimization(!useAIOptimization)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    background: useAIOptimization ? "rgba(var(--et-accent-rgb),0.15)" : "rgba(var(--et-ink-rgb),0.04)",
                    border: `1px solid ${useAIOptimization ? "rgba(var(--et-accent-rgb),0.35)" : "rgba(var(--et-ink-rgb),0.1)"}`,
                    borderRadius: 7,
                    padding: "4px 9px",
                    cursor: "pointer",
                    fontSize: 10,
                    fontFamily: "'Noto Sans SC', sans-serif",
                    color: useAIOptimization ? (mode === "light" ? tokens.accentSoft : "#c4b5ff") : "rgba(var(--et-ink-rgb),0.35)",
                    transition: "all 0.12s",
                  }}
                >
                  <span style={{
                    width: 7, height: 7, borderRadius: "50%",
                    background: useAIOptimization ? "var(--et-accent)" : "rgba(var(--et-ink-rgb),0.2)",
                    transition: "all 0.12s",
                  }} />
                  {t("AI 优化", "AI Enhance")}
                </button>

                {/* 深入思考 — multi-step reasoning in expand-prompt. Only meaningful
                    on the AI-优化 path, and image-only (video has its own pipeline). */}
                {useAIOptimization && !orchestration.isVideoMode && !agentMode && (
                  <button
                    onClick={() => setDeepThink((v) => !v)}
                    title={t("深入思考：多步推理打磨提示词，更强但多花几秒", "Deep Think: multi-step reasoning for stronger prompts (takes a few extra seconds)")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      background: deepThink ? "rgba(var(--et-accent-rgb),0.15)" : "rgba(var(--et-ink-rgb),0.04)",
                      border: `1px solid ${deepThink ? "rgba(var(--et-accent-rgb),0.35)" : "rgba(var(--et-ink-rgb),0.1)"}`,
                      borderRadius: 7,
                      padding: "4px 9px",
                      cursor: "pointer",
                      fontSize: 10,
                      fontFamily: "'Noto Sans SC', sans-serif",
                      color: deepThink ? (mode === "light" ? tokens.accentSoft : "#c4b5ff") : "rgba(var(--et-ink-rgb),0.35)",
                      transition: "all 0.12s",
                    }}
                  >
                    <span style={{
                      width: 7, height: 7, borderRadius: "50%",
                      background: deepThink ? "var(--et-accent)" : "rgba(var(--et-ink-rgb),0.2)",
                      transition: "all 0.12s",
                    }} />
                    {t("深入思考", "Deep Think")}
                  </button>
                )}

                {!useAIOptimization && hasInputText && !agentMode && (
                  <span style={{ fontSize: 9, color: "rgba(var(--et-ink-rgb),0.22)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                    {t("跳过AI优化，直接用原始提示词生成", "Skipping AI enhancement — using your prompt directly")}
                  </span>
                )}
                {(useAIOptimization && hasInputText) && (
                  <button
                    onClick={async () => {
                      const text = promptRef.current?.textContent?.trim();
                      if (!text || aiRewriteLoading) return;
                      setAiRewriteLoading(true);
                      try {
                        const res = await fetch("/api/expand-prompt", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            userInput: text,
                            deliverable: wf.deliverable ?? "",
                            platform: wf.platform ?? "",
                            style: wf.style ?? "",
                            mood: wf.mood ?? "",
                            audience: wf.audience ?? "",
                            ecomType,
                            outputLanguage: outputLangFor(text),
                            imageModel: aliasModel(orchestration.isVideoMode ? (wf.videoModel === "veo3" ? "veo3" : "video") : "gpt-image-2"),
                            hasReferenceImage: !!uploadedImageUrl,
                            imageUrl: uploadedImageUrl,
                            videoDuration: orchestration.isVideoMode ? wf.videoDuration : undefined,
                            ...(orchestration.isVideoMode && wf.seedanceSkill ? { seedanceSkillContext: getSkillById(wf.seedanceSkill)?.promptInject ?? "" } : {}),
                          }),
                        });
                        if (res.ok) {
                          const d = await res.json();
                          if (d.expandedPrompt && promptRef.current) {
                            promptRef.current.textContent = d.expandedPrompt;
                            setHasInputText(true);
                          }
                        }
                      } catch { /* ignore */ }
                      setAiRewriteLoading(false);
                    }}
                    disabled={aiRewriteLoading}
                    style={{
                      background: "rgba(var(--et-accent-rgb),0.12)",
                      border: "1px solid rgba(var(--et-accent-rgb),0.25)",
                      borderRadius: 7,
                      padding: "4px 9px",
                      cursor: aiRewriteLoading ? "not-allowed" : "pointer",
                      fontSize: 10,
                      fontFamily: "'Noto Sans SC', sans-serif",
                      color: mode === "light" ? tokens.accentSoft : "#b8a8ff",
                      opacity: aiRewriteLoading ? 0.5 : 1,
                      transition: "all 0.12s",
                    }}
                  >
                    {aiRewriteLoading ? t("优化中...", "Enhancing...") : t("AI 重写 ✦", "AI Rewrite ✦")}
                  </button>
                )}
              </div>

              {/* ── Dropdown orchestration pills ── */}
              <div
                className="pill-row"
                data-tour="pills"
                style={{
                  padding: "6px 12px 8px",
                  borderTop: "1px solid rgba(var(--et-ink-rgb),0.04)",
                  display: "flex",
                  gap: 5,
                  alignItems: "center",
                  flexWrap: "nowrap",
                }}
              >
                {/* Type — engine-aware */}
                <DropdownPill
                  label={t("类型", "Type")}
                  selectedValue={wf.deliverable}
                  selectedLabel={wf.deliverable ? DELIVERABLE_SHORT[wf.deliverable] : null}
                  options={deliverableOptions}
                  onChange={(v) => wf.setDeliverable(v as Deliverable | null)}
                  isOpen={openDropdown === "type"}
                  onToggle={() => toggleDropdown("type")}
                />

                {/* Platform — also the 引导 ②「选你在哪卖货」锚点(图片模式下电商类型
                    的可见等价物;span 只为给引导一个 bounding box,不改 pill 结构/样式)。 */}
                <span data-tour="ecomtype" style={{ display: "inline-flex", flexShrink: 0 }}>
                  <DropdownPill
                    label={t("平台", "Platform")}
                    selectedValue={wf.platform}
                    options={platformOptions}
                    onChange={(v) => wf.setPlatform(v as Platform | null)}
                    isOpen={openDropdown === "platform"}
                    onToggle={() => toggleDropdown("platform")}
                  />
                </span>

                {/* Image: 语言 · 画质  |  Video: 语言 · 时长 · 分辨率
                    (受众/情绪/风格 moved into the settings panel). */}
                {!orchestration.isVideoMode ? (
                  <>
                    <DropdownPill
                      label={t("语言", "Language")}
                      selectedValue={langChosen ? outputLang : null}
                      options={imageLangOptions}
                      onChange={(v) => {
                        // Clear (v === null) → back to placeholder. Under-the-hood
                        // default is 中文 now (NOT market-derived) — output language
                        // follows the user's input, so this is just a neutral base.
                        setLangChosen(v !== null);
                        setOutputLang(v ?? "中文");
                      }}
                      isOpen={openDropdown === "language"}
                      onToggle={() => toggleDropdown("language")}
                      alignRight
                    />
                    <DropdownPill
                      label={t("画质", "Quality")}
                      selectedValue={qualityChosen ? imageQuality : null}
                      selectedLabel={qualityChosen ? (imageQuality === "low" ? "快速" : imageQuality === "medium" ? "标准" : "精细") : null}
                      options={qualityOptions}
                      onChange={(v) => {
                        setQualityChosen(v !== null);
                        setImageQuality((v as "low" | "medium" | "high") ?? "low");
                      }}
                      isOpen={openDropdown === "quality"}
                      onToggle={() => toggleDropdown("quality")}
                      alignRight
                    />
                  </>
                ) : (
                  <>
                    <DropdownPill
                      label="语言"
                      selectedValue={videoLangChosen ? videoLang : null}
                      options={videoLangOptions}
                      onChange={(v) => {
                        setVideoLangChosen(v !== null);
                        const val = v ?? "中文";
                        setVideoLang(val);
                      }}
                      isOpen={openDropdown === "language"}
                      onToggle={() => toggleDropdown("language")}
                    />
                    <DropdownPill
                      label="时长"
                      selectedValue={String(wf.videoDuration)}
                      selectedLabel={`${wf.videoDuration}秒`}
                      options={durationOptions}
                      onChange={(v) => wf.setVideoDuration(Number(v))}
                      isOpen={openDropdown === "duration"}
                      onToggle={() => toggleDropdown("duration")}
                      alignRight
                    />
                    <DropdownPill
                      label="分辨率"
                      selectedValue={resolutionChosen ? resolution : null}
                      options={resolutionOptions}
                      onChange={(v) => {
                        setResolutionChosen(v !== null);
                        setResolution(v ?? "480P");
                      }}
                      isOpen={openDropdown === "resolution"}
                      onToggle={() => toggleDropdown("resolution")}
                      alignRight
                    />
                  </>
                )}
              </div>

              {/* ── Action row ── */}
              <div
                style={{
                  padding: "7px 12px 10px",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  borderTop: "1px solid rgba(var(--et-ink-rgb),0.05)",
                }}
              >
                {/* Settings toggle */}
                <button
                  onClick={() => setShowParams(!showParams)}
                  disabled={isGenerating}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 9px",
                    background: showParams ? "rgba(var(--et-accent-rgb),0.14)" : "transparent",
                    border: `1px solid ${showParams ? "rgba(var(--et-accent-rgb),0.4)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                    borderRadius: 999,
                    color: showParams ? (mode === "light" ? tokens.accentSoft : "#b49fff") : "rgba(var(--et-ink-rgb),0.3)",
                    fontSize: 11,
                    cursor: isGenerating ? "not-allowed" : "pointer",
                    opacity: isGenerating ? 0.4 : 1,
                    fontFamily: "'Noto Sans SC', sans-serif",
                  }}
                >
                  <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.07 4.93a10 10 0 010 14.14M4.93 4.93a10 10 0 000 14.14" />
                  </svg>
                  {orchestration.isVideoMode ? t("视频设置", "Video Settings") : t("图片设置", "Image Settings")}
                </button>

                {/* Active context trail */}
                {contextTrail && (
                  <span
                    style={{
                      fontSize: 9,
                      color: "rgba(var(--et-accent-rgb),0.5)",
                      fontFamily: "'Noto Sans SC', sans-serif",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      maxWidth: 90,
                    }}
                  >
                    {contextTrail}
                  </span>
                )}

                <div style={{ flex: 1 }} />

                {/* Generate button — swaps to 启动智能体 in Agent Mode (spec §3.4) */}
                {(() => {
                  const agentBusy = agentStatus === "planning" || agentStatus === "running";
                  const busy = agentMode ? agentBusy : isGenerating;
                  return (
                <button
                  data-tour="generate"
                  onClick={() => (agentMode ? runAgent() : handleGenerate())}
                  disabled={busy}
                  style={{
                    height: 34,
                    padding: "0 16px",
                    background: busy
                      ? "rgba(var(--et-accent-rgb),0.35)"
                      : orchestration.isVideoMode
                      ? "linear-gradient(135deg, #4B3EC8, #7B4EFF)"
                      : "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                    border: busy ? "1px solid rgba(var(--et-accent-rgb),0.4)" : "none",
                    borderRadius: 100,
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: busy ? "not-allowed" : "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    boxShadow: busy ? "0 0 12px rgba(var(--et-accent-rgb),0.2)" : "0 2px 16px rgba(var(--et-accent-rgb),0.35)",
                    fontFamily: "'Noto Sans SC', sans-serif",
                    whiteSpace: "nowrap",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ width: 11, height: 11, border: "1.5px solid rgba(var(--et-ink-rgb),0.3)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin 0.7s linear infinite", display: busy ? "block" : "none" }} />
                  {!busy && (agentMode ? (
                    <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : orchestration.isVideoMode ? (
                    <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" />
                    </svg>
                  ) : (
                    <span style={{ fontSize: 11 }}>✦</span>
                  ))}
                  <span>
                    {agentMode
                      ? (agentStatus === "planning" ? t("规划中...", "Planning...") : agentStatus === "running" ? t("执行中...", "Running...") : t("启动智能体", "Launch Agent"))
                      : (() => {
                          const isPromptPlanStep =
                            !orchestration.isVideoMode && !agentMode && useAIOptimization && hasInputText && genPhase !== "generating";
                          if (genPhase === "thinking") return t("优化中...", "Optimizing...");
                          if (genPhase === "generating") return t("生成中...", "Generating...");
                          if (orchestration.isVideoMode) return t("生成视频", "Generate Video");
                          return isPromptPlanStep ? t("优化提示词", "Optimize Prompt") : t("生成图片", "Generate");
                        })()}
                  </span>
                  {!busy && !agentMode && (() => {
                    // Cost + rough ETA. In 视频生成 the multi-modal route owns the
                    // per-path cost (lipsync 45 / 口播 55 / 首尾帧 50 / 单图·文生 40);
                    // single-image / text-only video still uses the legacy estimate.
                  const isPromptPlanStep = !orchestration.isVideoMode && !agentMode && useAIOptimization && hasInputText && genPhase !== "generating";
                    const cost = isPromptPlanStep
                    ? promptOptimizeCost
                    : orchestration.isVideoMode && videoRoute.useGenerateVideo
                    ? videoRoute.cost
                    : displayCost;
                    const eta = orchestration.isVideoMode
                      ? videoRoute.etaLabel
                      : `${t("约", "~")} ${imageQuality === "high" ? 60 : imageQuality === "medium" ? 30 : 15}s`;
                    return (
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span style={{ fontSize: 10, opacity: 0.85, background: "rgba(var(--et-ink-rgb),0.12)", padding: "1px 5px", borderRadius: 999 }}>
                          {t(`${cost}算力`, `${cost} cr`)}
                        </span>
                        <span style={{ fontSize: 9, opacity: 0.6 }}>{eta}</span>
                      </span>
                    );
                  })()}
                </button>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ════════════════════ RIGHT CANVAS — Infinite ════════════════════ */}
      {!isMobile && <div
        ref={canvasRef}
        style={{
          flex: 1,
          position: "relative",
          overflow: "hidden",
          backgroundColor: isLightCanvas ? "#e9ebf1" : "rgb(20,20,28)",
          backgroundImage: "radial-gradient(rgba(var(--et-ink-rgb),0.055) 1px, transparent 1px)",
          backgroundSize: `${22 * canvasZoom}px ${22 * canvasZoom}px`,
          backgroundPosition: `${canvasOffset.x}px ${canvasOffset.y}px`,
          cursor: canvasDragRef.current?.type === "pan" ? "grabbing" : (canvasTool === "hand" || spaceHeld) ? "grab" : canvasTool === "text" ? "text" : "default",
        }}
        onClick={() => { setOpenDropdown(null); setShowParams(false); }}
        // Zoom is handled by a native non-passive wheel listener (see useEffect) so
        // preventDefault() actually suppresses ctrl-wheel / pinch PAGE zoom.
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          // Never hijack clicks inside a text-edit field
          const tgt = e.target as HTMLElement;
          if (tgt.tagName === "TEXTAREA" || tgt.tagName === "INPUT") return;
          // First left-click after a context menu is open: dismiss only, don't start a drag
          if (contextMenu) { setContextMenu(null); return; }
          // Hand tool (or space held): drag anywhere = pan
          if (canvasToolRef.current === "hand" || spaceHeldRef.current) {
            const imgHit = (e.target as HTMLElement).closest("[data-canvas-item]");
            if (imgHit && canvasToolRef.current === "hand" && !spaceHeldRef.current) {
              // clicked an image with the hand tool → switch to select and fall through to selection
              setCanvasTool("select");
              canvasToolRef.current = "select";
            } else {
              canvasDragRef.current = { type: "pan", startMouseX: e.clientX, startMouseY: e.clientY, startOffsetX: canvasOffsetRef.current.x, startOffsetY: canvasOffsetRef.current.y };
              return;
            }
          }
          const target = e.target as HTMLElement;
          const imgEl = target.closest("[data-canvas-item]") as HTMLElement | null;
          const shift = e.shiftKey;

          if (imgEl) {
            const imgId = imgEl.dataset.canvasItem!;
            if (shift) {
              // Shift-click toggles membership only — no drag
              setCanvasSelectedIds((prev) => { const n = new Set(prev); if (n.has(imgId)) n.delete(imgId); else n.add(imgId); return n; });
              e.stopPropagation();
              return;
            }
            // Clicking a member of a multi-selection keeps the selection (group drag);
            // clicking an unselected item selects it alone.
            let sel = canvasSelectedRef.current;
            if (!sel.has(imgId)) { sel = new Set([imgId]); setCanvasSelectedIds(sel); }
            const members = canvasItemsRef.current.filter((ci) => sel.has(ci.id)).map((ci) => ({ id: ci.id, x: ci.x, y: ci.y }));
            gestureSnapRef.current = canvasItemsRef.current.map((it) => ({ ...it }));
            canvasDragRef.current = { type: "item", startMouseX: e.clientX, startMouseY: e.clientY, startOffsetX: 0, startOffsetY: 0, members };
            e.stopPropagation();
            return;
          }

          // Click on empty canvas
          const rect = canvasRef.current?.getBoundingClientRect();
          if (!rect) return;
          const sx = (e.clientX - rect.left - canvasOffsetRef.current.x) / canvasZoomRef.current;
          const sy = (e.clientY - rect.top - canvasOffsetRef.current.y) / canvasZoomRef.current;
          // Text tool: drop a text item at the click point and start editing
          if (canvasToolRef.current === "text") {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            commitHistory();
            setCanvasItems((prev) => [...prev, { kind: "text", id, x: sx, y: sy, width: 280, rotation: 0, text: "双击编辑文字", fontSize: 36, color: "#ffffff" }]);
            setCanvasSelectedIds(new Set([id]));
            setEditingTextId(id);
            setCanvasTool("select");
            return;
          }
          if (!shift) setCanvasSelectedIds(new Set());
          // Start rubber-band selection
          canvasDragRef.current = { type: "select", startMouseX: sx, startMouseY: sy, startOffsetX: 0, startOffsetY: 0 };
          setRubberBand({ startX: sx, startY: sy, curX: sx, curY: sy });
        }}
        onMouseMove={(e) => {
          const d = canvasDragRef.current;
          if (!d) return;
          if (d.type === "select") {
            const rect = canvasRef.current?.getBoundingClientRect();
            if (!rect) return;
            const cx = (e.clientX - rect.left - canvasOffsetRef.current.x) / canvasZoomRef.current;
            const cy = (e.clientY - rect.top - canvasOffsetRef.current.y) / canvasZoomRef.current;
            setRubberBand({ startX: d.startMouseX, startY: d.startMouseY, curX: cx, curY: cy });
            return;
          }
          const dx = e.clientX - d.startMouseX;
          const dy = e.clientY - d.startMouseY;
          if (d.type === "pan") {
            setCanvasOffset({ x: d.startOffsetX + dx, y: d.startOffsetY + dy });
          } else if (d.type === "item" && d.members) {
            commitGestureIfPending();
            let ddx = dx / canvasZoomRef.current;
            let ddy = dy / canvasZoomRef.current;

            // ── smart alignment: snap the moving group's edges/centres to other
            //    items' edges/centres, and surface guide lines while dragging ──
            const movingIds = new Set(d.members.map((m) => m.id));
            const items = canvasItemsRef.current;
            // moving group's bbox at the proposed (unsnapped) position
            let mL = Infinity, mR = -Infinity, mT = Infinity, mB = -Infinity;
            for (const m of d.members) {
              const it = items.find((i) => i.id === m.id);
              if (!it || it.hidden) continue;
              const nx = m.x + ddx, ny = m.y + ddy, h = itemHeight(it);
              mL = Math.min(mL, nx); mR = Math.max(mR, nx + it.width);
              mT = Math.min(mT, ny); mB = Math.max(mB, ny + h);
            }
            if (mL !== Infinity) {
              const mCx = (mL + mR) / 2, mCy = (mT + mB) / 2;
              const TH = 6 / canvasZoomRef.current; // snap threshold in canvas units
              const vLines: number[] = [], hLines: number[] = [];
              for (const it of items) {
                if (it.hidden || movingIds.has(it.id)) continue;
                const h = itemHeight(it);
                vLines.push(it.x, it.x + it.width / 2, it.x + it.width);
                hLines.push(it.y, it.y + h / 2, it.y + h);
              }
              let bestDx = TH, snapX: number | null = null, guideV: number | null = null;
              for (const val of [mL, mCx, mR]) for (const ln of vLines) {
                const diff = Math.abs(val - ln);
                if (diff < bestDx) { bestDx = diff; snapX = ln - val; guideV = ln; }
              }
              let bestDy = TH, snapY: number | null = null, guideH: number | null = null;
              for (const val of [mT, mCy, mB]) for (const ln of hLines) {
                const diff = Math.abs(val - ln);
                if (diff < bestDy) { bestDy = diff; snapY = ln - val; guideH = ln; }
              }
              if (snapX !== null) ddx += snapX;
              if (snapY !== null) ddy += snapY;
              setAlignGuides({ v: guideV !== null ? [guideV] : [], h: guideH !== null ? [guideH] : [] });
            }

            setCanvasItems((prev) => prev.map((ci) => {
              const m = d.members!.find((mm) => mm.id === ci.id);
              return m ? { ...ci, x: m.x + ddx, y: m.y + ddy } : ci;
            }));
          }
        }}
        onMouseUp={() => {
          const d = canvasDragRef.current;
          if (d?.type === "select" && rubberBand) {
            // Compute selection rect in canvas-space
            const rx = Math.min(rubberBand.startX, rubberBand.curX);
            const ry = Math.min(rubberBand.startY, rubberBand.curY);
            const rw = Math.abs(rubberBand.curX - rubberBand.startX);
            const rh = Math.abs(rubberBand.curY - rubberBand.startY);
            if (rw * canvasZoomRef.current > 5 || rh * canvasZoomRef.current > 5) {
              const selected = canvasItemsRef.current.filter((it) => !it.hidden && rectIntersectsItem(rx, ry, rw, rh, it));
              if (selected.length > 0) {
                setCanvasSelectedIds(new Set(selected.map((s) => s.id)));
              }
            }
          }
          canvasDragRef.current = null;
          gestureSnapRef.current = null;
          setRubberBand(null);
          setAlignGuides({ v: [], h: [] });
        }}
        onMouseLeave={() => { canvasDragRef.current = null; gestureSnapRef.current = null; setRubberBand(null); setAlignGuides({ v: [], h: [] }); }}
        onContextMenu={(e) => {
          e.preventDefault();
          const itemEl = (e.target as HTMLElement).closest("[data-canvas-item]") as HTMLElement | null;
          if (!itemEl) { setContextMenu(null); return; }
          const id = itemEl.dataset.canvasItem!;
          if (!canvasSelectedRef.current.has(id)) setCanvasSelectedIds(new Set([id]));
          const rect = canvasRef.current?.getBoundingClientRect();
          setContextMenu({ x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0), id });
        }}
      >
        {/* Toast */}
        {toast && (
          <div style={{
            position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)",
            background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)",
            color: "rgba(var(--et-ink-rgb),0.8)", padding: "6px 16px", borderRadius: 999,
            fontSize: 12, zIndex: 400, fontFamily: "'Noto Sans SC', sans-serif",
            pointerEvents: "none", whiteSpace: "nowrap",
          }}>{toast}</div>
        )}

        {/* ── Video overlay ── */}
        {selectedVideo && (
          <>
            <div style={{ position: "absolute", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
              onClick={(e) => e.stopPropagation()}>
              <div style={{ position: "relative", maxWidth: "58%", maxHeight: "72vh" }}>
                <video src={selectedVideo} style={{ maxWidth: "100%", maxHeight: "72vh", display: "block", borderRadius: 10, boxShadow: "0 8px 56px rgba(0,0,0,0.7)", border: "1.5px solid rgba(var(--et-accent-rgb),0.4)" }} controls autoPlay playsInline />
              </div>
            </div>
            <div style={{ position: "absolute", top: 16, right: 16, zIndex: 210, display: "flex", gap: 8 }}>
              <button onClick={(e) => { e.stopPropagation(); downloadVideo(selectedVideo); }}
                style={{ background: "rgba(var(--et-accent-rgb),0.9)", border: "1px solid rgba(var(--et-accent-rgb),0.6)", borderRadius: 8, color: "#fff", fontSize: 11, padding: "4px 12px", cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", display: "flex", alignItems: "center", gap: 5 }}>
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M8 2v8m0 0L5 7m3 3l3-3M3 13h10" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                导出
              </button>
              <button onClick={(e) => { e.stopPropagation(); setSelectedVideo(null); }}
                style={{ background: "rgba(0,0,0,0.5)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.6)", fontSize: 11, padding: "4px 10px", cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>关闭</button>
            </div>
          </>
        )}

        {/* ── Detail sections overlay ── */}
        {!selectedVideo && detailSections.length > 0 && (
          <>
            <div style={{ position: "absolute", inset: 0, zIndex: 200, overflowY: "auto", display: "flex", flexDirection: "column", alignItems: "center", padding: "52px 24px 24px", gap: 0, background: "rgb(10,10,17)" }}
              onClick={(e) => e.stopPropagation()}>
              {detailSections.map((s, si) => (
                <div key={si} style={{ width: "100%", maxWidth: 420, position: "relative" }}>
                  <img src={s.url} alt={s.title} style={{ width: "100%", display: "block" }} />
                </div>
              ))}
            </div>
            <div style={{ position: "absolute", top: 12, right: 12, display: "flex", gap: 8, zIndex: 210 }} onClick={(e) => e.stopPropagation()}>
              {!isDetailGenerating && (
                <button onClick={handleDownloadDetailPage} style={{ height: 32, padding: "0 12px", background: "rgba(var(--et-ink-rgb),0.07)", border: "1px solid rgba(var(--et-ink-rgb),0.12)", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.7)", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "'Noto Sans SC', sans-serif" }}>
                  <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  {t("下载全部", "Download All")}
                </button>
              )}
              <button onClick={(e) => { e.stopPropagation(); setDetailSections([]); setDetailProductName(""); }}
                style={{ height: 32, padding: "0 12px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.5)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("关闭", "Close")}</button>
            </div>
            {detailProductName && (
              <div style={{ position: "absolute", top: 16, left: 16, fontSize: 11, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif", pointerEvents: "none", zIndex: 210 }}>{detailProductName} · {t("详情图", "Detail Page")}</div>
            )}
          </>
        )}

        {/* ── Canvas content layer ── */}
        {!selectedVideo && detailSections.length === 0 && (
          <div
            style={{
              position: "absolute", inset: 0,
              transform: `translate(${canvasOffset.x}px, ${canvasOffset.y}px) scale(${canvasZoom})`,
              transformOrigin: "0 0",
            }}
          >
            {canvasItems.map((it) =>
              it.hidden ? null : (
                <CanvasItemNode
                  key={it.id}
                  item={it}
                  isSelected={canvasSelectedIds.has(it.id)}
                  loadingLabel={aiToolLoading[it.id]}
                  invZoom={canvasSelectedIds.has(it.id) ? 1 / canvasZoom : 1}
                  isEditing={editingTextId === it.id}
                  onHandleDown={onTransformHandleDown}
                  onStartEdit={onStartTextEdit}
                  onEndEdit={onEndTextEdit}
                  onMagnifyVideo={setSelectedVideo}
                  commitHistory={commitHistory}
                  setCanvasItems={setCanvasItems}
                  setCanvasSelectedIds={setCanvasSelectedIds}
                />
              )
            )}
            {/* ── Group bounding frame + handles (multi-select) ── */}
            {canvasSelectedIds.size >= 2 && (() => {
              const sel = canvasItems.filter((ci) => canvasSelectedIds.has(ci.id) && !ci.hidden);
              if (sel.length < 2) return null;
              let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
              for (const it of sel) for (const p of itemCorners(it)) {
                if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
                if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
              }
              const iz = 1 / canvasZoom;
              const corner = (key: string, lx: number, ly: number, cursor: string) => (
                <div key={key}
                  onMouseDown={(e) => onGroupHandleDown(e, key)}
                  style={{ position: "absolute", left: `${lx * 100}%`, top: `${ly * 100}%`, width: 12 * iz, height: 12 * iz, transform: "translate(-50%,-50%)", background: "#fff", border: `${1.5 * iz}px solid rgba(0,0,0,0.2)`, borderRadius: "50%", boxShadow: "0 1px 4px rgba(0,0,0,0.35)", cursor, pointerEvents: "auto", zIndex: 20 }} />
              );
              return (
                <div style={{ position: "absolute", left: minX, top: minY, width: maxX - minX, height: maxY - minY, border: `${1.5 * iz}px solid var(--et-accent)`, pointerEvents: "none", zIndex: 11 }}>
                  {corner("nw", 0, 0, "nwse-resize")}
                  {corner("ne", 1, 0, "nesw-resize")}
                  {corner("se", 1, 1, "nwse-resize")}
                  {corner("sw", 0, 1, "nesw-resize")}
                  <div
                    onMouseDown={(e) => onGroupHandleDown(e, "rotate")}
                    style={{ position: "absolute", left: "50%", top: `calc(100% + ${26 * iz}px)`, width: 26 * iz, height: 26 * iz, transform: "translate(-50%,-50%)", background: "#fff", border: `${1.5 * iz}px solid rgba(0,0,0,0.15)`, borderRadius: "50%", boxShadow: "0 1px 5px rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "grab", pointerEvents: "auto", zIndex: 20 }}>
                    <svg width={14 * iz} height={14 * iz} viewBox="0 0 24 24" fill="none" stroke="#333" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M21 12a9 9 0 1 1-2.6-6.3" /><path d="M21 3v6h-6" />
                    </svg>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── Rubber-band selection overlay ── */}
        {rubberBand && (
          <div style={{
            position: "absolute", zIndex: 150, pointerEvents: "none",
            left: canvasOffset.x + Math.min(rubberBand.startX, rubberBand.curX) * canvasZoom,
            top: canvasOffset.y + Math.min(rubberBand.startY, rubberBand.curY) * canvasZoom,
            width: Math.abs(rubberBand.curX - rubberBand.startX) * canvasZoom,
            height: Math.abs(rubberBand.curY - rubberBand.startY) * canvasZoom,
            background: "rgba(var(--et-accent-rgb),0.12)",
            border: "1.5px solid rgba(var(--et-accent-rgb),0.5)",
            borderRadius: 4,
          }} />
        )}

        {/* ── Smart alignment guide lines (while dragging) ── */}
        {alignGuides.v.map((vx, i) => (
          <div key={`gv${i}`} style={{
            position: "absolute", zIndex: 160, pointerEvents: "none",
            left: canvasOffset.x + vx * canvasZoom, top: 0, width: 1, height: "100%",
            background: "#FF3B9A", boxShadow: "0 0 4px rgba(255,59,154,0.6)",
          }} />
        ))}
        {alignGuides.h.map((hy, i) => (
          <div key={`gh${i}`} style={{
            position: "absolute", zIndex: 160, pointerEvents: "none",
            top: canvasOffset.y + hy * canvasZoom, left: 0, height: 1, width: "100%",
            background: "#FF3B9A", boxShadow: "0 0 4px rgba(255,59,154,0.6)",
          }} />
        ))}

        {/* ── Multi-select toolbar (≥2 items) ── */}
        {!selectedVideo && detailSections.length === 0 && canvasSelectedIds.size >= 2 && (() => {
          // Compute selection bounding box → screen coords to float toolbar just above
          const selItems = canvasItems.filter((ci) => canvasSelectedIds.has(ci.id) && !ci.hidden);
          if (selItems.length < 2) return null;
          // Bug 3 fix — only disable the batch buttons when EVERY selected image is
          // already in-flight (nothing left to start). A batch run skips images that
          // are already processing, so partial overlap stays interactive & concurrent.
          const selImageItems = selItems.filter((ci): ci is ImageItem => ci.kind === "image");
          const busy = selImageItems.length > 0 && selImageItems.every((ci) => !!aiToolLoading[ci.id]);
          let bMinX = Infinity, bMinY = Infinity, bMaxX = -Infinity;
          for (const it of selItems) for (const p of itemCorners(it)) {
            if (p.x < bMinX) bMinX = p.x; if (p.x > bMaxX) bMaxX = p.x; if (p.y < bMinY) bMinY = p.y;
          }
          const screenMidX = canvasOffset.x + (bMinX + bMaxX) / 2 * canvasZoom;
          const screenTop  = canvasOffset.y + bMinY * canvasZoom;
          const toolbarTop = Math.max(8, screenTop - 96); // float 96px above selection top
          // ibtn: alwaysEnabled=true skips the busy-disable (alignment ops don't need it)
          const ibtn = (key: string, icon: React.ReactNode, label: string, onClick: () => void, accent?: boolean, alwaysEnabled?: boolean) => {
            const dis = !alwaysEnabled && busy;
            return (
              <button key={key} onClick={onClick} disabled={dis}
                onMouseEnter={(e) => { if (!dis) e.currentTarget.style.background = accent ? "rgba(var(--et-accent-rgb),0.28)" : "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = accent ? "rgba(var(--et-accent-rgb),0.15)" : "transparent"; }}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5, padding: "8px 14px", minWidth: 62, flexShrink: 0, background: accent ? "rgba(var(--et-accent-rgb),0.15)" : "transparent", border: accent ? "1px solid rgba(var(--et-accent-rgb),0.35)" : "none", borderRadius: 10, color: accent ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.78)", fontSize: 11, cursor: dis ? "not-allowed" : "pointer", fontFamily: "'Noto Sans SC', sans-serif", opacity: dis ? 0.5 : 1, transition: "background 0.15s" }}>
                {icon}<span style={{ fontSize: 11, lineHeight: 1 }}>{label}</span>
              </button>
            );
          };
          const sep = (k: string) => <div key={k} style={{ width: 1, height: 38, background: "rgba(var(--et-ink-rgb),0.1)", margin: "0 4px", flexShrink: 0 }} />;
          return (
            <div style={{ position: "absolute", top: toolbarTop, left: screenMidX, transform: "translateX(-50%)", zIndex: 150, display: "flex", alignItems: "center", gap: 0, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 14, padding: "6px 10px", backdropFilter: "blur(20px)", boxShadow: "0 8px 40px rgba(0,0,0,0.6)" }}
              onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
              {ibtn("cutout",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>,
                "批量抠图", () => {
                  const sel = canvasItems.filter((ci): ci is ImageItem => ci.kind === "image" && canvasSelectedIds.has(ci.id) && !aiToolLoading[ci.id]);
                  if (sel.length > 8 && !window.confirm(`将对 ${sel.length} 张图批量AI抠图，确定?`)) return;
                  sel.forEach((img) => applyAITool("/api/ai-tool/cutout", { imageUrl: img.url }, img, "AI抠图"));
                })}
              {ibtn("upscale",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>,
                "批量放大", () => {
                  const sel = canvasItems.filter((ci): ci is ImageItem => ci.kind === "image" && canvasSelectedIds.has(ci.id) && !aiToolLoading[ci.id]);
                  if (sel.length > 8 && !window.confirm(`将对 ${sel.length} 张图批量无损放大，确定?`)) return;
                  sel.forEach((img) => applyAITool("/api/ai-tool/upscale", { imageUrl: img.url }, img, "无损放大"));
                })}
              {sep("s1")}
              {ibtn("merge",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>,
                "合并图层", mergeSelected, true)}
              {sep("s2")}
              {ibtn("left",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="3" y1="3" x2="3" y2="21"/><rect x="5" y="6" width="9" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="5" y="14" width="13" height="4" rx="1" fill="currentColor" stroke="none"/></svg>,
                "左对齐", () => alignSelection("left"), undefined, true)}
              {ibtn("right",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="21" y1="3" x2="21" y2="21"/><rect x="10" y="6" width="9" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="6" y="14" width="13" height="4" rx="1" fill="currentColor" stroke="none"/></svg>,
                "右对齐", () => alignSelection("right"), undefined, true)}
              {ibtn("hcenter",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="12" y1="3" x2="12" y2="21"/><rect x="7" y="6" width="10" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="4" y="14" width="16" height="4" rx="1" fill="currentColor" stroke="none"/></svg>,
                "水平居中", () => alignSelection("hcenter"), undefined, true)}
              {ibtn("top",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="3" y1="3" x2="21" y2="3"/><rect x="6" y="5" width="4" height="9" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="13" rx="1" fill="currentColor" stroke="none"/></svg>,
                "顶对齐", () => alignSelection("top"), undefined, true)}
              {ibtn("bottom",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="3" y1="21" x2="21" y2="21"/><rect x="6" y="10" width="4" height="9" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="6" width="4" height="13" rx="1" fill="currentColor" stroke="none"/></svg>,
                "底对齐", () => alignSelection("bottom"), undefined, true)}
              {ibtn("vcenter",
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="3" y1="12" x2="21" y2="12"/><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="7" width="4" height="10" rx="1" fill="currentColor" stroke="none"/></svg>,
                "垂直居中", () => alignSelection("vcenter"), undefined, true)}
              {sep("s3")}
              <button onClick={() => setCanvasSelectedIds(new Set())}
                onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.3)", fontSize: 14, cursor: "pointer", flexShrink: 0, alignSelf: "center", transition: "background 0.15s" }}>✕</button>
            </div>
          );
        })()}

        {/* ── Per-image side tool menu (single selection) ── */}
        {!selectedVideo && detailSections.length === 0 && !contextMenu && canvasSelectedIds.size === 1 && (() => {
          const selId = [...canvasSelectedIds][0];
          const img = canvasItems.find((it): it is ImageItem => it.id === selId && it.kind === "image");
          if (!img) return null;
          const rightX = canvasOffset.x + (img.x + img.width) * canvasZoom;
          const leftX = canvasOffset.x + img.x * canvasZoom;
          const topY = canvasOffset.y + img.y * canvasZoom;
          const MENU_W = 178, GAP = 12, ROWS = 12, ROW_H = 34;
          const vpW = canvasRef.current?.clientWidth ?? window.innerWidth;
          const vpH = canvasRef.current?.clientHeight ?? window.innerHeight;
          const flipLeft = rightX + GAP + MENU_W > vpW;
          const menuX = flipLeft ? Math.max(8, leftX - GAP - MENU_W) : rightX + GAP;
          let menuY = Math.max(8, topY);
          if (menuY + ROWS * ROW_H > vpH) menuY = Math.max(8, vpH - ROWS * ROW_H - 8);
          // Bug 3 fix — scope the busy-disable to THIS image only. Previously any
          // in-flight tool on any image disabled every menu row, so the user
          // couldn't start a tool on image B while image A was still processing.
          // aiToolLoading is a per-id map; gate on the selected image's own entry.
          const busy = !!aiToolLoading[img.id];
          const I = (d: string) => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d={d} /></svg>;
          const rows: { label: string; icon: React.ReactNode; cost?: string; soon?: boolean; on?: () => void; reason?: string; divider?: boolean }[] = [
            { label: "AI抠图", icon: I("M6 9a3 3 0 100-6 3 3 0 000 6zm0 12a3 3 0 100-6 3 3 0 000 6zM20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12"), cost: "5", on: () => applyAITool("/api/ai-tool/cutout", { imageUrl: img.url }, img, "AI抠图") },
            { label: "裁剪", icon: I("M6 2v14a2 2 0 002 2h14M18 22V8a2 2 0 00-2-2H2"), cost: "0", on: () => { setCropTarget(img); } },
            { label: "局部重绘", icon: I("M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.586 7.586M11 13a2 2 0 100-4 2 2 0 000 4z"), cost: "10", on: () => { setInpaintTarget(img); setInpaintPrompt(""); } },
            { label: "智能延展", icon: I("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"), cost: "10", on: () => { setShowOutpaintPanel((v) => !v); setShowSceneInput(false); setShowRecolorInput(false); setShowTranslateInput(false); } },
            { label: "无损放大", icon: I("M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3"), cost: "10", on: () => applyAITool("/api/ai-tool/upscale", { imageUrl: img.url }, img, "无损放大") },
            { label: "图片翻译", icon: I("M12 22a10 10 0 100-20 10 10 0 000 20zM2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"), cost: "5", on: () => { setShowTranslateInput((v) => !v); setShowSceneInput(false); setShowRecolorInput(false); setShowOutpaintPanel(false); } },
            { label: "AI超清", icon: I("M12 3l1.9 5.7a2 2 0 001.3 1.3L21 12l-5.8 1.9a2 2 0 00-1.3 1.3L12 21l-1.9-5.8a2 2 0 00-1.3-1.3L3 12l5.8-1.9a2 2 0 001.3-1.3L12 3z"), cost: "10", on: () => applyAITool("/api/ai-tool/enhance", { imageUrl: img.url }, img, "AI超清") },
            { label: "图文分离", icon: I("M16 4h4v4M8 20H4v-4M20 4l-6 6M4 20l6-6M14 14h6v6h-6zM4 4h6v6H4z"), cost: "10", on: () => applyAITool("/api/ai-tool/text-removal", { imageUrl: img.url }, img, "图文分离") },
            { label: "重新生成", icon: I("M21 12a9 9 0 11-2.6-6.3M21 3v6h-6"), cost: "12", on: () => regenerateCanvasImage(img), divider: true },
            { label: "换色", icon: I("M12 22a7 7 0 007-7c0-2-1-3.9-2-5.5S14.5 6 12 2C9.5 6 8 7.9 7 9.5S5 13 5 15a7 7 0 007 7z"), on: () => { setShowRecolorInput(!showRecolorInput); setShowSceneInput(false); } },
            { label: "换背景", icon: I("M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5zM3 16l5-5 4 4M14 14l2-2 5 5M8.5 9.5a1 1 0 100-2 1 1 0 000 2z"), on: () => { setShowSceneInput(!showSceneInput); setShowRecolorInput(false); } },
          ];
          return (
            <div onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}
              style={{ position: "absolute", left: menuX, top: menuY, width: MENU_W, zIndex: 155, padding: 6, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.09)", borderRadius: 12, backdropFilter: "blur(14px)", boxShadow: "0 12px 40px rgba(0,0,0,0.55)" }}>
              {rows.map((r) => {
                const disabled = !!r.soon || busy || !!r.reason;
                const dim = !!r.soon || !!r.reason;
                return (
                  <Fragment key={r.label}>
                    {r.divider && <div style={{ height: 1, background: "rgba(var(--et-ink-rgb),0.07)", margin: "5px 8px" }} />}
                    <button disabled={disabled} title={r.soon ? t("即将上线", "Coming soon") : r.reason || ""}
                      onClick={() => { if (!disabled && r.on) r.on(); }}
                      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.background = "rgba(var(--et-accent-rgb),0.14)"; }}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                      style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "7px 9px", background: "transparent", border: "none", borderRadius: 8, color: dim ? "rgba(var(--et-ink-rgb),0.3)" : "rgba(var(--et-ink-rgb),0.85)", fontSize: 12.5, cursor: disabled ? "not-allowed" : "pointer", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "left", transition: "background 0.12s" }}>
                      <span style={{ display: "flex", color: dim ? "rgba(var(--et-ink-rgb),0.25)" : "rgba(var(--et-ink-rgb),0.55)" }}>{r.icon}</span>
                      <span style={{ flex: 1 }}>{t(r.label, enLabel(r.label))}</span>
                      <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.28)" }}>{r.soon ? t("即将上线", "Soon") : r.cost ? `${r.cost}${t("算力", " cr")}` : ""}</span>
                    </button>
                  </Fragment>
                );
              })}
            </div>
          );
        })()}

        {/* ── Rich-text toolbar (single text selection / editing) ── */}
        {!selectedVideo && detailSections.length === 0 && !contextMenu && canvasSelectedIds.size === 1 && (() => {
          const selId = [...canvasSelectedIds][0];
          const item = canvasItems.find((it): it is TextItem => it.id === selId && it.kind === "text");
          if (!item) return null;
          // Screen-space bbox (honours rotation) → float the pill above the box.
          let minX = Infinity, minY = Infinity, maxX = -Infinity;
          for (const p of itemCorners(item)) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; }
          const TOOLBAR_W = 372;
          const vpW = canvasRef.current?.clientWidth ?? window.innerWidth;
          const midRaw = canvasOffset.x + (minX + maxX) / 2 * canvasZoom;
          const screenMidX = Math.max(8 + TOOLBAR_W / 2, Math.min(midRaw, vpW - 8 - TOOLBAR_W / 2));
          const toolbarTop = Math.max(8, canvasOffset.y + minY * canvasZoom - 52);

          const set = (patch: Partial<TextItem>) => setCanvasItems((prev) => prev.map((ci) => (ci.id === selId && ci.kind === "text" ? { ...ci, ...patch } : ci)));
          const commitSet = (patch: Partial<TextItem>) => { commitHistory(); set(patch); };

          const fonts: { label: string; value: string }[] = [
            { label: "黑体", value: "'Noto Sans SC', sans-serif" },
            { label: "宋体", value: "'Songti SC', serif" },
            { label: "楷体", value: "'Kaiti SC', serif" },
            { label: "Arial", value: "Arial, sans-serif" },
            { label: "Georgia", value: "Georgia, serif" },
            { label: "等宽", value: "'Courier New', monospace" },
          ];
          const curFont = item.fontFamily ?? "'Noto Sans SC', sans-serif";
          const bold = (item.fontWeight ?? 600) >= 800;
          const size = item.fontSize;

          const toggleStyle = (active: boolean): React.CSSProperties => ({
            width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
            background: active ? "rgba(107,78,255,0.25)" : "transparent", border: "none", borderRadius: 7,
            color: active ? "#c4b5ff" : "rgba(255,255,255,0.72)", cursor: "pointer", fontSize: 13,
            fontFamily: "'Noto Sans SC', sans-serif", transition: "background 0.15s",
          });
          const sep = (k: string) => <div key={k} style={{ width: 1, height: 18, background: "rgba(255,255,255,0.1)", margin: "0 3px" }} />;

          return (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                position: "absolute", left: screenMidX, top: toolbarTop, transform: "translateX(-50%)",
                zIndex: 156, display: "flex", alignItems: "center", gap: 2, padding: 5,
                background: "rgba(16,16,26,0.94)", border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 12, backdropFilter: "blur(14px)", boxShadow: canvasCtrlShadow,
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              {/* font-family */}
              <select
                aria-label="字体"
                value={curFont}
                onMouseDown={(e) => e.stopPropagation()}
                onChange={(e) => commitSet({ fontFamily: e.target.value })}
                style={{ height: 28, maxWidth: 92, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, color: "rgba(255,255,255,0.85)", fontSize: 12, cursor: "pointer", padding: "0 6px", fontFamily: "'Noto Sans SC', sans-serif", outline: "none" }}
              >
                {fonts.map((f) => <option key={f.value} value={f.value} style={{ background: "#1a1a2e", color: "#fff" }}>{f.label}</option>)}
              </select>
              {sep("s1")}
              {/* bold / italic / underline / strike */}
              <button title="加粗" style={{ ...toggleStyle(bold), fontWeight: 800 }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ fontWeight: bold ? 600 : 800 })}>B</button>
              <button title="斜体" style={{ ...toggleStyle(!!item.italic), fontStyle: "italic", fontWeight: 600 }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ italic: !item.italic })}>I</button>
              <button title="下划线" style={{ ...toggleStyle(!!item.underline), textDecoration: "underline", fontWeight: 600 }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ underline: !item.underline })}>U</button>
              <button title="删除线" style={{ ...toggleStyle(!!item.strike), textDecoration: "line-through", fontWeight: 600 }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ strike: !item.strike })}>S</button>
              {sep("s2")}
              {/* size − [n] + */}
              <button title="减小字号" style={toggleStyle(false)}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ fontSize: Math.max(8, size - 2) })}>−</button>
              <input
                type="number" aria-label="字号" min={8} max={400} value={size}
                onMouseDown={(e) => e.stopPropagation()}
                onFocus={commitHistory}
                onChange={(e) => { const v = Math.min(400, Math.max(8, Number(e.target.value) || size)); set({ fontSize: v }); }}
                style={{ width: 42, height: 28, textAlign: "center", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, color: "rgba(255,255,255,0.85)", fontSize: 12, fontFamily: "'Noto Sans SC', sans-serif", outline: "none" }}
              />
              <button title="增大字号" style={toggleStyle(false)}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => commitSet({ fontSize: Math.min(400, size + 2) })}>+</button>
              {sep("s3")}
              {/* color: native picker + presets */}
              <input
                type="color" aria-label="颜色" value={/^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : "#ffffff"}
                onMouseDown={(e) => e.stopPropagation()}
                onFocus={commitHistory}
                onChange={(e) => set({ color: e.target.value })}
                style={{ width: 26, height: 26, padding: 0, background: "transparent", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 6, cursor: "pointer" }}
              />
              {(["#ffffff", "#000000", "#6B4EFF"] as const).map((c) => (
                <button key={c} title={c}
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={() => commitSet({ color: c })}
                  style={{ width: 18, height: 18, borderRadius: "50%", background: c, border: item.color.toLowerCase() === c.toLowerCase() ? "2px solid #c4b5ff" : "1px solid rgba(255,255,255,0.25)", cursor: "pointer", flexShrink: 0 }} />
              ))}
            </div>
          );
        })()}

        {/* ── Scene prompt input ── */}
        {showSceneInput && canvasSelectedIds.size === 1 && (() => {
          const img = canvasItems.find((ci): ci is ImageItem => ci.id === [...canvasSelectedIds][0] && ci.kind === "image");
          if (!img) return null;
          return (
          <div style={{ ...panelAnchorStyle(img, 310), display: "flex", gap: 6 }}
            onClick={(e) => e.stopPropagation()}>
            <input value={scenePrompt} onChange={(e) => setScenePrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { const id = [...canvasSelectedIds][0]; const img = canvasItems.find((ci) => ci.id === id); if (img && img.kind === "image") applyAITool("/api/ai-tool/scene", { imageUrl: img.url, prompt: scenePrompt }, img, "换背景"); setShowSceneInput(false); setScenePrompt(""); } }}
              placeholder={t("描述新背景，如：海边沙滩、城市夜景...", "Describe new scene, e.g. beach, city night...")}
              style={{ width: 240, padding: "6px 10px", background: "var(--et-surface-3)", border: "1px solid rgba(var(--et-accent-rgb),0.3)", borderRadius: 7, color: "var(--et-text)", fontSize: 11, outline: "none", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(12px)" }} />
            <button onClick={() => { const id = [...canvasSelectedIds][0]; const img = canvasItems.find((ci) => ci.id === id); if (img && img.kind === "image") applyAITool("/api/ai-tool/scene", { imageUrl: img.url, prompt: scenePrompt }, img, "换背景"); setShowSceneInput(false); setScenePrompt(""); }}
              style={{ padding: "5px 12px", height: 31, background: "var(--et-accent)", border: "none", borderRadius: 7, color: "#fff", fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("确认", "Apply")}</button>
          </div>
          );
        })()}

        {/* ── Recolor prompt input ── */}
        {showRecolorInput && canvasSelectedIds.size === 1 && (() => {
          const img = canvasItems.find((ci): ci is ImageItem => ci.id === [...canvasSelectedIds][0] && ci.kind === "image");
          if (!img) return null;
          return (
          <div style={{ ...panelAnchorStyle(img, 310), display: "flex", gap: 6 }}
            onClick={(e) => e.stopPropagation()}>
            <input value={recolorPrompt} onChange={(e) => setRecolorPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { const id = [...canvasSelectedIds][0]; const img = canvasItems.find((ci) => ci.id === id); if (img && img.kind === "image") applyAITool("/api/ai-tool/recolor", { imageUrl: img.url, prompt: recolorPrompt }, img, "换色"); setShowRecolorInput(false); setRecolorPrompt(""); } }}
              placeholder={t("描述新颜色，如：红色、深蓝色金属...", "Describe new color, e.g. red, metallic navy...")}
              style={{ width: 240, padding: "6px 10px", background: "var(--et-surface-3)", border: "1px solid rgba(var(--et-accent-rgb),0.3)", borderRadius: 7, color: "var(--et-text)", fontSize: 11, outline: "none", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(12px)" }} />
            <button onClick={() => { const id = [...canvasSelectedIds][0]; const img = canvasItems.find((ci) => ci.id === id); if (img && img.kind === "image") applyAITool("/api/ai-tool/recolor", { imageUrl: img.url, prompt: recolorPrompt }, img, "换色"); setShowRecolorInput(false); setRecolorPrompt(""); }}
              style={{ padding: "5px 12px", height: 31, background: "var(--et-accent)", border: "none", borderRadius: 7, color: "#fff", fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("确认", "Apply")}</button>
          </div>
          );
        })()}

        {/* ── 图片翻译: target-language picker ── */}
        {showTranslateInput && canvasSelectedIds.size === 1 && (() => {
          const id = [...canvasSelectedIds][0];
          const img = canvasItems.find((ci): ci is ImageItem => ci.id === id && ci.kind === "image");
          if (!img) return null;
          const LANGS = ["英文", "日文", "中文", "西班牙文", "法文", "德文", "韩文", "阿拉伯文"];
          return (
            <div style={{ ...panelAnchorStyle(img, 320), width: 320, display: "flex", flexWrap: "wrap", gap: 6, padding: 10, background: "var(--et-surface-3)", border: "1px solid rgba(var(--et-accent-rgb),0.3)", borderRadius: 10, backdropFilter: "blur(12px)" }} onClick={(e) => e.stopPropagation()}>
              <span style={{ width: "100%", fontSize: 10, color: "rgba(var(--et-ink-rgb),0.5)", fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 2 }}>{t("把图中文字翻译为：", "Translate image text to:")}</span>
              {LANGS.map((l) => (
                <button key={l} onClick={() => { applyAITool("/api/ai-tool/translate", { imageUrl: img.url, targetLang: l }, img, "图片翻译"); setShowTranslateInput(false); }}
                  style={{ padding: "5px 12px", background: "rgba(var(--et-ink-rgb),0.06)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 7, color: "var(--et-text)", fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{l}</button>
              ))}
            </div>
          );
        })()}

        {/* ── 智能延展: direction + amount ── */}
        {showOutpaintPanel && canvasSelectedIds.size === 1 && (() => {
          const id = [...canvasSelectedIds][0];
          const img = canvasItems.find((ci): ci is ImageItem => ci.id === id && ci.kind === "image");
          if (!img) return null;
          const dirs: [string, typeof outpaintDir][] = [[t("四周", "All"), "all"], [t("上", "Up"), "up"], [t("下", "Down"), "down"], [t("左", "Left"), "left"], [t("右", "Right"), "right"]];
          return (
            <div style={{ ...panelAnchorStyle(img, 290), padding: 12, background: "var(--et-surface-3)", border: "1px solid rgba(var(--et-accent-rgb),0.3)", borderRadius: 10, backdropFilter: "blur(12px)", width: 290, fontFamily: "'Noto Sans SC', sans-serif" }} onClick={(e) => e.stopPropagation()}>
              <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.5)", marginBottom: 6 }}>{t("延展方向", "Direction")}</div>
              <div style={{ display: "flex", gap: 5, marginBottom: 12 }}>
                {dirs.map(([lbl, d]) => (
                  <button key={d} onClick={() => setOutpaintDir(d)} style={{ flex: 1, height: 30, borderRadius: 7, border: outpaintDir === d ? "1px solid var(--et-accent)" : "1px solid rgba(var(--et-ink-rgb),0.1)", background: outpaintDir === d ? "rgba(var(--et-accent-rgb),0.22)" : "rgba(var(--et-ink-rgb),0.05)", color: outpaintDir === d ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.7)", fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{lbl}</button>
                ))}
              </div>
              <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.5)", marginBottom: 6 }}>{t("延展幅度", "Amount")} {outpaintAmount}px</div>
              <input type="range" min={64} max={700} value={outpaintAmount} onChange={(e) => setOutpaintAmount(Number(e.target.value))} style={{ width: "100%", marginBottom: 12, accentColor: "var(--et-accent)" }} />
              <button onClick={() => { applyAITool("/api/ai-tool/outpaint", { imageUrl: img.url, direction: outpaintDir, amount: outpaintAmount }, img, "智能延展"); setShowOutpaintPanel(false); }}
                style={{ width: "100%", height: 32, background: "var(--et-accent)", border: "none", borderRadius: 7, color: "#fff", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("开始延展", "Expand")}</button>
            </div>
          );
        })()}

        {/* ── 裁剪 overlay ── */}
        {cropTarget && (
          <CropOverlay
            rect={screenRectOf(cropTarget)}
            onCancel={() => setCropTarget(null)}
            onConfirm={(crop) => { applyAITool("/api/ai-tool/crop", { imageUrl: cropTarget.url, ...crop }, cropTarget, "裁剪"); setCropTarget(null); }}
          />
        )}

        {/* ── 局部重绘 overlay (mask brush + prompt) ── */}
        {inpaintTarget && (
          <>
            <div style={{ position: "fixed", top: 22, left: "50%", transform: "translateX(-50%)", zIndex: 320 }} onMouseDown={(e) => e.stopPropagation()}>
              <input value={inpaintPrompt} onChange={(e) => setInpaintPrompt(e.target.value)} autoFocus
                placeholder={t("涂抹要重绘的区域，并描述新内容（如：换成红色 / 加个logo）", "Paint the area to repaint, then describe the change (e.g. red color / add logo)")}
                style={{ width: 360, padding: "9px 14px", background: "var(--et-surface-3)", border: "1px solid rgba(var(--et-accent-rgb),0.45)", borderRadius: 9, color: "var(--et-text)", fontSize: 12, outline: "none", fontFamily: "'Noto Sans SC', sans-serif", boxShadow: "0 8px 30px rgba(0,0,0,0.5)" }} />
            </div>
            <MaskBrush
              rect={screenRectOf(inpaintTarget)}
              naturalWidth={1024}
              naturalHeight={Math.round(1024 * (inpaintTarget.aspect || 0.75))}
              onCancel={() => setInpaintTarget(null)}
              onConfirm={(blob) => { if (!inpaintPrompt.trim()) { showToast(t("请先输入重绘描述", "Please enter a description first")); return; } runInpaint(inpaintTarget, blob, inpaintPrompt); }}
            />
          </>
        )}

        {/* ── Empty state ── */}
        {!selectedVideo && detailSections.length === 0 && canvasItems.length === 0 && (
          <div style={{ textAlign: "center", width: 440, maxWidth: "calc(100% - 32px)", padding: "0 16px", position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)" }} onClick={(e) => e.stopPropagation()}>
            <p style={{ color: "rgba(var(--et-ink-rgb),0.18)", fontSize: 13, fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 24 }}>
              {orchestration.isVideoMode ? t("输入场景描述，生成商业视频", "Describe the scene to generate a commercial video") : t("选择一种创作模式开始", "Choose a mode to get started")}
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {[
                { icon: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>, title: t("爆款图片", "Hero Image"), sub: t("一键生成爆款主图", "One-click bestseller hero"), color: "var(--et-accent)", onClick: () => { wf.setDeliverable("产品主图"); } },
                { icon: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>, title: t("视频生成", "Video"), sub: t("商业产品视频", "Commercial product video"), color: "#EE1D52", onClick: () => { wf.setEngine("视频生成"); wf.setDeliverable("主图视频"); } },
                { icon: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></svg>, title: t("详情图", "Detail Page"), sub: t("电商详情页设计", "E-commerce detail page"), color: "#3B82F6", onClick: () => { wf.setDeliverable("详情图"); } },
                { icon: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>, title: t("换背景", "Scene Swap"), sub: t("产品一键换背景", "One-click background swap"), color: "#10B981", onClick: () => { wf.setDeliverable("白底主图"); } },
              ].map((card, idx) => (
                <button key={idx} onClick={card.onClick}
                  style={{
                    position: "relative", overflow: "hidden",
                    padding: "18px 14px",
                    background: "linear-gradient(145deg, rgba(var(--et-ink-rgb),0.045) 0%, rgba(var(--et-ink-rgb),0.015) 100%)",
                    border: "1px solid rgba(var(--et-ink-rgb),0.07)", borderRadius: 16,
                    cursor: "pointer", textAlign: "left",
                    transition: "transform 0.22s cubic-bezier(0.2,0.8,0.3,1), box-shadow 0.22s, border-color 0.22s, background 0.22s",
                    display: "flex", flexDirection: "column", gap: 10,
                    boxShadow: isLightCanvas ? "0 2px 10px rgba(20,21,26,0.08)" : "0 2px 10px rgba(0,0,0,0.25)",
                  }}
                  onMouseEnter={(e) => {
                    const el = e.currentTarget as HTMLButtonElement;
                    el.style.transform = "translateY(-3px)";
                    el.style.background = `linear-gradient(145deg, ${card.color}14 0%, rgba(var(--et-ink-rgb),0.02) 60%)`;
                    el.style.borderColor = `${card.color}55`;
                    el.style.boxShadow = isLightCanvas ? `0 12px 30px rgba(20,21,26,0.14), 0 0 22px ${card.color}22` : `0 12px 32px rgba(0,0,0,0.45), 0 0 24px ${card.color}26`;
                    const chip = el.querySelector("[data-chip]") as HTMLElement | null;
                    if (chip) { chip.style.boxShadow = `0 0 20px ${card.color}50`; chip.style.background = `${card.color}28`; }
                    const arrow = el.querySelector("[data-arrow]") as HTMLElement | null;
                    if (arrow) { arrow.style.opacity = "1"; arrow.style.transform = "translateX(0)"; }
                  }}
                  onMouseLeave={(e) => {
                    const el = e.currentTarget as HTMLButtonElement;
                    el.style.transform = "translateY(0)";
                    el.style.background = "linear-gradient(145deg, rgba(var(--et-ink-rgb),0.045) 0%, rgba(var(--et-ink-rgb),0.015) 100%)";
                    el.style.borderColor = "rgba(var(--et-ink-rgb),0.07)";
                    el.style.boxShadow = isLightCanvas ? "0 2px 10px rgba(20,21,26,0.08)" : "0 2px 10px rgba(0,0,0,0.25)";
                    const chip = el.querySelector("[data-chip]") as HTMLElement | null;
                    if (chip) { chip.style.boxShadow = "none"; chip.style.background = `${card.color}18`; }
                    const arrow = el.querySelector("[data-arrow]") as HTMLElement | null;
                    if (arrow) { arrow.style.opacity = "0"; arrow.style.transform = "translateX(-4px)"; }
                  }}>
                  <div data-chip style={{ width: 38, height: 38, borderRadius: 11, background: `${card.color}18`, border: `1px solid ${card.color}30`, display: "flex", alignItems: "center", justifyContent: "center", color: card.color, transition: "box-shadow 0.22s, background 0.22s" }}>{card.icon}</div>
                  <div style={{ display: "flex", alignItems: "center", width: "100%" }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: isLightCanvas ? "rgba(var(--et-ink-rgb),0.92)" : "#fff", fontFamily: "'Noto Sans SC', sans-serif", marginBottom: 3 }}>{card.title}</div>
                      <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.35)", fontFamily: "'Noto Sans SC', sans-serif" }}>{card.sub}</div>
                    </div>
                    <span data-arrow style={{ color: card.color, fontSize: 14, opacity: 0, transform: "translateX(-4px)", transition: "opacity 0.22s, transform 0.22s", flexShrink: 0 }}>›</span>
                  </div>
                </button>
              ))}
            </div>
            {contextTrail && (
              <div style={{ marginTop: 16, padding: "8px 12px", background: "rgba(var(--et-accent-rgb),0.06)", border: "1px solid rgba(var(--et-accent-rgb),0.11)", borderRadius: 9, fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "left", lineHeight: 1.6 }}>
                <div style={{ fontWeight: 600, marginBottom: 3 }}>创作方向已配置</div><div>{contextTrail}</div>
              </div>
            )}
          </div>
        )}

        {/* ── Right-click context menu (复制/置顶/置底/删除) ── */}
        {contextMenu && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: "absolute",
              left: Math.min(contextMenu.x, (canvasRef.current?.clientWidth ?? 9999) - 168),
              top: Math.min(contextMenu.y, (canvasRef.current?.clientHeight ?? 9999) - 184),
              zIndex: 170, minWidth: 152, padding: 6,
              background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)",
              borderRadius: 10, backdropFilter: "blur(12px)", boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
            }}
          >
            {[
              { label: "复制", onClick: () => { commitHistory(); setCanvasItems((prev) => { const src = prev.find((it) => it.id === contextMenu.id); if (!src) return prev; return [...prev, { ...src, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, x: src.x + 24, y: src.y + 24 }]; }); } },
              { label: "置顶", onClick: () => { commitHistory(); setCanvasItems((prev) => { const i = prev.findIndex((it) => it.id === contextMenu.id); if (i < 0) return prev; const n = [...prev]; const [it] = n.splice(i, 1); n.push(it); return n; }); } },
              { label: "置底", onClick: () => { commitHistory(); setCanvasItems((prev) => { const i = prev.findIndex((it) => it.id === contextMenu.id); if (i < 0) return prev; const n = [...prev]; const [it] = n.splice(i, 1); n.unshift(it); return n; }); } },
              { label: "删除", danger: true, onClick: () => { commitHistory(); setCanvasItems((prev) => prev.filter((it) => it.id !== contextMenu.id)); setCanvasSelectedIds((prev) => { const n = new Set(prev); n.delete(contextMenu.id); return n; }); } },
            ].map((a) => (
              <button key={a.label}
                onClick={() => { a.onClick(); setContextMenu(null); }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.06)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                style={{ display: "flex", alignItems: "center", width: "100%", padding: "9px 12px", background: "transparent", border: "none", borderRadius: 7, color: a.danger ? "#ff6b6b" : "rgba(var(--et-ink-rgb),0.85)", fontSize: 13, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", textAlign: "left" }}>
                {a.label}
              </button>
            ))}
          </div>
        )}

        {/* ── Floating toolbar ── */}
        {!selectedVideo && detailSections.length === 0 && (
          <>
            <input ref={addImageInputRef} type="file" accept="image/*" style={{ display: "none" }}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) addImageToCanvasFromFile(f); e.target.value = ""; }} />

            {/* top-right: canvas actions (队列任务 / 邀请好友 / 图层 / 导出图片) */}
            <div style={{ position: "absolute", top: 16, right: 16, display: "flex", gap: 8, zIndex: 120 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ position: "relative" }}>
                <button onClick={() => setShowQueuePanel(!showQueuePanel)} title={t("队列任务", "Queue")}
                  style={{ height: 34, padding: "0 13px", display: "flex", alignItems: "center", gap: 6, background: showQueuePanel ? "rgba(var(--et-accent-rgb),0.2)" : "var(--et-surface)", border: showQueuePanel ? "1px solid rgba(var(--et-accent-rgb),0.4)" : "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 10, color: showQueuePanel ? accentActiveText : "rgba(var(--et-ink-rgb),0.72)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(8px)" }}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
                  {t("队列任务", "Queue")}
                </button>
                {showQueuePanel && <QueuePanel onClose={() => setShowQueuePanel(false)} />}
              </div>

              {/* ── 智能体步骤 panel toggle (Agent Mode) ── */}
              {(agentMode || agentSteps.length > 0 || agentStatus !== "idle") && (
                <div style={{ position: "relative" }}>
                  <button onClick={() => setAgentOpen((v) => !v)} title={t("智能体步骤", "Agent steps")}
                    style={{ height: 34, padding: "0 13px", display: "flex", alignItems: "center", gap: 6, background: agentOpen ? "rgba(var(--et-accent-rgb),0.2)" : "var(--et-surface)", border: agentOpen ? "1px solid rgba(var(--et-accent-rgb),0.4)" : "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 10, color: agentOpen ? accentActiveText : "rgba(var(--et-ink-rgb),0.72)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(8px)" }}>
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    {t("智能体", "Agent")}
                    {(agentStatus === "planning" || agentStatus === "running") && (
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--et-accent)", boxShadow: "0 0 6px var(--et-accent)" }} />
                    )}
                  </button>
                  <AgentTimeline
                    open={agentOpen}
                    status={agentStatus}
                    goal={agentGoal}
                    plan={agentPlan}
                    steps={agentSteps}
                    spentCredits={agentSpent}
                    maxCredits={agentMaxCredits}
                    estimatedCredits={agentEstimate}
                    balance={agentBalance}
                    needsConfirm={agentNeedsConfirm}
                    errorText={agentError}
                    onStop={stopAgentRun}
                    onConfirm={confirmAgentRun}
                    onCancel={cancelAgentRun}
                    onClose={() => setAgentOpen(false)}
                  />
                </div>
              )}

              <Link href="/agent/invite" style={{ textDecoration: "none" }}>
                <button title={t("邀请好友", "Invite")}
                  style={{ height: 34, padding: "0 13px", display: "flex", alignItems: "center", gap: 6, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 10, color: "rgba(var(--et-ink-rgb),0.72)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(8px)" }}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM19 8v6M22 11h-6" /></svg>
                  {t("邀请好友", "Invite")}
                </button>
              </Link>
              <button onClick={() => setShowLayerPanel((v) => !v)}
                style={{ height: 34, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: showLayerPanel ? "rgba(var(--et-accent-rgb),0.2)" : "var(--et-surface)", border: showLayerPanel ? "1px solid rgba(var(--et-accent-rgb),0.4)" : "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 10, color: showLayerPanel ? accentActiveText : "rgba(var(--et-ink-rgb),0.72)", fontSize: 12, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(8px)" }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
                {t("图层", "Layers")}
              </button>
              {(() => {
                const noExportable = canvasItems.filter((it) => (it.kind === "image" || it.kind === "video") && !it.hidden && !(it.kind === "image" && it.placeholder)).length === 0;
                return (
                  <button onClick={openCanvasExport} disabled={noExportable}
                    style={{ height: 34, padding: "0 14px", display: "flex", alignItems: "center", gap: 6, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 10, color: noExportable ? "rgba(var(--et-ink-rgb),0.28)" : "rgba(var(--et-ink-rgb),0.72)", fontSize: 12, cursor: noExportable ? "not-allowed" : "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(8px)" }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
                    {t("导出图片", "Export")}
                  </button>
                );
              })()}
            </div>

            {/* ── Layer panel (front → back) ── */}
            {showLayerPanel && (
              <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
                style={{ position: "absolute", top: 60, right: 16, width: 248, maxHeight: "calc(100% - 140px)", display: "flex", flexDirection: "column", zIndex: 118, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.1)", borderRadius: 12, backdropFilter: "blur(14px)", boxShadow: isLightCanvas ? "0 12px 40px rgba(20,21,26,0.14)" : "0 12px 40px rgba(0,0,0,0.55)", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "1px solid rgba(var(--et-ink-rgb),0.07)" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(var(--et-ink-rgb),0.82)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("图层", "Layers")} ({canvasItems.length})</span>
                  <button onClick={() => setShowLayerPanel(false)} style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 6, color: "rgba(var(--et-ink-rgb),0.4)", fontSize: 13, cursor: "pointer" }}>✕</button>
                </div>
                <div style={{ overflowY: "auto", padding: 6 }}>
                  {canvasItems.length === 0 && (
                    <div style={{ padding: "20px 12px", textAlign: "center", fontSize: 11, color: "rgba(var(--et-ink-rgb),0.3)", fontFamily: "'Noto Sans SC', sans-serif" }}>{t("画布为空", "Canvas is empty")}</div>
                  )}
                  {canvasItems.map((_unused, ri) => {
                    // Display front → back: front-most (last in array) at the top.
                    const arrIdx = canvasItems.length - 1 - ri;
                    const it = canvasItems[arrIdx];
                    const sel = canvasSelectedIds.has(it.id);
                    const name = it.kind === "text"
                      ? (it.text || t("文字", "Text")).slice(0, 14)
                      : it.kind === "video"
                        ? `${t("视频", "Video")} ${arrIdx + 1}`
                        : (it.sourcePrompt ? it.sourcePrompt.slice(0, 14) : `${t("图层", "Layer")} ${arrIdx + 1}`);
                    const isFront = arrIdx === canvasItems.length - 1;
                    const isBack = arrIdx === 0;
                    return (
                      <div key={it.id}
                        onClick={() => setCanvasSelectedIds(new Set([it.id]))}
                        style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 7px", marginBottom: 3, borderRadius: 8, cursor: "pointer", background: sel ? "rgba(var(--et-accent-rgb),0.2)" : "transparent", border: sel ? "1px solid rgba(var(--et-accent-rgb),0.4)" : "1px solid transparent" }}
                        onMouseEnter={(e) => { if (!sel) e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.05)"; }}
                        onMouseLeave={(e) => { if (!sel) e.currentTarget.style.background = "transparent"; }}>
                        {/* thumbnail */}
                        <div style={{ width: 30, height: 30, borderRadius: 5, flexShrink: 0, overflow: "hidden", background: "rgba(var(--et-ink-rgb),0.06)", display: "flex", alignItems: "center", justifyContent: "center", opacity: it.hidden ? 0.35 : 1 }}>
                          {it.kind === "image"
                            ? <img src={it.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            : it.kind === "video"
                              ? <svg width="14" height="14" viewBox="0 0 24 24" fill="rgba(var(--et-ink-rgb),0.6)" aria-hidden><path d="M8 5v14l11-7z" /></svg>
                              : <span style={{ fontSize: 14, fontWeight: 700, color: "rgba(var(--et-ink-rgb),0.6)" }}>T</span>}
                        </div>
                        <span style={{ flex: 1, fontSize: 11, color: it.hidden ? "rgba(var(--et-ink-rgb),0.35)" : "rgba(var(--et-ink-rgb),0.78)", fontFamily: "'Noto Sans SC', sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                        {/* visibility */}
                        <button title={it.hidden ? t("显示", "Show") : t("隐藏", "Hide")}
                          onClick={(e) => { e.stopPropagation(); commitHistory(); setCanvasItems((prev) => prev.map((ci) => ci.id === it.id ? { ...ci, hidden: !ci.hidden } : ci)); }}
                          style={{ width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 5, color: "rgba(var(--et-ink-rgb),0.5)", cursor: "pointer", flexShrink: 0 }}>
                          {it.hidden
                            ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                            : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                        </button>
                        {/* bring forward (↑) */}
                        <button title={t("上移一层", "Bring forward")} disabled={isFront}
                          onClick={(e) => { e.stopPropagation(); if (isFront) return; commitHistory(); setCanvasItems((prev) => { const n = [...prev]; [n[arrIdx], n[arrIdx + 1]] = [n[arrIdx + 1], n[arrIdx]]; return n; }); }}
                          style={{ width: 18, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: isFront ? "rgba(var(--et-ink-rgb),0.18)" : "rgba(var(--et-ink-rgb),0.5)", cursor: isFront ? "not-allowed" : "pointer", flexShrink: 0, fontSize: 12 }}>↑</button>
                        {/* send backward (↓) */}
                        <button title={t("下移一层", "Send backward")} disabled={isBack}
                          onClick={(e) => { e.stopPropagation(); if (isBack) return; commitHistory(); setCanvasItems((prev) => { const n = [...prev]; [n[arrIdx], n[arrIdx - 1]] = [n[arrIdx - 1], n[arrIdx]]; return n; }); }}
                          style={{ width: 18, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: isBack ? "rgba(var(--et-ink-rgb),0.18)" : "rgba(var(--et-ink-rgb),0.5)", cursor: isBack ? "not-allowed" : "pointer", flexShrink: 0, fontSize: 12 }}>↓</button>
                        {/* delete */}
                        <button title={t("删除", "Delete")}
                          onClick={(e) => { e.stopPropagation(); commitHistory(); setCanvasItems((prev) => prev.filter((ci) => ci.id !== it.id)); setCanvasSelectedIds((prev) => { const n = new Set(prev); n.delete(it.id); return n; }); }}
                          style={{ width: 18, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: "rgba(255,120,120,0.5)", cursor: "pointer", flexShrink: 0, fontSize: 11 }}>✕</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* center: design-tool pill — icon-based (Figma/Canva style) */}
            <div style={{ position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 2, padding: 5, zIndex: 100, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.09)", borderRadius: 12, backdropFilter: "blur(14px)", boxShadow: canvasCtrlShadow }}
              onClick={(e) => e.stopPropagation()}>
              {[
                { key: "select", title: t("选择 (V)", "Select (V)"), active: canvasTool === "select" && !spaceHeld, onClick: () => setCanvasTool("select"),
                  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 3l7.5 18 2.6-7.9L22 10.5 4 3z"/></svg> },
                { key: "hand", title: t("抓手 (空格)", "Pan (Space)"), active: canvasTool === "hand" || spaceHeld, onClick: () => setCanvasTool("hand"),
                  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 11V6.5a1.5 1.5 0 00-3 0V11m0-5.5v-2a1.5 1.5 0 00-3 0V11m0-6.5a1.5 1.5 0 00-3 0V13m9-2v-1a1.5 1.5 0 013 0v4a8 8 0 01-8 8h-1c-2.8 0-4.5-1.4-5.8-3.6L4.3 14.2a1.6 1.6 0 012.7-1.6L9 15"/></svg> },
                { key: "add", title: t("加图", "Add Image"), active: false, onClick: () => addImageInputRef.current?.click(),
                  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg> },
                { key: "text", title: t("文字 (T)", "Text (T)"), active: canvasTool === "text", onClick: () => setCanvasTool("text"),
                  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7V5h16v2M12 5v14M9 19h6"/></svg> },
              ].map((t) => (
                <button key={t.key} onClick={t.onClick} title={t.title}
                  onMouseEnter={(e) => { if (!t.active) e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = t.active ? "rgba(var(--et-accent-rgb),0.25)" : "transparent"; }}
                  style={{ width: 36, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: t.active ? "rgba(var(--et-accent-rgb),0.25)" : "transparent", border: "none", borderRadius: 8, color: t.active ? accentActiveText : "rgba(var(--et-ink-rgb),0.72)", cursor: "pointer", transition: "background 0.15s" }}>{t.icon}</button>
              ))}
              <div style={{ width: 1, height: 18, background: "rgba(var(--et-ink-rgb),0.1)", margin: "0 4px" }} />
              <button disabled={past.length === 0} onClick={undo} title={t("撤销 (⌘Z)", "Undo (⌘Z)")}
                onMouseEnter={(e) => { if (past.length > 0) e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 36, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: past.length === 0 ? "rgba(var(--et-ink-rgb),0.25)" : "rgba(var(--et-ink-rgb),0.72)", cursor: past.length === 0 ? "not-allowed" : "pointer", transition: "background 0.15s" }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 00-15-6.7L3 13"/></svg>
              </button>
              <button disabled={future.length === 0} onClick={redo} title={t("重做 (⇧⌘Z)", "Redo (⇧⌘Z)")}
                onMouseEnter={(e) => { if (future.length > 0) e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 36, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: future.length === 0 ? "rgba(var(--et-ink-rgb),0.25)" : "rgba(var(--et-ink-rgb),0.72)", cursor: future.length === 0 ? "not-allowed" : "pointer", transition: "background 0.15s" }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0115-6.7L21 13"/></svg>
              </button>
            </div>

            {/* bottom-left: unified zoom capsule */}
            <div style={{ position: "absolute", bottom: 16, left: 16, display: "flex", alignItems: "center", gap: 2, padding: 5, zIndex: 100, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.09)", borderRadius: 12, backdropFilter: "blur(14px)", boxShadow: canvasCtrlShadow }} onClick={(e) => e.stopPropagation()}>
              <button onClick={() => zoomByButton(-1)} title={t("缩小", "Zoom out")}
                onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 30, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.6)", fontSize: 16, cursor: "pointer", transition: "background 0.15s" }}>−</button>
              <button onClick={() => { setCanvasOffset({ x: 0, y: 0 }); setCanvasZoom(0.55); }} title={t("重置视图", "Reset view")}
                style={{ minWidth: 44, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.5)", fontSize: 11, cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif" }}>{Math.round(canvasZoom * 100)}%</button>
              <button onClick={() => zoomByButton(1)} title={t("放大", "Zoom in")}
                onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 30, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: "rgba(var(--et-ink-rgb),0.6)", fontSize: 16, cursor: "pointer", transition: "background 0.15s" }}>+</button>
              <div style={{ width: 1, height: 18, background: "rgba(var(--et-ink-rgb),0.1)", margin: "0 4px" }} />
              <button disabled={canvasItems.length === 0} title={t("清空画布", "Clear canvas")}
                onClick={() => { if (window.confirm(t("确定清空画布上的所有内容？(可撤销)", "Clear all canvas items? (undoable)"))) { commitHistory(); setCanvasItems([]); setCanvasSelectedIds(new Set()); } }}
                onMouseEnter={(e) => { if (canvasItems.length > 0) e.currentTarget.style.background = "rgba(var(--et-ink-rgb),0.07)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                style={{ width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 8, color: canvasItems.length === 0 ? "rgba(var(--et-ink-rgb),0.22)" : "rgba(var(--et-ink-rgb),0.5)", cursor: canvasItems.length === 0 ? "not-allowed" : "pointer", transition: "background 0.15s" }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6"/></svg>
              </button>
            </div>

            {/* bottom-right: 全选 / 取消全选 */}
            <button
              disabled={canvasItems.length === 0}
              onClick={(e) => { e.stopPropagation(); const all = canvasItems.filter((it) => !it.hidden); if (all.length > 0 && canvasSelectedIds.size === all.length) setCanvasSelectedIds(new Set()); else setCanvasSelectedIds(new Set(all.map((it) => it.id))); }}
              style={{ position: "absolute", bottom: 16, right: 70, height: 36, padding: "0 16px", zIndex: 100, background: "var(--et-surface)", border: "1px solid rgba(var(--et-ink-rgb),0.09)", borderRadius: 12, color: canvasItems.length === 0 ? "rgba(var(--et-ink-rgb),0.25)" : "rgba(var(--et-ink-rgb),0.75)", fontSize: 12, cursor: canvasItems.length === 0 ? "not-allowed" : "pointer", fontFamily: "'Noto Sans SC', sans-serif", backdropFilter: "blur(14px)", boxShadow: canvasCtrlShadow }}>
              {canvasItems.length > 0 && canvasSelectedIds.size === canvasItems.filter((it) => !it.hidden).length ? t("取消全选", "Deselect All") : t("全选", "Select All")}
            </button>
          </>
        )}
      </div>}

      {/* ── Mobile image/video fullscreen modal ── */}
      {isMobile && (mobileModalImage || mobileModalVideo) && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 900,
            background: "rgba(0,0,0,0.92)",
            display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center",
          }}
          onClick={() => { setMobileModalImage(null); setMobileModalVideo(null); }}
        >
          {mobileModalImage ? (
            <img
              src={mobileModalImage}
              alt="generated"
              style={{
                maxWidth: "96vw", maxHeight: "80vh",
                borderRadius: 10,
                objectFit: "contain",
                display: "block",
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : mobileModalVideo ? (
            <video
              src={mobileModalVideo}
              style={{ maxWidth: "96vw", maxHeight: "80vh", borderRadius: 10, display: "block" }}
              controls
              autoPlay
              playsInline
              onClick={(e) => e.stopPropagation()}
            />
          ) : null}
          {/* 继续编辑 from the mobile viewer — the ONLY edit path on mobile (no canvas).
              Parks this image + closes the modal + focuses the composer. */}
          {mobileModalImage && (
            <button
              onClick={(e) => { e.stopPropagation(); startEditFromResult(mobileModalImage); }}
              style={{
                marginTop: 22,
                padding: "10px 28px",
                background: "var(--et-accent)",
                border: "none",
                borderRadius: 999,
                color: "#fff",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 7,
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              {t("继续编辑这张图", "Continue editing")}
            </button>
          )}
          <button
            onClick={() => { setMobileModalImage(null); setMobileModalVideo(null); }}
            style={{
              marginTop: 12,
              padding: "8px 24px",
              background: "rgba(var(--et-ink-rgb),0.1)",
              border: "1px solid rgba(var(--et-ink-rgb),0.15)",
              borderRadius: 999,
              color: "rgba(var(--et-ink-rgb),0.7)",
              fontSize: 14,
              cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >
            关闭
          </button>
        </div>
      )}

      {/* ── Download settings modal ── */}
      {showDownloadModal && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 999,
            background: tokens.overlay, backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setShowDownloadModal(false)}
        >
          <div
            style={{
              background: tokens.card, border: `1px solid ${tokens.borderAlpha(0.1)}`,
              borderRadius: 16, padding: "28px 28px 24px", width: 320,
              boxShadow: mode === "light" ? "0 24px 80px rgba(26,26,46,0.16)" : "0 24px 80px rgba(0,0,0,0.8)",
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 15, fontWeight: 600, color: tokens.text, marginBottom: 20 }}>
              {pendingDownload === "canvas" ? "导出画布" : pendingDownload === "single" ? "高清下载" : "下载设置"}
            </div>

            {pendingDownload === "canvas" && (() => {
              const seg = (val: string, cur: string, set: () => void, label: string) => (
                <button key={val} onClick={set} style={{
                  flex: 1, height: 36, borderRadius: 8, cursor: "pointer", fontSize: 12, fontWeight: 500,
                  border: cur === val ? "1.5px solid var(--et-accent)" : "1px solid rgba(var(--et-ink-rgb),0.1)",
                  background: cur === val ? "rgba(var(--et-accent-rgb),0.18)" : "rgba(var(--et-ink-rgb),0.04)",
                  color: cur === val ? "#c4b5ff" : "rgba(var(--et-ink-rgb),0.55)", fontFamily: "'Noto Sans SC', sans-serif",
                }}>{label}</button>
              );
              return (
                <>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.4)", marginBottom: 8 }}>导出范围</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {seg("all", exportScope, () => setExportScope("all"), "整个画布")}
                      {seg("selected", exportScope, () => setExportScope("selected"), `仅选中 (${canvasSelectedIds.size})`)}
                    </div>
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.4)", marginBottom: 8 }}>导出方式</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {canvasHasVideo ? (
                        <button key="flatten" disabled title="画布含视频，只能打包每张" style={{
                          flex: 1, height: 36, borderRadius: 8, cursor: "not-allowed", fontSize: 12, fontWeight: 500,
                          border: "1px solid rgba(var(--et-ink-rgb),0.08)", background: "rgba(var(--et-ink-rgb),0.03)",
                          color: "rgba(var(--et-ink-rgb),0.28)", fontFamily: "'Noto Sans SC', sans-serif",
                        }}>合并为一张</button>
                      ) : (
                        seg("flatten", exportMode, () => setExportMode("flatten"), "合并为一张")
                      )}
                      {seg("zip", exportMode, () => setExportMode("zip"), "打包每张")}
                    </div>
                    {canvasHasVideo && (
                      <div style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.35)", marginTop: 6 }}>画布含视频，只能打包每张</div>
                    )}
                  </div>
                  {exportMode === "flatten" && downloadFormat !== "jpg" && (
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontSize: 11, color: "rgba(var(--et-ink-rgb),0.4)", marginBottom: 8 }}>背景</div>
                      <div style={{ display: "flex", gap: 8 }}>
                        {seg("white", exportBg, () => setExportBg("white"), "白色")}
                        {seg("transparent", exportBg, () => setExportBg("transparent"), "透明")}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {pendingDownload === "single" || pendingDownload === "canvas" ? (
              <div style={{ marginBottom: 24, borderRadius: 10, padding: "14px 14px 13px", background: "rgba(var(--et-accent-rgb),0.10)", border: "1px solid rgba(var(--et-accent-rgb),0.22)" }}>
                <div style={{ color: tokens.text, fontSize: 13, fontWeight: 600, marginBottom: 5 }}>{pendingDownload === "canvas" ? "所有图片自动生成 4× 高清图" : "自动生成 4× 高清图"}</div>
                <div style={{ color: tokens.textAlpha(0.5), fontSize: 11, lineHeight: 1.6 }}>AI 会先提升图片真实像素，再以 WebP 高清格式下载，兼顾清晰度与文件大小。</div>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: tokens.textAlpha(0.4), marginBottom: 8 }}>文件格式</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {(["jpg", "png", "webp"] as const).map(fmt => (
                      <button
                        key={fmt}
                        onClick={() => setDownloadFormat(fmt)}
                        style={{
                          flex: 1, height: 36, borderRadius: 8, cursor: "pointer",
                          fontSize: 12, fontWeight: 500,
                          border: downloadFormat === fmt ? "1.5px solid var(--et-accent)" : `1px solid ${tokens.borderAlpha(0.1)}`,
                          background: downloadFormat === fmt ? "rgba(var(--et-accent-rgb),0.18)" : tokens.textAlpha(0.04),
                          color: downloadFormat === fmt ? tokens.accentSoft : tokens.textAlpha(0.55),
                          fontFamily: "'Noto Sans SC', sans-serif",
                          textTransform: "uppercase",
                        }}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: 24 }}>
                  <div style={{ fontSize: 11, color: tokens.textAlpha(0.4), marginBottom: 8 }}>图片质量</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[{ label: "高质量", q: 90 }, { label: "标准", q: 75 }, { label: "压缩", q: 60 }].map(({ label, q }) => (
                      <button
                        key={q}
                        onClick={() => setDownloadQuality(q)}
                        style={{
                          flex: 1, height: 36, borderRadius: 8, cursor: "pointer",
                          fontSize: 12, fontWeight: 500,
                          border: downloadQuality === q ? "1.5px solid var(--et-accent)" : `1px solid ${tokens.borderAlpha(0.1)}`,
                          background: downloadQuality === q ? "rgba(var(--et-accent-rgb),0.18)" : tokens.textAlpha(0.04),
                          color: downloadQuality === q ? tokens.accentSoft : tokens.textAlpha(0.55),
                          fontFamily: "'Noto Sans SC', sans-serif",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={() => setShowDownloadModal(false)}
                style={{
                  flex: 1, height: 38, borderRadius: 8, cursor: "pointer",
                  border: `1px solid ${tokens.borderAlpha(0.1)}`,
                  background: tokens.textAlpha(0.04),
                  color: tokens.textAlpha(0.5), fontSize: 13,
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                取消
              </button>
              <button
                onClick={pendingDownload === "canvas" ? executeCanvasExport : executeDownload}
                style={{
                  flex: 2, height: 38, borderRadius: 8, cursor: "pointer",
                  border: "none",
                  background: "linear-gradient(135deg, var(--et-accent), var(--et-accent-soft))",
                  color: "#fff", fontSize: 13, fontWeight: 600,
                  fontFamily: "'Noto Sans SC', sans-serif",
                }}
              >
                {pendingDownload === "detail" ? `下载全部 (${detailSections.length}张)` : pendingDownload === "canvas" ? (exportMode === "zip" ? "生成高清图并打包" : "生成高清图并导出") : "生成高清图并下载"}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Hidden file input — multi-file; 视频生成 mode also accepts audio + video */}
      <input
        id="composer-media-upload"
        type="file"
        multiple
        accept={orchestration.isVideoMode ? "image/*,audio/*,video/*,.heic,.heif" : "image/*,.heic,.heif"}
        onChange={handleFileSelect}
        style={{ position: "fixed", top: -200, left: -200, width: 1, height: 1, opacity: 0 }}
      />

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes canvasDot { 0%, 100% { transform: scale(0.55); } 50% { transform: scale(1); } }
        @keyframes pulse-bar { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
        /* Indeterminate progress: a segment sweeps across the track. Used for video
           rendering where the provider returns no real % (honest, no fake number). */
        @keyframes indeterminate-slide {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(250%); }
        }
        /* Canvas skeleton placeholder: a soft purple band sweeps across the tile
           while the image generates; the bar eases toward (but never reaches) full
           so it stays honest until the real image swaps in. */
        @keyframes placeholderShimmer {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes placeholderProgress {
          0%   { width: 0%; }
          100% { width: 92%; }
        }
        [data-placeholder]:empty::before {
          content: attr(data-placeholder);
          color: rgba(var(--et-ink-rgb),0.18);
          font-size: 13px;
          pointer-events: none;
          line-height: 1.55;
        }
        ::-webkit-scrollbar { width: 0; height: 0; }
      `}</style>
    </div>
  );
}
