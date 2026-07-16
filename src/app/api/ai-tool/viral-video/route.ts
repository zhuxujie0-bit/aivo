import { NextRequest, NextResponse } from "next/server";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
  resolveUserId,
} from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { isAllowedImageHost } from "@/lib/fal-media";
import { createPending } from "@/lib/generated-assets";
import { resolveInput } from "@/lib/media-proxy";
import { verifyViralVideoQuote } from "@/lib/viral-video-quote";
import { getViralVideoProvider } from "@/lib/viral-video-provider";
import type { MotionOrientation } from "@/lib/viral-video-motion";
import { sealVideoToken } from "@/lib/video-token";

export const maxDuration = 60;

interface ViralVideoBody {
  videoUrl?: unknown;
  imageUrl?: unknown;
  orientation?: unknown;
  keepOriginalSound?: unknown;
  prompt?: unknown;
  quoteToken?: unknown;
  submissionId?: unknown;
  rightsConfirmed?: unknown;
}

function badRequest(error: string): NextResponse {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(req: NextRequest) {
  try {
    let body: ViralVideoBody;
    try {
      body = await req.json();
    } catch {
      return badRequest("请求格式不正确");
    }

    if (typeof body.videoUrl !== "string" || !body.videoUrl.trim()) {
      return badRequest("请先上传参考动作视频");
    }
    if (typeof body.imageUrl !== "string" || !body.imageUrl.trim()) {
      return badRequest("请先上传人物图片");
    }
    if (body.orientation !== "video" && body.orientation !== "image") {
      return badRequest("请选择动作匹配方向");
    }
    if (body.keepOriginalSound !== undefined && typeof body.keepOriginalSound !== "boolean") {
      return badRequest("原声设置不正确");
    }
    if (typeof body.quoteToken !== "string" || !body.quoteToken) {
      return badRequest("请先获取本次生成报价");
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

    const videoUrl = resolveInput(body.videoUrl.trim());
    const imageUrl = resolveInput(body.imageUrl.trim());
    if (!isAllowedImageHost(videoUrl) || !isAllowedImageHost(imageUrl)) {
      return badRequest("素材地址不可用，请重新上传");
    }

    let quote;
    try {
      quote = verifyViralVideoQuote(videoUrl, body.quoteToken);
    } catch {
      return NextResponse.json(
        { error: "报价已过期，请重新获取" },
        { status: 409 },
      );
    }

    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 500) : "";
    const orientation = body.orientation as MotionOrientation;
    const keepOriginalSound = body.keepOriginalSound !== false;
    const userId = await resolveUserId(req);
    const chargeRef = `viral-video:${body.submissionId}`;
    let charge;
    try {
      charge = await chargeForGeneration(
        userId,
        quote.cost,
        "ai-tool:viral-video",
        chargeRef,
      );
    } catch (error) {
      if (error instanceof GuardInsufficient) {
        return insufficientCreditsResponse(error.balance, error.needed);
      }
      throw error;
    }

    let submission;
    try {
      submission = await getViralVideoProvider().submitMotionControl({
        imageUrl,
        videoUrl,
        orientation,
        keepOriginalSound,
        prompt,
      });
    } catch (error) {
      await charge.refund();
      throw error;
    }

    const asset = await createPending({
      userId,
      kind: "video",
      provider: submission.provider,
      requestId: submission.requestId,
      model: submission.model,
      cost: charge.charged ? quote.cost : 0,
      chargeRef: charge.charged ? chargeRef : null,
      chargeReason: "ai-tool:viral-video",
      promptPreview: `爆款视频复刻 · ${prompt || "人物动作复刻"}`.slice(0, 280),
      context: JSON.stringify({ surface: "agent-aiTool-viral-video" }),
      meta: {
        source: "viral-video",
        orientation,
        keepOriginalSound,
        durationSeconds: quote.durationSeconds,
        billableSeconds: quote.billableSeconds,
      },
    });

    return NextResponse.json({
      requestId: submission.requestId,
      model: sealVideoToken(submission.model, submission.provider),
      assetId: asset?.id,
      cost: quote.cost,
    });
  } catch (error) {
    console.error("[viral-video] error:", error);
    return safeErrorResponse(error);
  }
}
