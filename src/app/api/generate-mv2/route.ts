import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { SEEDANCE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { createPending } from "@/lib/generated-assets";
import { applyCompliance, resolveIsFood, type Evidence } from "@/lib/compliance-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput, resolveInputs } from "@/lib/media-proxy";
import { sealVideoToken } from "@/lib/video-token";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

const MODEL = "bytedance/seedance-2.0/reference-to-video";

const RATIO_TO_SEED: Record<string, string> = {
  "1:1": "1:1", "4:3": "4:3", "3:4": "3:4",
  "16:9": "16:9", "9:16": "9:16", "21:9": "21:9",
  "智能比例": "auto",
};

function toSeedDuration(seconds: number): string {
  if (seconds < 4 || seconds > 15) return "auto";
  return String(Math.round(seconds));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, duration = 5, resolution = "720p", ratio = "9:16", promptPreview, context } = body;
    // Client may send back proxied /api/m/… urls → unseal to the REAL provider
    // urls before they're handed to fal as image_urls.
    const imageUrl = resolveInput(body.imageUrl) || undefined;
    const imageUrls = resolveInputs(body.imageUrls);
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
      console.warn("[seeddance] stripped %d compliance clause(s): %s", guard.stripped.length, guard.stripped.map((v) => v.match).join(", "));
    }
    if (!guard.ok) {
      console.warn("[seeddance] BLOCKED:", guard.blocked.map((v) => v.type).join(","));
      return NextResponse.json({ error: guard.errorMessage ?? "内容存在合规风险，已停止生成。", complianceIssues: guard.issues }, { status: 400 });
    }
    const safePrompt = guard.text;
    const complianceIssues = guard.issues;

    const aspectRatio = RATIO_TO_SEED[ratio] ?? "9:16";
    const input: Record<string, unknown> = {
      prompt: safePrompt.slice(0, 2460) + " No subtitles. No burned-in captions.",
      duration: toSeedDuration(duration),
      resolution,
      aspect_ratio: aspectRatio,
      generate_audio: true,
    };
    if (imageUrls?.length) input.image_urls = imageUrls;
    else if (imageUrl) input.image_urls = [imageUrl];

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    // 显式 ref + 记录 cost，使异步结果可由 video-status / sweeper 凭 request_id 捕获并对账。
    const userId = resolveUserId(req);
    const REASON = "seeddance-video";
    const chargeRef = randomUUID();
    const cost = await getModelCost("seeddance-video", SEEDANCE_COST);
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
      ({ request_id } = await fal.queue.submit(MODEL, { input }));
    } catch (e) {
      await charge.refund();
      throw e;
    }
    console.log("[seeddance] submitted, request_id:", request_id);

    const asset = await createPending({
      userId, kind: "video", provider: "fal", requestId: request_id, model: MODEL,
      cost: charge.charged ? cost : 0, chargeRef: charge.charged ? chargeRef : null,
      chargeReason: REASON,
      promptPreview: (typeof promptPreview === "string" ? promptPreview : String(prompt)).slice(0, 280),
      context: typeof context === "string" ? context : "",
    });
    return NextResponse.json({ requestId: request_id, model: sealVideoToken(MODEL, "fal"), assetId: asset?.id, complianceIssues });
  } catch (err) {
    console.error("[seeddance] error:", err);
    return safeErrorResponse(err);
  }
}
