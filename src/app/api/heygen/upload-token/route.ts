// POST /api/heygen/upload-token — mint a Vercel Blob client-upload token.
//
// The frontend uses `@vercel/blob/client`'s `upload(file, { handleUploadUrl:
// "/api/heygen/upload-token" })`, which lets the browser upload the (large) source
// video DIRECTLY to Vercel Blob without routing the bytes through our serverless
// function (avoiding the body-size + 60s limits). `upload()` calls back here to
// get a short-lived client token, then uploads, then returns the public blob url
// to the browser — which the page passes as `videoUrl` to /api/heygen/clip.
//
// Graceful fallback: if BLOB_READ_WRITE_TOKEN is not configured, return 501 so the
// UI can fall back to the paste-a-link flow instead of failing opaquely.
//
// Auth: /api/heygen is registered in src/proxy.ts PROTECTED_PREFIXES, so the
// token-mint request (which carries the szyqai_auth cookie) is gated. We omit
// onUploadCompleted — `upload()` already returns the blob url to the client, and
// HeyGen's server-side completion callback would be blocked by the protected
// middleware anyway (it carries no cookie); we do nothing in it, so that's fine.

import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

export const maxDuration = 60;

// 5 GB cap — generous for a source video while still bounded.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024;

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "upload_not_configured" }, { status: 501 });
  }

  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ["video/*"],
        maximumSizeInBytes: MAX_UPLOAD_BYTES,
        addRandomSuffix: true,
      }),
      // No onUploadCompleted: the client receives the blob url from upload()
      // directly; nothing to persist server-side here.
    });
    return NextResponse.json(json);
  } catch (err) {
    console.error("[heygen-upload-token] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }
}
