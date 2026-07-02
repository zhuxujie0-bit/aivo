import { NextRequest, NextResponse } from "next/server.js";
import { resolveUserId } from "@/lib/credit-guard";
import { findByRequestId, findByRequestIdForUser, markDone, markFailed } from "@/lib/generated-assets";
import { getClipJobStatus } from "@/lib/heygen";
import { refundCredits } from "@/lib/credits";

interface PersistedClip {
  id?: string;
  url: string;
  title?: string;
  transcript?: string;
  thumbnailUrl?: string;
  startSeconds?: number;
  endSeconds?: number;
  durationSeconds?: number;
}

function isPersistedClip(value: unknown): value is PersistedClip {
  return !!value && typeof value === "object" && typeof (value as PersistedClip).url === "string";
}

function persistedClipsFromMeta(meta: unknown): PersistedClip[] | null {
  if (!meta || typeof meta !== "object") return null;
  const clips = (meta as { clips?: unknown }).clips;
  if (!Array.isArray(clips)) return null;
  const persisted = clips.filter(isPersistedClip);
  return persisted.length > 0 ? persisted : null;
}

function sanitizeClipForMeta(clip: PersistedClip): PersistedClip {
  return {
    id: clip.id,
    url: clip.url,
    title: clip.title,
    transcript: clip.transcript,
    thumbnailUrl: clip.thumbnailUrl,
    startSeconds: clip.startSeconds,
    endSeconds: clip.endSeconds,
    durationSeconds: clip.durationSeconds,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const requestId = searchParams.get("requestId")?.trim() || searchParams.get("clipJobId")?.trim() || "";

  if (!requestId) {
    return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
  }

  const userId = resolveUserId(request);
  const jobRow = userId
    ? await findByRequestIdForUser(requestId, userId).catch(() => null)
    : await findByRequestId(requestId).catch(() => null);
  if (jobRow?.status === "done") {
    const persistedClips = persistedClipsFromMeta(jobRow.meta);
    return NextResponse.json({
      status: "completed",
      progress: 100,
      clips: persistedClips ?? jobRow.urls.map((url, index) => ({ id: String(index), url })),
      meta: jobRow.meta ?? null,
    });
  }
  if (jobRow?.status === "failed") {
    return NextResponse.json({
      status: "failed",
      progress: 100,
      clips: [],
      error: jobRow.error || "Clip generation failed",
    });
  }

  const result = await getClipJobStatus(requestId);

  if (jobRow?.status === "pending" && result.status === "completed") {
    const completed = result.clips.filter((clip) => typeof clip.url === "string" && clip.url);
    await markDone(jobRow.id, completed.map((clip) => clip.url), {
      thumbnailUrl: completed[0]?.thumbnailUrl,
      meta: {
        returnedClipCount: completed.length,
        clipIds: completed.map((clip) => clip.id).filter((id): id is string => typeof id === "string" && !!id),
        clips: completed.map(sanitizeClipForMeta),
      },
    });
  }

  if (jobRow?.status === "pending" && result.status === "failed") {
    const flipped = await markFailed(jobRow.id, result.error || "Clip generation failed");
    if (flipped && jobRow.user_id && jobRow.charge_ref && jobRow.cost > 0) {
      const reason = jobRow.charge_reason || "heygen-clip";
      await refundCredits(jobRow.user_id, jobRow.cost, `refund:${reason}`, `refund:${jobRow.charge_ref}`);
    }
  }

  return NextResponse.json(result);
}
