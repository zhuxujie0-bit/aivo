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

export const maxDuration = 60;

// Defense-in-depth SSRF guard. The url came from our own seal() (we only ever
// seal provider media urls), but never fetch an internal/metadata host even if a
// token were somehow crafted.
function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata" || h === "metadata.google.internal") return true;
  // IPv4 private / loopback / link-local ranges
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === "0.0.0.0") return true;
  return false;
}

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges"];

async function handle(req: NextRequest, token: string, method: "GET" | "HEAD"): Promise<Response> {
  const url = open(token);
  if (!url) return new Response(null, { status: 404 });

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return new Response(null, { status: 404 });
  }
  if ((target.protocol !== "http:" && target.protocol !== "https:") || isBlockedHost(target.hostname)) {
    return new Response(null, { status: 404 });
  }

  // Forward only Range (for video seeking); send nothing else upstream.
  const fwd: Record<string, string> = {};
  const range = req.headers.get("range");
  if (range) fwd["range"] = range;

  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), { method, headers: fwd, redirect: "follow" });
  } catch {
    return new Response(null, { status: 404 });
  }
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
