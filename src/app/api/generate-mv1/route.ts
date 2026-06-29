import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { VEO3_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { createPending } from "@/lib/generated-assets";
import { applyCompliance, resolveIsFood, type Evidence } from "@/lib/compliance-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { sealVideoToken } from "@/lib/video-token";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

const VEO3_TEXT_TO_VIDEO = "fal-ai/veo3.1";
const VEO3_IMAGE_TO_VIDEO = "fal-ai/veo3.1/image-to-video";

// Veo 3 only supports 16:9 and 9:16
const RATIO_TO_VEO: Record<string, string> = {
  "16:9": "16:9", "9:16": "9:16",
  "1:1": "9:16", "4:3": "16:9", "3:4": "9:16",
  "21:9": "16:9", "智能比例": "9:16",
};

// Veo 3 durations: 4s, 6s, 8s
function toVeoDuration(seconds: number): "4s" | "6s" | "8s" {
  if (seconds <= 4) return "4s";
  if (seconds <= 6) return "6s";
  return "8s";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, duration = 8, ratio = "9:16", resolution = "720p", promptPreview, context } = body;
    // Client may send back a proxied /api/m/… url → unseal to the REAL provider
    // url before it's used to pick the model / sent to fal as image_url.
    const imageUrl = resolveInput(body.imageUrl) || undefined;
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // Preflight compliance (local, no network), THREE-TIER:
    //   · BLOCK → medical / food-efficacy / illegal-exaggeration → 400.
    //   · STRIP → unverified 认证/评分/销量/退款/竞品/100% removed; video still
    //             generates and the removed items come back in `complianceIssues`.
    //   · ALLOW → matching `evidence` keeps the wording (frontend feeds later).
    // Food flag resolved server-side (auto-detect from prompt + category); body.isFood
    // is an override that can only force it ON.
    const isFood = resolveIsFood(prompt, body.category, body.isFood);
    const guard = applyCompliance(prompt, { isFood, evidence: body.evidence as Evidence | undefined });
    if (guard.stripped.length) {
      console.warn("[veo3] stripped %d compliance clause(s): %s", guard.stripped.length, guard.stripped.map((v) => v.match).join(", "));
    }
    if (!guard.ok) {
      console.warn("[veo3] BLOCKED:", guard.blocked.map((v) => v.type).join(","));
      return NextResponse.json({ error: guard.errorMessage ?? "内容存在合规风险，已停止生成。", complianceIssues: guard.issues }, { status: 400 });
    }
    const safePrompt = guard.text;
    const complianceIssues = guard.issues;

    const aspectRatio = RATIO_TO_VEO[ratio] ?? "9:16";
    const model = imageUrl ? VEO3_IMAGE_TO_VIDEO : VEO3_TEXT_TO_VIDEO;
    const input: Record<string, unknown> = {
      prompt: safePrompt.slice(0, 4000),
      aspect_ratio: aspectRatio,
      duration: toVeoDuration(duration),
      resolution: resolution === "1080p" ? "1080p" : "720p",
      generate_audio: true,
    };
    if (imageUrl) input.image_url = imageUrl;

    console.log("[veo3] submitting to:", model, JSON.stringify({ ...input, prompt: input.prompt?.toString().slice(0, 80) }));

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    // 显式 ref + 记录 cost：异步视频的结果由 video-status 轮询或后台 sweeper 兜底捕获，
    // 真失败时凭 request_id 即可重建退费。
    const userId = resolveUserId(req);
    const REASON = "veo3-video";
    const chargeRef = randomUUID();
    const cost = await getModelCost("veo3-video", VEO3_COST);
    let charge;
    try {
      charge = await chargeForGeneration(userId, cost, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let request_id: string;
    try {
      // Submit to queue — returns immediately with a request_id
      ({ request_id } = await fal.queue.submit(model, {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: input as any,
      }));
    } catch (e) {
      await charge.refund();
      throw e;
    }

    console.log("[veo3] submitted, request_id:", request_id);
    // Persist a pending row so the result is captured server-side even if the
    // client leaves before its poll completes (the boot sweeper finishes it).
    // Return its id so the client can markDone it with the final (overlaid) url
    // when it DOES stay — one row per job, no duplicate gallery entries.
    const asset = await createPending({
      userId, kind: "video", provider: "fal", requestId: request_id, model,
      cost: charge.charged ? cost : 0, chargeRef: charge.charged ? chargeRef : null,
      chargeReason: REASON,
      promptPreview: (typeof promptPreview === "string" ? promptPreview : String(prompt)).slice(0, 280),
      context: typeof context === "string" ? context : "",
    });
    return NextResponse.json({ requestId: request_id, model: sealVideoToken(model, "fal"), assetId: asset?.id, complianceIssues });
  } catch (err) {
    console.error("[veo3] error:", err);
    return safeErrorResponse(err);
  }
}
