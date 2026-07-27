import { after, NextRequest, NextResponse } from "next/server";
import { verifyFalWebhookSignature } from "@/lib/fal-webhook";
import {
  openPublicMediaProviderCallback,
} from "@/lib/public-api/provider-callback";
import { refreshPublicMediaJob } from "@/lib/public-api/media-job-runner";
import {
  bindPublicMediaJobProviderRequest,
  findPublicMediaJob,
} from "@/lib/public-api/media-job-store";

export const maxDuration = 60;

function callbackRequestId(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const candidates = [record, record.data, record.payload].filter(
    (value): value is Record<string, unknown> =>
      !!value && typeof value === "object",
  );
  for (const candidate of candidates) {
    const value = candidate.request_id ?? candidate.requestId;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());
  const verified = await verifyFalWebhookSignature(req.headers, rawBody);
  if (!verified.valid) {
    return NextResponse.json(
      { error: "invalid Fal webhook signature" },
      { status: 401 },
    );
  }
  const payload = openPublicMediaProviderCallback(
    req.nextUrl.searchParams.get("token") || "",
  );
  if (!payload) {
    return NextResponse.json({ error: "invalid callback token" }, { status: 401 });
  }

  try {
    const requestId = callbackRequestId(
      JSON.parse(rawBody.toString("utf8")) as unknown,
    );
    if (!requestId || requestId !== verified.requestId) {
      return NextResponse.json(
        { error: "webhook request id mismatch" },
        { status: 400 },
      );
    }
    const bound = await bindPublicMediaJobProviderRequest(
      payload.clientId,
      payload.jobId,
      payload.claimId,
      requestId,
    );
    if (!bound) {
      const current = await findPublicMediaJob(payload.clientId, payload.jobId);
      if (!current || current.providerRequestId !== requestId) {
        return NextResponse.json(
          { error: "media job no longer accepts this provider request" },
          { status: 409 },
        );
      }
    }
    after(async () => {
      try {
        await refreshPublicMediaJob(payload.clientId, payload.jobId);
      } catch (error) {
        console.error("[public-media-api] callback refresh failed", {
          id: payload.jobId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
    return NextResponse.json({ ok: true, status: "accepted" });
  } catch (error) {
    console.error("[public-media-api] callback processing failed", error);
    return NextResponse.json(
      { error: "callback processing failed" },
      { status: 503 },
    );
  }
}
