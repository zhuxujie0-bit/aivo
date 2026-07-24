import { NextRequest, NextResponse } from "next/server";
import {
  findByIdForUser,
  resolveUserId,
  updateDoneAssetForUser,
} from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import {
  parseSpokespersonBackground,
  recomposeForeground,
  type BackgroundProcessingMeta,
} from "@/lib/spokesperson-background";

export const maxDuration = 120;

async function loadOwnerAsset(req: NextRequest, assetId: string) {
  const userId = await resolveUserId(req);
  if (!userId) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) } as const;
  const asset = await findByIdForUser(assetId, userId);
  if (!asset) return { error: NextResponse.json({ error: "未找到该数字人资产" }, { status: 404 }) } as const;
  if (asset.kind !== "video" || asset.status !== "done") {
    return { error: NextResponse.json({ error: "该资产暂不可调整" }, { status: 409 }) } as const;
  }
  const meta = asset.meta as BackgroundProcessingMeta;
  if (!meta.foregroundUrl || !meta.spokespersonBackground) {
    return { error: NextResponse.json({ error: "该视频没有可复用的人物图层" }, { status: 409 }) } as const;
  }
  const background = parseSpokespersonBackground(meta.spokespersonBackground);
  if (background.mode === "original") {
    return { error: NextResponse.json({ error: "保留原背景的视频无需重新合成" }, { status: 400 }) } as const;
  }
  return { userId, asset, meta, background } as const;
}

export async function GET(req: NextRequest) {
  try {
    const assetId = new URL(req.url).searchParams.get("assetId")?.trim();
    if (!assetId) return NextResponse.json({ error: "缺少 assetId" }, { status: 400 });
    const loaded = await loadOwnerAsset(req, assetId);
    if ("error" in loaded) return loaded.error;
    return NextResponse.json({
      assetId: loaded.asset.id,
      videoUrl: proxify(loaded.asset.urls[0]),
      chromaKeyUrl: proxify(loaded.meta.chromaKeyUrl),
      composition: loaded.meta.composition,
      background: loaded.background,
    });
  } catch (error) {
    console.error("[spokesperson/recompose] GET failed:", error);
    return safeErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { assetId?: unknown };
    if (typeof body.assetId !== "string" || !body.assetId.trim()) {
      return NextResponse.json({ error: "缺少 assetId" }, { status: 400 });
    }
    const loaded = await loadOwnerAsset(req, body.assetId.trim());
    if ("error" in loaded) return loaded.error;

    // A background replacement must stay faithful to the source clip: retain its
    // canvas, subject scale, and subject position.  In particular, never route a
    // saved result back through the legacy 720×1280 smart-layout compositor.
    const result = await recomposeForeground(
      loaded.meta.foregroundUrl!,
      loaded.background,
      undefined,
      loaded.meta.lipsyncVideoUrl,
    );
    const updated = await updateDoneAssetForUser(
      loaded.asset.id,
      loaded.userId,
      [result.videoUrl],
      {
        finalUrl: result.videoUrl,
        chromaKeyUrl: result.chromaKeyUrl,
        alphaBounds: result.alphaBounds,
        composition: result.composition,
      },
    );
    if (!updated) {
      return NextResponse.json({ error: "调整结果保存失败，请稍后重试" }, { status: 503 });
    }
    return NextResponse.json({
      assetId: updated.id,
      videoUrl: proxify(updated.urls[0]),
      chromaKeyUrl: proxify(
        typeof updated.meta.chromaKeyUrl === "string" ? updated.meta.chromaKeyUrl : result.chromaKeyUrl,
      ),
      composition: updated.meta.composition ?? result.composition,
    });
  } catch (error) {
    console.error("[spokesperson/recompose] POST failed:", error);
    return safeErrorResponse(error);
  }
}
