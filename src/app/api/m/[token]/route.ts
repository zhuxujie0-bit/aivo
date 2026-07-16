// ── /api/m/[token] — same-origin media proxy ────────────────────────────────
//
// Serves generated images/videos through OUR domain so the browser never sees a
// provider CDN (fal.media, volces.com, files.heygen.ai, …). The token is an
// AES-GCM sealed provider url (see seal.ts / media-proxy.ts): unreadable and
// unforgeable by the client. We decrypt it, fetch server-side, and stream the
// bytes back — forwarding Range so <video> seeking works, and stripping ALL
// upstream headers (Server:, x-amz-*, x-fal-*, … would otherwise re-reveal the
// provider) down to a safe whitelist.
//
// Public (not behind szyqai_auth): the unguessable sealed token IS the
// capability, and media must load without a redirect. Fails closed to a bland
// 404 on any tampering / fetch error — never echoes the upstream reason.
import { NextRequest } from "next/server";
import { open } from "@/lib/seal";
import { isAllowedConfiguredMediaUrl, isAllowedMediaHost } from "@/lib/url-allowlist";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";

export const maxDuration = 60;

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges"];
const MAX_REDIRECTS = 3;

function isAllowedTarget(url: string): boolean {
  return isSafePublicHttpsUrl(url) && (isAllowedMediaHost(url) || isAllowedConfiguredMediaUrl(url));
}

async function handle(req: NextRequest, token: string, method: "GET" | "HEAD"): Promise<Response> {
  const url = open(token);
  if (!url) return new Response(null, { status: 404 });

  if (!isAllowedTarget(url)) return new Response(null, { status: 404 });

  // Forward only Range (for video seeking); send nothing else upstream.
  const fwd: Record<string, string> = {};
  const range = req.headers.get("range");
  if (range) fwd["range"] = range;

  let upstream: Response | null = null;
  let target = url;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    if (!isAllowedTarget(target)) return new Response(null, { status: 404 });
    try {
      upstream = await fetch(target, { method, headers: fwd, redirect: "manual" });
    } catch {
      return new Response(null, { status: 404 });
    }
    if (![301, 302, 303, 307, 308].includes(upstream.status)) break;
    const location = upstream.headers.get("location");
    if (!location || redirectCount === MAX_REDIRECTS) return new Response(null, { status: 404 });
    try {
      target = new URL(location, target).toString();
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  if (!upstream) return new Response(null, { status: 404 });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response(null, { status: upstream.status === 416 ? 416 : 404 });
  }

  // Rebuild headers from a strict whitelist — drop everything provider-revealing.
  const headers = new Headers();
  for (const h of PASS_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  // Convergent token ⇒ stable url ⇒ safe to cache hard at the browser/CDN.
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return handle(req, token, "GET");
}

export async function HEAD(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return handle(req, token, "HEAD");
}
