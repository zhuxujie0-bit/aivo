import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  MEDIA_PROVIDER_USE_CASES,
  MEDIA_PROVIDER_VENDORS,
  listMediaProviders,
  replaceMediaProviders,
  type MediaProviderRecord,
  type MediaProviderUseCase,
  type MediaProviderVendor,
} from "@/lib/media-provider-config";
import { writeAudit } from "@/lib/admin-audit";

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const providers = await listMediaProviders();
    return NextResponse.json({ providers });
  } catch (err) {
    console.error("[admin/media-providers] GET failed:", String(err));
    return NextResponse.json({ error: "AI 模型接入配置读取失败" }, { status: 500 });
  }
}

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

  const input: Array<Partial<MediaProviderRecord>> = raw.map((row) => {
    const obj = (row ?? {}) as Record<string, unknown>;
    const useCase = typeof obj.useCase === "string" && MEDIA_PROVIDER_USE_CASES.includes(obj.useCase as MediaProviderUseCase)
      ? (obj.useCase as MediaProviderUseCase)
      : undefined;
    const provider = typeof obj.provider === "string" && MEDIA_PROVIDER_VENDORS.includes(obj.provider as MediaProviderVendor)
      ? (obj.provider as MediaProviderVendor)
      : undefined;
    return {
      id: typeof obj.id === "string" ? obj.id : undefined,
      label: typeof obj.label === "string" ? obj.label : undefined,
      useCase,
      provider,
      model: typeof obj.model === "string" ? obj.model : undefined,
      baseURL: typeof obj.baseURL === "string" ? obj.baseURL : undefined,
      apiKeyEnv: typeof obj.apiKeyEnv === "string" ? obj.apiKeyEnv : undefined,
      enabled: typeof obj.enabled === "boolean" ? obj.enabled : undefined,
      order: typeof obj.order === "number" ? obj.order : undefined,
    };
  });

  try {
    const providers = await replaceMediaProviders(input);
    await writeAudit("media-provider-update", "media-provider", null, {
      count: providers.length,
      providers: providers.map((provider) => ({
        id: provider.id,
        label: provider.label,
        useCase: provider.useCase,
        provider: provider.provider,
        model: provider.model,
        baseURL: provider.baseURL,
        apiKeyEnv: provider.apiKeyEnv,
        enabled: provider.enabled,
        order: provider.order,
        hasKey: provider.hasKey,
      })),
    });
    return NextResponse.json({ providers });
  } catch (err) {
    console.error("[admin/media-providers] PUT failed:", String(err));
    return NextResponse.json({ error: "AI 模型接入配置保存失败" }, { status: 500 });
  }
}
