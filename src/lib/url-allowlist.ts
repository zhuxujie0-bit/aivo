// SSRF guard for server-side image fetches.
// Routes that fetch a caller-supplied image URL and stream the bytes back
// (/api/download, /api/export) must validate the host against this allowlist
// first, so they can't be used to probe internal addresses or proxy arbitrary
// endpoints. All legitimate images the app downloads are fal.ai CDN URLs
// (generation output + uploaded-then-stored images), so the allowlist is fal hosts.

const ALLOWED_HOST_SUFFIXES = ["fal.media", "fal.ai", "fal.run"];

/**
 * True only for https URLs whose host is fal.media / fal.ai / fal.run
 * (or a subdomain of one). Everything else — http, other hosts, internal
 * addresses, malformed input — is rejected.
 */
export function isAllowedImageHost(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
  } catch {
    return false;
  }
}
