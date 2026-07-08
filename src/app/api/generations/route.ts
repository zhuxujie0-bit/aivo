import { NextRequest, NextResponse } from "next/server";
import {
  resolveUserId,
  listForUser,
  createPending,
  markDone,
  markDoneForUser,
} from "@/lib/generated-assets";
import { listDoneLocalClipGenerations } from "@/lib/local-clip-jobs";
import type { Generation } from "@/lib/generations";

// 生成历史（gallery / 我的资产）API —— 现在按 user 作用域读写 generated_assets。
//
// 背景（修复点）：旧版底层 supabase-generations.ts 用 anon-key、insert 不带 user_id、
// loadGenerations 取最近 50 条且「不按 user 过滤」（跨用户隐私泄露）。改为：
//   · GET  → listForUser(userId)：只返回「当前登录用户」自己的、已完成（done）的资产。
//   · POST → 仍保留为兜底（user 作用域 createPending+markDone）；但图片/视频生成现已在
//            服务端持久化（generate-stream 同步落库、video 提交即 createPending + 由
//            video-status / sweeper 捕获），客户端不再调用它，故正常流量下此 POST 为空载。
//
// Auth: /api/generations 已在 src/proxy.ts PROTECTED_PREFIXES（需 szyqai_auth），
// 与调用它的 /agent 页面同一道门；userId 由 engintel_uid / szyqai_user_id cookie 解析。
//
// 全部尽力而为：数据层在 DB 不可用 / 出错时返回 []/null（不抛），故此处不会 500-loop。

// GET /api/generations — 当前用户最近 50 条「已完成」生成（倒序）。
export async function GET(req: NextRequest) {
  const userId = resolveUserId(req);
  const items = await listForUser(userId);
  const localClipItems = process.env.NODE_ENV === "development"
    ? await listDoneLocalClipGenerations(50)
    : [];
  return NextResponse.json({ generations: mergeGenerationItems(items, localClipItems) });
}

function mergeGenerationItems(primary: Generation[], fallback: Generation[]): Generation[] {
  const seen = new Set<string>();
  return [...fallback, ...primary].filter((item) => {
    const key = item.video_url || item.images[0] || item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// POST /api/generations — 兜底保存一条（user 作用域）。客户端默认不再调用。
export async function POST(req: NextRequest) {
  const userId = resolveUserId(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式有误" }, { status: 400 });
  }

  const raw = body as {
    thumbnailUrl?: unknown;
    mediaType?: unknown;
    promptPreview?: unknown;
    images?: unknown;
    videoUrl?: unknown;
    videoUrls?: unknown;
    context?: unknown;
  };

  // 最小校验：必填字段类型正确，否则 400（绝不 500）。
  if (typeof raw.thumbnailUrl !== "string" || !raw.thumbnailUrl) {
    return NextResponse.json({ error: "缺少 thumbnailUrl" }, { status: 400 });
  }
  if (raw.mediaType !== "image" && raw.mediaType !== "video") {
    return NextResponse.json({ error: "mediaType 非法" }, { status: 400 });
  }
  const promptPreview = typeof raw.promptPreview === "string" ? raw.promptPreview : "";
  const context = typeof raw.context === "string" ? raw.context : "";
  const images = Array.isArray(raw.images)
    ? raw.images.filter((u): u is string => typeof u === "string")
    : [];
  const videoUrl = typeof raw.videoUrl === "string" ? raw.videoUrl : undefined;
  const videoUrls = Array.isArray(raw.videoUrls)
    ? raw.videoUrls.filter((u): u is string => typeof u === "string" && !!u)
    : [];
  const urls = raw.mediaType === "video"
    ? (videoUrls.length > 0 ? videoUrls : (videoUrl ? [videoUrl] : []))
    : images;

  try {
    // user 作用域落一条 done 行（cost 0 / 无 charge_ref —— 此路径不参与扣费对账）。
    const pending = await createPending({
      userId,
      kind: raw.mediaType,
      promptPreview: promptPreview.slice(0, 280),
      context,
    });
    if (pending) await markDone(pending.id, urls, { thumbnailUrl: raw.thumbnailUrl });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[generations] POST failed:", String(err));
    return NextResponse.json({ error: "保存失败" }, { status: 500 });
  }
}

// PATCH /api/generations — 客户端在「视频生成完成（含字幕叠加后的 finalVideoUrl）」时，
// 用提交时拿到的 assetId 把那条 pending 行标记为 done（带最终 URL）。这样：
//   · 用户留在页面 → 客户端先 markDone（拿到的是叠加后的成片），成为最终结果；
//   · 用户提前离开 → video-status 轮询 / sweeper 兜底 markDone（原始成片，无字幕）。
// status-guard 保证只 markDone 一次（谁先到谁赢），故绝不重复落库。owner-scoped 防越权。
export async function PATCH(req: NextRequest) {
  const userId = resolveUserId(req);
  if (!userId) return NextResponse.json({ ok: false }, { status: 200 }); // 降级：未登录不落库

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式有误" }, { status: 400 });
  }
  const raw = body as { assetId?: unknown; url?: unknown; urls?: unknown; thumbnailUrl?: unknown };
  if (typeof raw.assetId !== "string" || !raw.assetId) {
    return NextResponse.json({ error: "缺少 assetId" }, { status: 400 });
  }
  const urls = Array.isArray(raw.urls)
    ? raw.urls.filter((u): u is string => typeof u === "string" && !!u)
    : [];
  const singleUrl = typeof raw.url === "string" ? raw.url : "";
  const finalUrls = urls.length > 0 ? urls : (singleUrl ? [singleUrl] : []);
  if (finalUrls.length === 0) return NextResponse.json({ error: "缺少 url" }, { status: 400 });
  const thumbnailUrl = typeof raw.thumbnailUrl === "string" ? raw.thumbnailUrl : undefined;

  try {
    // markDoneForUser 是 status-guarded + owner-scoped：行已被 sweeper 抢先完成 / 非本人
    // / DB 不可用 → 返回 null，此处仍回 ok（幂等，前端不依赖返回体）。
    await markDoneForUser(raw.assetId, userId, finalUrls, { thumbnailUrl });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[generations] PATCH failed:", String(err));
    return NextResponse.json({ error: "保存失败" }, { status: 500 });
  }
}
