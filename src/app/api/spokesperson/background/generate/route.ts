import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
  type ChargeHandle,
} from "@/lib/credit-guard";
import { SPOKESPERSON_BACKGROUND_COST } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";
import {
  createOrFindPending,
  markDone,
  markFailed,
} from "@/lib/generated-assets";
import { rehostAssetUrls } from "@/lib/object-storage";
import { proxify } from "@/lib/media-proxy";
import { getPool } from "@/lib/pg";
import {
  generateSpokespersonBackground,
  validateSpokespersonBackgroundPrompt,
} from "@/lib/spokesperson-background-image";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export const maxDuration = 120;

interface GenerateBackgroundBody {
  prompt?: unknown;
  requestKey?: unknown;
}

function backgroundChargeRef(userId: string, requestKey: string, prompt: string): string {
  const digest = createHash("sha256")
    .update(`${userId}:${requestKey}:${prompt}`)
    .digest("hex")
    .slice(0, 48);
  return `spokesperson-background:${digest}`;
}

function parseRequestKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const requestKey = value.trim();
  return /^[a-zA-Z0-9_-]{8,120}$/.test(requestKey) ? requestKey : null;
}

function doneResponse(args: {
  url: string;
  assetId: string | null;
  model: string;
  cost: number;
}): NextResponse {
  return NextResponse.json({
    url: proxify(args.url),
    assetId: args.assetId,
    provider: "seedream",
    model: args.model,
    cost: args.cost,
  });
}

async function generateWithoutDatabase(prompt: string): Promise<NextResponse> {
  const result = await generateSpokespersonBackground({ prompt });
  const localAssetId = randomUUID();
  const { urls } = await rehostAssetUrls(localAssetId, [result.url], result.url);
  const url = urls[0];
  if (!url) throw new Error("AI 背景保存失败");
  return doneResponse({ url, assetId: null, model: result.model, cost: 0 });
}

export async function POST(req: NextRequest) {
  let charge: ChargeHandle | null = null;
  let pendingAssetId = "";
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);

    let body: GenerateBackgroundBody;
    try {
      body = await req.json() as GenerateBackgroundBody;
    } catch {
      return NextResponse.json({ error: "请求格式有误" }, { status: 400 });
    }
    const prompt = validateSpokespersonBackgroundPrompt(body.prompt);
    const requestKey = parseRequestKey(body.requestKey);
    if (!requestKey) return NextResponse.json({ error: "背景生成请求无效" }, { status: 400 });

    // Local development has no generated_assets table. Keep generation usable,
    // but do not report a gallery asset that cannot be persisted across sessions.
    if (!getPool()) return await generateWithoutDatabase(prompt);

    const chargeRef = backgroundChargeRef(session.userId, requestKey, prompt);
    const reservation = await createOrFindPending({
      userId: session.userId,
      kind: "image",
      provider: "fal",
      requestId: null,
      model: "bytedance/seedream/v5/pro/text-to-image",
      cost: SPOKESPERSON_BACKGROUND_COST,
      chargeRef,
      chargeReason: "spokesperson-background",
      promptPreview: `数字人背景 · ${prompt}`.slice(0, 280),
      context: "spokesperson-background",
      meta: { source: "seedream", staticBackground: true },
    });
    if (!reservation) throw new Error("背景资产服务暂不可用");
    pendingAssetId = reservation.asset.id;

    if (!reservation.created) {
      const existing = reservation.asset;
      if (existing.status === "done" && existing.urls[0]) {
        return doneResponse({
          url: existing.urls[0],
          assetId: existing.id,
          model: existing.model || "bytedance/seedream/v5/pro/text-to-image",
          cost: 0,
        });
      }
      if (existing.status === "pending") {
        return NextResponse.json({ error: "背景正在生成，请稍后重试" }, { status: 409 });
      }
      return NextResponse.json({ error: "上次背景生成失败，请重新生成" }, { status: 409 });
    }

    try {
      charge = await chargeForGeneration(
        session.userId,
        SPOKESPERSON_BACKGROUND_COST,
        "spokesperson-background",
        chargeRef,
      );
    } catch (error) {
      if (error instanceof GuardInsufficient) {
        await markFailed(pendingAssetId, "算力不足");
        return insufficientCreditsResponse(error.balance, error.needed);
      }
      throw error;
    }

    const result = await generateSpokespersonBackground({ prompt });
    const done = await markDone(pendingAssetId, [result.url], { thumbnailUrl: result.url });
    if (!done?.urls[0]) {
      await charge.refund();
      await markFailed(pendingAssetId, "背景保存失败");
      throw new Error("背景保存失败");
    }

    return doneResponse({
      url: done.urls[0],
      assetId: done.id,
      model: result.model,
      cost: SPOKESPERSON_BACKGROUND_COST,
    });
  } catch (error) {
    await charge?.refund();
    if (pendingAssetId) await markFailed(pendingAssetId, String(error));
    return safeErrorResponse(error);
  }
}
