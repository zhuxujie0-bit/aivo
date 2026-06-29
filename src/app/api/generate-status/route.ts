import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { findByIdForUser } from "@/lib/generated-assets";
import { safeErrorResponse, safeClientMessage } from "@/lib/client-error";
import { proxifyAll } from "@/lib/media-proxy";

export const maxDuration = 30;

// Image job status poll (Bug 4 resume). Companion to /api/video-status, but for
// the SYNCHRONOUS image path: /api/generate-stream charges + createPending +
// runs fal.subscribe + markDone INLINE, persisting the result server-side before
// the SSE `result` frame. When the user leaves mid-generation the SSE dies, yet
// that fal call keeps running on the (long-lived ECS) server and markDone still
// lands the image in generated_assets. So unlike video there is nothing to
// re-poll at the provider — we just read the persisted row's terminal state:
//
//   pending → still generating server-side (client keeps polling)
//   done    → return the urls so the client can surface them in chat
//   failed  → the server already refunded; report it so the client shows an error
//
// Owner-scoped: the row is fetched with `user_id = <resolved uid>` so a forged
// assetId can't read another user's job. Fail-soft: DB down / unknown id → a
// benign "pending" so the client neither errors nor falsely refunds; the
// background flow / 我的资产 remains the backstop.
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get("assetId");
    if (!assetId?.trim()) {
      return NextResponse.json({ error: "Missing assetId" }, { status: 400 });
    }

    const userId = resolveUserId(req);
    if (!userId) {
      // No resolvable owner → can't safely scope the lookup. Treat as still-pending
      // (never a false terminal) so the client keeps its honest "still generating"
      // state rather than refunding or erroring.
      return NextResponse.json({ status: "pending" });
    }

    const asset = await findByIdForUser(assetId, userId).catch(() => null);
    if (!asset) {
      // Unknown to us (DB down, or not this user's row) → benign pending.
      return NextResponse.json({ status: "pending" });
    }

    if (asset.status === "done") {
      return NextResponse.json({ status: "done", urls: proxifyAll(asset.urls) });
    }
    if (asset.status === "failed") {
      return NextResponse.json({ status: "failed", error: asset.error ? safeClientMessage(asset.error) : "Image generation failed" });
    }
    return NextResponse.json({ status: "pending" });
  } catch (err) {
    console.error("[generate-status] error:", err);
    return safeErrorResponse(err);
  }
}
