import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { writeAudit } from "@/lib/admin-audit";
import { getShowcase, saveShowcase } from "@/lib/showcase-store";
import { DEFAULT_SHOWCASE, type ShowcaseCard } from "@/lib/showcase-content";

// 后台「展示画廊」编辑器读写端点。/api/admin/* 已由 proxy.ts 在边缘拦截，
// 每个 handler 仍调 requireAdmin() 服务端复核（防御纵深）。

// GET /api/admin/showcase — 编辑器载入当前卡片（缺失则种子默认）。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const cards = await getShowcase();
    return NextResponse.json({ cards });
  } catch (err) {
    console.error("[admin/showcase] GET failed:", String(err));
    // 仍回种子默认，让编辑器可用。
    return NextResponse.json({ cards: DEFAULT_SHOWCASE });
  }
}

// 卡片 src 既可能是 /api/upload 产出的 http(s) CDN url，也可能是 /public 下的
// 根相对资源（如 /enterprise/xxx.jpg，种子默认即如此）。两者放行，其余一律剔除，
// 避免存入 javascript:/data: 等危险协议。
function safeSrc(u: unknown): string {
  if (typeof u !== "string") return "";
  const s = u.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  // 根相对的本地静态资源（单个前导斜杠，排除 //host 协议相对 url）。
  if (/^\/(?!\/)/.test(s)) return s;
  return "";
}

// ratio 钳到合理区间（瀑布流列高靠它），非数字回退 1.0。
function safeRatio(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1.0;
  return Math.min(3, Math.max(0.3, n));
}

// 服务端规整整组卡片：逐卡裁剪字段，保证写入的是结构完整、类型正确的数组。
// 编辑器是结构化表单，但仍在服务端校验/裁剪一遍（不信任客户端）。src 非法的卡片直接丢弃。
function sanitize(input: unknown): ShowcaseCard[] {
  if (!Array.isArray(input)) return DEFAULT_SHOWCASE;
  const out: ShowcaseCard[] = [];
  for (const raw of input) {
    const c = (raw ?? {}) as Partial<ShowcaseCard>;
    const src = safeSrc(c.src);
    if (!src) continue; // 没有合法图片地址的卡片无意义，丢弃。
    const card: ShowcaseCard = { src, ratio: safeRatio(c.ratio) };
    if (typeof c.caption === "string" && c.caption.trim()) card.caption = c.caption;
    if (c.video === true) card.video = true;
    // videoSrc 与 src 同规则：仅放行 http(s) / 根相对资源，剔除 javascript:/data: 等。
    const videoSrc = safeSrc(c.videoSrc);
    if (videoSrc) card.videoSrc = videoSrc;
    out.push(card);
  }
  return out;
}

// PUT /api/admin/showcase — 覆盖保存整组卡片。
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  // 兼容 { cards: [...] } 或直接 [...]。
  const payload =
    body && typeof body === "object" && "cards" in (body as Record<string, unknown>)
      ? (body as { cards: unknown }).cards
      : body;

  const clean = sanitize(payload);
  const ok = await saveShowcase(clean);
  if (!ok) {
    return NextResponse.json(
      { error: "保存失败（请确认 0010_showcase_content 迁移已执行 / 数据库可用）" },
      { status: 500 },
    );
  }

  await writeAudit("showcase-update", "showcase_content", "default", {
    cards: clean.length,
    videos: clean.filter((c) => c.video).length,
  });
  return NextResponse.json({ ok: true, cards: clean });
}
