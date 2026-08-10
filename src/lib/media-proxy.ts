// ──────────────────────────────────────────────────────────────────────────
// proxify — rewrite any provider/external media URL into a same-origin proxy
// path so the browser never sees a provider domain (fal.media, volces.com,
// files.heygen.ai, …) in <img>/<video> src, right-click "copy address", or the
// F12 Network tab.
//
//   proxify("https://fal.media/abc.jpg")  →  "/api/m/<encrypted-token>"
//
// The actual fetch happens server-side in /api/m/[token]. The token is AES-GCM
// sealed (see seal.ts), so the original url is unreadable and unforgeable.
//
// Rule: wrap any absolute http(s) url whose host is NOT one of ours. Relative
// urls, data:/blob:, already-proxied paths, and our own hosts pass through
// unchanged. We wrap by "not ours" (rather than an explicit provider allowlist)
// so a provider host we didn't anticipate still gets hidden, never leaked.
// ──────────────────────────────────────────────────────────────────────────
import { seal, open, isSealConfigured } from "@/lib/seal";

function normalizeAliyunOssRegion(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  return value.startsWith("oss-") ? value : `oss-${value}`;
}

function inferredAliyunOssPublicBaseUrl(): string | undefined {
  const explicit = process.env.ALIYUN_OSS_PUBLIC_BASE_URL?.trim();
  if (explicit) return explicit;
  const bucket = process.env.ALIYUN_OSS_BUCKET?.trim();
  const region = normalizeAliyunOssRegion(process.env.ALIYUN_OSS_REGION);
  if (!bucket || !region) return undefined;
  return `https://${bucket}.${region}.aliyuncs.com`;
}

// Hosts that are "ours" and must NOT be proxied. Derived from env so a
// rehosted-asset bucket or the Supabase host is served directly.
function ownHosts(): Set<string> {
  const hosts = new Set<string>(["localhost", "127.0.0.1", "::1"]);
  for (const v of [
    process.env.OBJECT_STORAGE_PUBLIC_BASE_URL,
    inferredAliyunOssPublicBaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.PUBLIC_BASE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    if (!v) continue;
    try {
      hosts.add(new URL(v).hostname.toLowerCase());
    } catch {
      /* ignore malformed env */
    }
  }
  return hosts;
}

function isOwnHost(hostname: string): boolean {
  return ownHosts().has(hostname.toLowerCase());
}

/**
 * Rewrite one url to the same-origin proxy if it points at an external host.
 * Returns the url unchanged for relative paths, data:/blob:, our own hosts, or
 * if encryption isn't configured (fail-open: better to serve than to break).
 */
export function proxify(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return url ?? "";
  if (!isSealConfigured()) return url; // no secret → can't proxy; don't break media
  if (url.startsWith("/")) return url; // already same-origin (incl. /api/m/…)
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url; // not an absolute url we can rewrite
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return url;
  if (isOwnHost(u.hostname)) return url;
  return `/api/m/${seal(url)}`;
}

/** Map proxify over an array (drops nullish, preserves order). */
export function proxifyAll(urls: Array<string | null | undefined> | null | undefined): string[] {
  if (!Array.isArray(urls)) return [];
  return urls.map((u) => proxify(u)).filter((u): u is string => !!u);
}

// Match a proxied path/url and capture the token: "/api/m/<token>" possibly with
// an origin prefix (e.g. "https://site/api/m/<token>") and optional query/hash.
const PROXY_RE = /(?:^|\/)api\/m\/([A-Za-z0-9_-]+)(?:[/?#]|$)/;

/**
 * Inverse of proxify, for SERVER input boundaries. When the client hands back a
 * url we earlier proxied (e.g. an upload preview or a storyboard frame that gets
 * re-submitted as a generation input), unseal it to the REAL provider url so the
 * downstream SSRF allowlist + provider call see the genuine host. Anything that
 * isn't one of our proxy urls passes through untouched.
 */
export function resolveInput(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return url ?? "";
  const m = url.match(PROXY_RE);
  if (!m) return url;
  const real = open(m[1]);
  return real ?? url;
}

/** resolveInput over an array. */
export function resolveInputs(urls: Array<string | null | undefined> | null | undefined): string[] {
  if (!Array.isArray(urls)) return [];
  return urls.map((u) => resolveInput(u)).filter((u): u is string => !!u);
}
