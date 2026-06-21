import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listProviders, replaceProviders, type ProviderRecord } from "@/lib/llm-config";
import { writeAudit } from "@/lib/admin-audit";

// ── /api/admin/llm-config ────────────────────────────────────────────────────
// 后台「LLM 提供商」管理。GET 列出（带 hasKey、绝不返回明文密钥）；PUT 整表替换。
// chatCompletionWithFallback 按 order 走启用的提供商并自动故障转移。

// GET → { providers: [{ id,label,baseURL,model,apiKeyEnv,enabled,order,hasKey }] }
export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const providers = await listProviders();
    return NextResponse.json({ providers });
  } catch (err) {
    console.error("[admin/llm-config] GET failed:", String(err));
    return NextResponse.json({ error: "LLM 配置读取失败" }, { status: 500 });
  }
}

// PUT body { providers: [...] } → 整表替换，返回替换后的列表（admin-safe）。
// 客户端发送完整有序集合；缺省的项即删除。明文 key 永不被接收/存储。
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }

  const raw = (body as { providers?: unknown })?.providers;
  if (!Array.isArray(raw)) {
    return NextResponse.json({ error: "缺少 providers 数组" }, { status: 400 });
  }

  // Shallow-validate each entry to a partial record; the data layer normalizes
  // + derives order from position. We strip any incoming apiKey/hasKey here so a
  // secret can never reach the store.
  const input: Array<Partial<ProviderRecord>> = raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      id: typeof o.id === "string" ? o.id : undefined,
      label: typeof o.label === "string" ? o.label : undefined,
      baseURL: typeof o.baseURL === "string" ? o.baseURL : undefined,
      model: typeof o.model === "string" ? o.model : undefined,
      apiKeyEnv: typeof o.apiKeyEnv === "string" ? o.apiKeyEnv : undefined,
      enabled: typeof o.enabled === "boolean" ? o.enabled : undefined,
      order: typeof o.order === "number" ? o.order : undefined,
    };
  });

  try {
    const providers = await replaceProviders(input);
    // Audit: record count + the (non-secret) ids/models/enabled so the log shows
    // what the config became — never the keys.
    await writeAudit("llm-config-update", "llm-provider", null, {
      count: providers.length,
      providers: providers.map((p) => ({
        id: p.id,
        model: p.model,
        baseURL: p.baseURL,
        apiKeyEnv: p.apiKeyEnv,
        enabled: p.enabled,
        order: p.order,
      })),
    });
    return NextResponse.json({ providers });
  } catch (err) {
    console.error("[admin/llm-config] PUT failed:", String(err));
    return NextResponse.json({ error: "LLM 配置保存失败" }, { status: 500 });
  }
}
