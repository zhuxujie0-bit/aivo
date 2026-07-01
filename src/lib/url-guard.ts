// Shared SSRF guard for caller-supplied media urls.
//
// Originally inlined in /api/clip; extracted so every route that accepts a
// user-supplied source url validates it the SAME way. Rules: https-only, no
// embedded credentials, reject loopback / link-local / RFC1918 / non-dotted IP
// encodings and common internal hostnames. Public CDNs (fal.media, Vercel Blob,
// HeyGen, …) pass.
//
// NOTE: for /api/clip the url is fetched by HeyGen (not our infra), so the guard
// is defense-in-depth there. For /api/clip-reframe OUR server downloads the url,
// so the guard is load-bearing — same allowlist, stricter consequence.

export function isSafePublicHttpsUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  // Reject embedded credentials (https://user:pass@evil/…) — a classic bypass.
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
