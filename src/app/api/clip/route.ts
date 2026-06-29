// POST /api/heygen/clip — submit a long video to HeyGen AI Clipping.
//
// Modeled on /api/generate-veo3: charge BEFORE submit, refund on submit-throw.
// Async job — the client polls /api/heygen/clip-status?id=<clipJobId> for the
// resulting clips. Auth: /api/heygen is registered in src/proxy.ts
// PROTECTED_PREFIXES (requires szyqai_auth cookie).
//
// NOTE on refunds: we charge 150 credits BEFORE submit and refund if the submit
// call itself throws. AFTER a successful submit we persist a job-tracking pending
// row (request_id = clipJobId, with cost + chargeRef), which doubles as the
// 我的资产 entry AND the refund anchor: /api/heygen/clip-status refunds off that
// row when HeyGen later FAILS/CANCELS the job (status-guarded markFailed + unique
// ledger ref → fires at most once).

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { HEYGEN_CLIP_COST } from "@/lib/credit-costs";
import { submitAiClipping, HEYGEN_CLIP_MODEL } from "@/lib/heygen";
import { createPending } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";

export const maxDuration = 60;

// Basic SSRF guard for a caller-supplied source video url. Our server never
// fetches this url (HeyGen does), so this is defense-in-depth: https-only, reject
// internal / loopback / link-local / RFC1918 hosts. Vercel Blob urls
// (*.public.blob.vercel-storage.com) and other public CDNs pass.
function isSafeVideoUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  // Defense-in-depth only: HeyGen fetches this url from THEIR infra, not ours, so
  // this is not a same-host SSRF surface — these checks just stop obvious abuse.
  // Reject embedded credentials (https://user:pass@evil/…) — a classic guard bypass.
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  // IPv6 literal in ANY form ([::1], [fc00::…], [fe80::…]) — Node's hostname always
  // brackets IPv6, so a leading "[" reliably flags every IPv6 literal.
  if (host.startsWith("[")) return false;
  // Bare IPv4 literal in a non-dotted encoding: decimal (2130706433), hex
  // (0x7f.0.0.1), or octal (0177.0.0.1) — these bypass the dotted-range checks below.
  if (/^(0x|0\d|\d+$)/i.test(host)) return false;
  // IPv4 internal ranges (loopback, link-local, RFC1918).
  if (/^127\./.test(host)) return false;
  if (/^169\.254\./.test(host)) return false;
  if (/^10\./.test(host)) return false;
  if (/^192\.168\./.test(host)) return false;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)) return false;
  if (host === "0.0.0.0") return false;
  // Common internal hostnames.
  if (host === "metadata" || host.endsWith(".internal") || host.endsWith(".local")) return false;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      videoUrl: rawVideoUrl,
      assetId,
      title,
      inputLanguage,
      durationTypes,
      aspectRatio,
      captions,
      captionStyle,
      prompt,
    } = body as Record<string, unknown>;

    // Resolve a client-supplied proxied url back to the REAL provider url BEFORE the
    // SSRF/host validation below, so the check (and HeyGen) see the genuine host.
    const videoUrl = typeof rawVideoUrl === "string" ? resolveInput(rawVideoUrl) : rawVideoUrl;

    const hasUrl = typeof videoUrl === "string" && videoUrl.trim().length > 0;
    const hasAsset = typeof assetId === "string" && assetId.trim().length > 0;

    // Exactly one source required.
    if (!hasUrl && !hasAsset) {
      return NextResponse.json(
        { error: "Provide a source video: videoUrl or assetId is required" },
        { status: 400 },
      );
    }
    if (hasUrl && hasAsset) {
      return NextResponse.json(
        { error: "Provide only one source: videoUrl or assetId, not both" },
        { status: 400 },
      );
    }
    if (hasUrl && !isSafeVideoUrl((videoUrl as string).trim())) {
      return NextResponse.json(
        { error: "videoUrl must be a public https URL" },
        { status: 400 },
      );
    }

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    const userId = resolveUserId(req);
    const REASON = "heygen-clip";
    const chargeRef = randomUUID();
    let charge;
    try {
      charge = await chargeForGeneration(userId, HEYGEN_CLIP_COST, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let clipJobId: string;
    try {
      clipJobId = await submitAiClipping({
        videoUrl: hasUrl ? (videoUrl as string).trim() : undefined,
        assetId: hasAsset ? (assetId as string).trim() : undefined,
        title: typeof title === "string" ? title : undefined,
        inputLanguage: typeof inputLanguage === "string" ? inputLanguage : undefined,
        durationTypes: Array.isArray(durationTypes)
          ? (durationTypes as unknown[]).map(String)
          : undefined,
        aspectRatio:
          aspectRatio === "landscape" || aspectRatio === "square" || aspectRatio === "portrait"
            ? aspectRatio
            : undefined,
        captions: typeof captions === "boolean" ? captions : undefined,
        captionStyle: typeof captionStyle === "string" ? captionStyle : undefined,
        prompt: typeof prompt === "string" ? prompt : undefined,
      });
    } catch (e) {
      await charge.refund();
      throw e;
    }

    // Submit succeeded → persist a job-tracking pending row. It is both the
    // 我的资产 entry (one "clip pack" per job) and the refund anchor that
    // clip-status uses when HeyGen later fails the job. Best-effort: a DB error
    // must NOT fail the request — the credits are already charged and the job is
    // already running on HeyGen.
    let asset: { id: string } | null = null;
    try {
      const titleStr = typeof title === "string" ? title : "";
      asset = await createPending({
        userId,
        kind: "video",
        provider: "heygen",
        requestId: clipJobId, // the ai_clipping_id
        model: HEYGEN_CLIP_MODEL,
        cost: charge.charged ? HEYGEN_CLIP_COST : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason: REASON,
        promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
        context: "heygen-clip",
      });
    } catch (e) {
      console.error("[heygen-clip] createPending failed (non-fatal):", String(e));
    }

    return NextResponse.json({ clipJobId, chargeRef, assetId: asset?.id });
  } catch (err) {
    console.error("[heygen-clip] error:", err);
    return safeErrorResponse(err);
  }
}
