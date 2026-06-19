import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import {
  getProject,
  saveProject,
  deleteProject,
  type SaveProjectPatch,
  type ProjectData,
} from "@/lib/projects-store";

export const maxDuration = 15;

// 单个项目的读 / 存 / 删 —— 全部 owner-scoped(只能动自己的项目)。写操作要求登录
// (未登录 → 401);读取未登录也 401(取一个具体项目属于已登录态)。数据层用 user_id
// 过滤,伪造/猜测他人 id 取不到、改不了、删不掉。

// GET /api/projects/[id] — 打开一个项目(完整 data)。
// 返回 { project: { data, title, thumbnail, favorite } | null }。非本人/不存在 → null。
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = resolveUserId(req);
    if (!userId) return NextResponse.json({ error: "未登录" }, { status: 401 });
    const { id } = await ctx.params;
    const project = await getProject(userId, id);
    return NextResponse.json({ project });
  } catch (err) {
    console.error("[projects/:id GET] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// PUT /api/projects/[id] — 部分 upsert。body { title?, thumbnail?, data?, favorite? }。
// 只写传了的字段;首次该 id 即创建。返回 { ok, project: ProjectMeta }(刷新后的卡片元数据)。
// 越权(id 已属他人)→ upsert 命中 0 行 → { ok: false }。
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = resolveUserId(req);
    if (!userId) return NextResponse.json({ error: "未登录" }, { status: 401 });
    const { id } = await ctx.params;

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "请求格式有误" }, { status: 400 });
    }

    // 只挑出合法类型的字段(忽略多余/类型错误的键,绝不 500)。
    const patch: SaveProjectPatch = {};
    if (typeof body.title === "string") patch.title = body.title.slice(0, 200);
    if (typeof body.thumbnail === "string") patch.thumbnail = body.thumbnail;
    if (typeof body.favorite === "boolean") patch.favorite = body.favorite;
    if (body.data && typeof body.data === "object" && !Array.isArray(body.data)) {
      patch.data = body.data as ProjectData;
    }

    const project = await saveProject(userId, id, patch);
    if (!project) return NextResponse.json({ ok: false }, { status: 200 }); // DB 降级 / 越权
    return NextResponse.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/:id PUT] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// DELETE /api/projects/[id] — 删除一个项目(owner-scoped,幂等)。
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = resolveUserId(req);
    if (!userId) return NextResponse.json({ error: "未登录" }, { status: 401 });
    const { id } = await ctx.params;
    await deleteProject(userId, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[projects/:id DELETE] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
