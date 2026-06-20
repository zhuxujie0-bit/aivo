import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { probeAll } from "@/lib/model-health";

// ── /api/admin/model-health ──────────────────────────────────────────────────
// 后台「模型健康」面板。GET 并行探测每个 LLM 提供商（1 token 补全）、fal 图像
// （廉价存活探测，非真实生成）、视频(Ark 鉴权/状态，非提交视频）。只读，不计费。

export const maxDuration = 30; // probes are <5s each, parallel; ample headroom.

// GET → { checks: [{ id, kind, ok, latencyMs, error }] }
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const checks = await probeAll();
    return NextResponse.json({ checks });
  } catch (err) {
    // probeAll() is designed never to throw, but guard anyway so the panel gets
    // a clean 500 rather than an unhandled rejection.
    console.error("[admin/model-health] GET failed:", String(err));
    return NextResponse.json({ error: "健康探测失败" }, { status: 500 });
  }
}
