import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { applyCompliance, resolveIsFood } from "@/lib/compliance-guard";
import { isAllowedImageHost } from "@/lib/fal-media";
import {
  createPending,
  findByRequestId,
  markDone,
  markFailed,
  type GeneratedAsset,
} from "@/lib/generated-assets";
import { proxifyAll, resolveInput } from "@/lib/media-proxy";
import { editImagesMulti, getImageEditProviderMeta } from "@/lib/openai-image";
import { getPool } from "@/lib/pg";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  buildViralImagePrompt,
  isViralImageCount,
  isViralImageRatio,
  viralImageCost,
  viralImageSize,
} from "@/lib/viral-image-remake";

export const maxDuration = 180;

interface ViralImageBody {
  referenceImageUrl?: unknown;
  productImageUrls?: unknown;
  productBrief?: unknown;
  ratio?: unknown;
  numImages?: unknown;
  submissionId?: unknown;
  rightsConfirmed?: unknown;
}

function buildViralImageChargeRef(userId: string, submissionId: string): string {
  const digest = createHash("sha256")
    .update(`${userId}:${submissionId}`)
    .digest("hex").slice(0, 48);

  // 60 chars here and 67 after the refund prefix, below credit_ledger.ref VARCHAR(80).
  return `viral-image:${digest}`;
}

function badRequest(error: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...extra }, { status: 400 });
}

function duplicateResponse(asset: GeneratedAsset, cost: number): NextResponse {
  if (asset.status === "done") {
    return NextResponse.json({
      imageUrls: proxifyAll(asset.urls),
      assetId: asset.id,
      cost,
      reused: true,
    });
  }
  return NextResponse.json(
    {
      error: asset.status === "pending"
        ? "这次生成正在处理中，请勿重复提交"
        : "这次提交已失败，请重新点击生成",
    },
    { status: 409 },
  );
}

export async function POST(req: NextRequest) {
  try {
    let body: ViralImageBody;
    try {
      body = await req.json();
    } catch {
      return badRequest("请求格式不正确");
    }

    if (typeof body.referenceImageUrl !== "string" || !body.referenceImageUrl.trim()) {
      return badRequest("请先上传爆款参考图");
    }
    if (!Array.isArray(body.productImageUrls) || body.productImageUrls.length === 0) {
      return badRequest("请至少上传一张自己的商品图");
    }
    if (body.productImageUrls.length > 5) {
      return badRequest("商品图最多上传 5 张");
    }
    if (body.productImageUrls.some((url) => typeof url !== "string" || !url.trim())) {
      return badRequest("商品图地址不正确，请重新上传");
    }
    if (!isViralImageRatio(body.ratio)) {
      return badRequest("请选择正确的图片比例");
    }
    if (!isViralImageCount(body.numImages)) {
      return badRequest("单次可生成 1 到 4 张图片");
    }
    if (
      typeof body.submissionId !== "string" ||
      !/^[a-zA-Z0-9-]{8,80}$/.test(body.submissionId)
    ) {
      return badRequest("提交编号不正确，请刷新后重试");
    }
    if (body.rightsConfirmed !== true) {
      return badRequest("请先确认已获得素材使用授权");
    }

    const productBrief = typeof body.productBrief === "string"
      ? body.productBrief.trim().slice(0, 1200)
      : "";
    const guard = applyCompliance(productBrief, {
      isFood: resolveIsFood(productBrief),
    });
    if (!guard.ok) {
      return badRequest(
        guard.errorMessage ?? "内容存在合规风险，请调整后重试",
        { complianceIssues: guard.issues },
      );
    }

    const referenceImageUrl = resolveInput(body.referenceImageUrl.trim());
    const productImageUrls = body.productImageUrls.map((url) => resolveInput(url.trim()));
    for (const url of [referenceImageUrl, ...productImageUrls]) {
      if (!isAllowedImageHost(url)) {
        return badRequest("素材地址不可用，请重新上传");
      }
    }

    const session = await resolveActiveUserSession(req);
    const userId = session.ok ? session.userId : process.env.DEV_USER_ID || null;
    if (!userId) return inactiveSessionResponse(session);

    const cost = viralImageCost(body.numImages);
    const chargeReason = "ai-tool:viral-image";
    const chargeRef = buildViralImageChargeRef(userId, body.submissionId);

    const existing = await findByRequestId(chargeRef);
    if (existing && existing.user_id === userId) return duplicateResponse(existing, cost);

    let charge;
    try {
      charge = await chargeForGeneration(userId, cost, chargeReason, chargeRef);
    } catch (error) {
      if (error instanceof GuardInsufficient) {
        return insufficientCreditsResponse(error.balance, error.needed);
      }
      throw error;
    }

    let asset: GeneratedAsset | null = null;
    try {
      const prompt = buildViralImagePrompt({
        productBrief: guard.text,
        ratio: body.ratio,
      });
      const imageProvider = await getImageEditProviderMeta("ai-tool");
      asset = await createPending({
        userId,
        kind: "image",
        provider: imageProvider.provider,
        requestId: chargeRef,
        model: imageProvider.model,
        cost: charge.charged ? cost : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason,
        promptPreview: productBrief.slice(0, 280) || "爆款图片复刻",
        context: JSON.stringify({ surface: "agent-aiTool-viral-image" }),
        meta: {
          ratio: body.ratio,
          numImages: body.numImages,
          referenceRole: "visual-blueprint",
          productImageCount: productImageUrls.length,
        },
      });
      if (getPool() && !asset) throw new Error("Failed to persist pending viral image asset");

      const imageUrls = await editImagesMulti({
        prompt,
        imageUrls: [referenceImageUrl, ...productImageUrls],
        size: viralImageSize(body.ratio),
        quality: "high",
        n: body.numImages,
        outputFormat: "png",
        inputFidelity: "high",
        providerScope: "ai-tool",
      });
      if (imageUrls.length !== body.numImages) {
        throw new Error("No image or incomplete image set returned");
      }

      if (asset) {
        const persisted = await markDone(asset.id, imageUrls, { thumbnailUrl: imageUrls[0] });
        if (!persisted) throw new Error("Failed to persist viral image results");
      }

      return NextResponse.json({
        imageUrls: proxifyAll(imageUrls),
        assetId: asset?.id ?? null,
        cost,
        complianceIssues: guard.issues,
      });
    } catch (error) {
      if (asset?.id) await markFailed(asset.id, error instanceof Error ? error.message : String(error));
      await charge.refund();
      throw error;
    }
  } catch (error) {
    console.error("[viral-image] generation failed:", error);
    return safeErrorResponse(error);
  }
}
