import { after, NextRequest, NextResponse } from "next/server";
import { bindPendingRequest, findByIdForUser } from "@/lib/generated-assets";
import { captureVideoAsset } from "@/lib/generation-capture";
import { verifyFalWebhookSignature } from "@/lib/fal-webhook";
import { openVideoProviderCallback } from "@/lib/video-provider-callback";

export const maxDuration = 60;

function callbackRequestId(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const nested = [record, record.data, record.payload]
    .filter((value): value is Record<string, unknown> => !!value && typeof value === "object");
  for (const candidate of nested) {
    const requestId = candidate.request_id ?? candidate.requestId;
    if (typeof requestId === "string" && requestId.trim()) return requestId.trim();
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());
  const verified = await verifyFalWebhookSignature(req.headers, rawBody);
  if (!verified.valid) {
    return NextResponse.json({ error: "invalid Fal webhook signature" }, { status: 401 });
  }
  const token = req.nextUrl.searchParams.get("token") || "";
  const payload = openVideoProviderCallback(token);
  if (!payload) return NextResponse.json({ error: "invalid callback token" }, { status: 401 });

  try {
    const body = JSON.parse(rawBody.toString("utf8")) as unknown;
    const requestId = callbackRequestId(body);
    if (!requestId || requestId !== verified.requestId) {
      return NextResponse.json({ error: "webhook request id mismatch" }, { status: 400 });
    }
    let asset = await findByIdForUser(payload.assetId, payload.userId);
    if (!asset) return NextResponse.json({ error: "video asset not found" }, { status: 404 });

    // A callback also closes the tiny submit→bind window. The signed token
    // scopes this repair to the pre-reserved user asset and expected model.
    if (!asset.request_id && requestId) {
      asset = await bindPendingRequest(asset.id, payload.userId, {
        requestId,
        model: payload.model,
        provider: "fal",
        cost: payload.cost,
        chargeRef: payload.chargeRef,
        chargeReason: payload.chargeReason,
      });
    }
    if (!asset?.request_id) {
      return NextResponse.json({ ok: false, status: "processing" }, { status: 202 });
    }
    // A background replacement can invoke FFmpeg/Bria and exceed Fal's 15s
    // webhook acknowledgement window. Acknowledge first; the shared sweeper
    // remains a second recovery path if this post-response capture is cut off.
    after(async () => {
      try {
        const outcome = await captureVideoAsset(asset!);
        console.info("[video provider callback] captured", asset!.id, outcome.status);
      } catch (error) {
        console.error("[video provider callback] deferred capture failed:", error);
      }
    });
    return NextResponse.json({ ok: true, status: "accepted", assetId: asset.id });
  } catch (error) {
    console.error("[video provider callback] error:", error);
    return NextResponse.json({ error: "callback processing failed" }, { status: 503 });
  }
}
