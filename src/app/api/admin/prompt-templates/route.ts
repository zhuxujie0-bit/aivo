import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  getDefaultTemplates,
  getOverrides,
  setOverrides,
  type TemplateOverride,
} from "@/lib/prompt-overrides";
import { writeAudit } from "@/lib/admin-audit";

// ── /api/admin/prompt-templates ──────────────────────────────────────────────
// 后台「提示词模板」管理。GET 返回 { defaults, overrides }（defaults 来自代码常量，
// overrides 来自存储）；PUT 整表替换 overrides（某项缺省即恢复默认）。

// GET → { defaults: DefaultTemplate[], overrides: TemplateOverride[] }
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const [defaults, overrides] = await Promise.all([
      Promise.resolve(getDefaultTemplates()),
      getOverrides(),
    ]);
    return NextResponse.json({ defaults, overrides });
  } catch (err) {
    console.error("[admin/prompt-templates] GET failed:", String(err));
    return NextResponse.json({ error: "模板读取失败" }, { status: 500 });
  }
}

// PUT body { overrides: [...] } → 整表替换，返回替换后的 overrides。
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const raw = (body as { overrides?: unknown })?.overrides;
  if (!Array.isArray(raw)) {
    return NextResponse.json({ error: "缺少 overrides 数组" }, { status: 400 });
  }

  const input: Array<Partial<TemplateOverride>> = raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      type: o.type as TemplateOverride["type"] | undefined,
      platform: typeof o.platform === "string" ? o.platform : undefined,
      lang: typeof o.lang === "string" ? o.lang : undefined,
      value: typeof o.value === "string" ? o.value : undefined,
    };
  });

  try {
    const overrides = await setOverrides(input);
    await writeAudit("prompt-template-update", "prompt-override", null, {
      count: overrides.length,
      keys: overrides.map((o) => ({ type: o.type, platform: o.platform, lang: o.lang })),
    });
    return NextResponse.json({ overrides });
  } catch (err) {
    console.error("[admin/prompt-templates] PUT failed:", String(err));
    return NextResponse.json({ error: "模板保存失败" }, { status: 500 });
  }
}
