import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listModelConfigs, updateModelConfig } from "@/lib/model-configs";
import { writeAudit } from "@/lib/admin-audit";

// GET /api/admin/models — 模型列表 + 成本 + 启停。
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const models = await listModelConfigs();
    return NextResponse.json({ models });
  } catch (err) {
    console.error("[admin/models] GET failed:", String(err));
    return NextResponse.json({ error: "模型读取失败" }, { status: 500 });
  }
}

// PATCH /api/admin/models — 更新某模型 { key, cost?, enabled?, label?, sort? }
export async function PATCH(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const { key, cost, enabled, label, sort } = (body ?? {}) as {
    key?: unknown; cost?: unknown; enabled?: unknown; label?: unknown; sort?: unknown;
  };
  if (typeof key !== "string" || !key) {
    return NextResponse.json({ error: "缺少模型 key" }, { status: 400 });
  }

  const updated = await updateModelConfig(key, {
    cost: typeof cost === "number" ? cost : undefined,
    enabled: typeof enabled === "boolean" ? enabled : undefined,
    label: typeof label === "string" ? label : undefined,
    sort: typeof sort === "number" ? sort : undefined,
  });
  if (!updated) return NextResponse.json({ error: "更新失败（无有效字段或模型不存在）" }, { status: 400 });

  await writeAudit("model-update", "model", key, { cost, enabled, label, sort });
  return NextResponse.json({ ok: true, model: updated });
}
