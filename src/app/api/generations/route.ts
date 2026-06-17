import { NextRequest, NextResponse } from "next/server";
import { loadGenerations, saveGeneration } from "@/lib/supabase-generations";

// 生成历史（gallery）API —— 把原本在客户端直连数据库的读写，收敛到服务端。
//
// 背景：旧版 src/lib/supabase-generations.ts 用 anon-key Supabase client，可在浏览器
// 直接调用；迁到 self-hosted PG（node-postgres，仅服务端）后，浏览器无法直连本机 PG，
// 故新增此薄路由作为服务端边界。两个 /agent 页面（inspiration / asset）改为 fetch 它。
//
// Auth: 已在 src/proxy.ts PROTECTED_PREFIXES 注册（需 szyqai_auth cookie），与调用它的
// /agent 页面同一道门。
//
// 全部尽力而为：底层数据层在 DB 不可用 / 出错时返回 []/no-op（不抛），故此处不会 500-loop。

// GET /api/generations — 最近 50 条生成历史（倒序）。
export async function GET() {
  const items = await loadGenerations();
  return NextResponse.json({ generations: items });
}

// POST /api/generations — 保存一条生成历史（fire-and-forget；客户端不依赖返回体）。
export async function POST(req: NextRequest) {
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
  const images = Array.isArray(raw.images) ? raw.images.filter((u): u is string => typeof u === "string") : undefined;
  const videoUrl = typeof raw.videoUrl === "string" ? raw.videoUrl : undefined;

  try {
    await saveGeneration({
      thumbnailUrl: raw.thumbnailUrl,
      mediaType: raw.mediaType,
      promptPreview,
      images,
      videoUrl,
      context,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[generations] POST failed:", String(err));
    return NextResponse.json({ error: "保存失败" }, { status: 500 });
  }
}
