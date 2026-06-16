import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listAllPackages, createPackage, updatePackage } from "@/lib/admin-data";
import { writeAudit } from "@/lib/admin-audit";

// 订阅情况 — credit_packages 管理（topup + plan）。
//
// GET /api/admin/packages — 全部套餐。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const packages = await listAllPackages();
    return NextResponse.json({ packages });
  } catch (err) {
    console.error("[admin/packages] GET failed:", String(err));
    return NextResponse.json({ error: "套餐读取失败" }, { status: 500 });
  }
}

// POST /api/admin/packages — 新建套餐。
// body: { title, package_type:'topup'|'plan', price_fen, credits, sort?, active? }
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const { title, package_type, price_fen, credits, sort, active } = (body ?? {}) as Record<string, unknown>;
  if (
    typeof title !== "string" || !title.trim() ||
    (package_type !== "topup" && package_type !== "plan") ||
    typeof price_fen !== "number" || price_fen <= 0 ||
    typeof credits !== "number" || credits <= 0
  ) {
    return NextResponse.json({ error: "套餐字段不完整或非法" }, { status: 400 });
  }

  const pkg = await createPackage({
    title: title.trim(),
    package_type,
    price_fen: Math.floor(price_fen),
    credits: Math.floor(credits),
    sort: typeof sort === "number" ? Math.floor(sort) : 0,
    active: typeof active === "boolean" ? active : true,
  });
  if (!pkg) return NextResponse.json({ error: "创建失败" }, { status: 500 });

  await writeAudit("package-create", "package", pkg.id, { title: pkg.title, package_type, price_fen, credits });
  return NextResponse.json({ ok: true, package: pkg });
}

// PATCH /api/admin/packages — 编辑套餐。
// body: { id, title?, price_fen?, credits?, sort?, active? }
export async function PATCH(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const { id, title, price_fen, credits, sort, active } = (body ?? {}) as Record<string, unknown>;
  if (typeof id !== "string" || !id) {
    return NextResponse.json({ error: "缺少套餐 id" }, { status: 400 });
  }

  const updated = await updatePackage(id, {
    title: typeof title === "string" ? title : undefined,
    price_fen: typeof price_fen === "number" ? price_fen : undefined,
    credits: typeof credits === "number" ? credits : undefined,
    sort: typeof sort === "number" ? sort : undefined,
    active: typeof active === "boolean" ? active : undefined,
  });
  if (!updated) return NextResponse.json({ error: "更新失败（无有效字段或套餐不存在）" }, { status: 400 });

  await writeAudit("package-update", "package", id, { title, price_fen, credits, sort, active });
  return NextResponse.json({ ok: true, package: updated });
}
