import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server.js";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { createPending } from "@/lib/generated-assets";
import { HEYGEN_CLIP_COST } from "@/lib/credit-costs";
import { prepareClipSource } from "@/lib/clip-source";
import { submitClipJob } from "@/lib/heygen";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";

const DEFAULT_CLIP_COUNT = 5;
const MIN_CLIP_COUNT = 1;
const MAX_CLIP_COUNT = 10;
const HEYGEN_CLIP_MODEL = "heygen-clip";

function parseClipCount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }

  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return Number(value);
  }

  return null;
}

export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const clipPayload = typeof body === "object" && body !== null
    ? body as {
        clipCount?: unknown;
        videoUrl?: unknown;
        prompt?: unknown;
        aspectRatio?: unknown;
        captions?: unknown;
        title?: unknown;
      }
    : {};
  const parsedClipCount = parseClipCount(clipPayload.clipCount);
  const clipCount = parsedClipCount === null
    ? DEFAULT_CLIP_COUNT
    : Math.min(MAX_CLIP_COUNT, Math.max(MIN_CLIP_COUNT, parsedClipCount));
  const videoUrl = typeof clipPayload.videoUrl === "string" ? clipPayload.videoUrl.trim() : "";

  if (!videoUrl) {
    return NextResponse.json({ error: "Missing videoUrl", clipCount }, { status: 400 });
  }
  if (!isSafePublicHttpsUrl(videoUrl)) {
    return NextResponse.json({ error: "videoUrl must be a safe public https URL", clipCount }, { status: 400 });
  }

  const aspectRatio = clipPayload.aspectRatio === "1:1" || clipPayload.aspectRatio === "16:9"
    ? clipPayload.aspectRatio
    : "9:16";
  const captions = clipPayload.captions !== false;
  const titleStr = typeof clipPayload.title === "string" ? clipPayload.title.trim() : "";
  const userId = resolveUserId(request);
  const chargeRef = randomUUID();

  let charge;
  try {
    charge = await chargeForGeneration(userId, HEYGEN_CLIP_COST, "heygen-clip", chargeRef);
  } catch (e) {
    if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
    throw e;
  }

  try {
    const prepared = await prepareClipSource(videoUrl);
    const clipJobId = await submitClipJob({
      videoUrl: prepared.sourceUrl,
      maxClips: clipCount,
      instruction: typeof clipPayload.prompt === "string" ? clipPayload.prompt : undefined,
      aspectRatio,
      enableCaption: captions,
      title: titleStr || undefined,
    });

    const pending = await createPending({
      userId,
      kind: "video",
      provider: "heygen",
      requestId: clipJobId,
      model: HEYGEN_CLIP_MODEL,
      cost: HEYGEN_CLIP_COST,
      chargeRef,
      chargeReason: "heygen-clip",
      promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
      context: "heygen-clip",
      meta: {
        requestedClipCount: clipCount,
        originalDurationSeconds: prepared.originalDurationSeconds,
        preparedDurationSeconds: prepared.preparedDurationSeconds,
        sourcePrepared: prepared.prepared,
      },
    });
    if (!pending) {
      await charge.refund();
      return NextResponse.json({ error: "Failed to persist clip job" }, { status: 500 });
    }

    return NextResponse.json({
      clipJobId,
      clipCount,
      requestId: clipJobId,
      assetId: pending.id,
    });
  } catch (err) {
    await charge.refund();
    throw err;
  }
}
