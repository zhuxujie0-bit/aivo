// SSRF guard for server-side image fetches.
// Routes that fetch a caller-supplied image URL and stream the bytes back
// (/api/download, /api/export) must validate the host against this allowlist
// first, so they can't be used to probe internal addresses or proxy arbitrary
// endpoints. All legitimate images the app downloads are fal.ai CDN URLs
// (generation output + uploaded-then-stored images), so the allowlist is fal hosts.

const ALLOWED_HOST_SUFFIXES = ["fal.media", "fal.ai", "fal.run"];

// Media (image + video) hosts, used by download/export. Superset of the image
// hosts: video results can come from fal (Veo3) OR Ark/火山 TOS (*.volces.com),
// so this adds volces.com. Kept separate so isAllowedImageHost (used by the
// flatten compositor, which only ever handles images) stays as tight as before.
const ALLOWED_MEDIA_HOST_SUFFIXES = [...ALLOWED_HOST_SUFFIXES, "volces.com", "heygen.ai"];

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

function safePathname(url: URL): string | null {
  let decoded = url.pathname;

  // Reject encoded separators/dot segments at every decoding layer. Some CDN
  // stacks decode paths more than once, so accepting a doubly encoded escape
  // here could become a traversal after the next proxy hop.
  for (let depth = 0; depth < 8; depth += 1) {
    if (/%(?:2e|2f|5c)/i.test(decoded)) return null;
    try {
      const next = decodeURIComponent(decoded);
      if (next.includes("\\") || next.split("/").some((segment) => segment === "." || segment === "..")) return null;
      if (next === decoded) return next.replace(/\/+$/, "");
      decoded = next;
    } catch {
      return null;
    }
  }

  return null;
}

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

/**
 * Like isAllowedImageHost but also permits 火山/Ark video hosts (*.volces.com).
 * Use for download/export flows that handle videos as well as images. https-only,
 * host-suffix match. Everything else is rejected.
 */
export function isAllowedMediaHost(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_MEDIA_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
  } catch {
    return false;
  }
}

export function isAllowedConfiguredMediaUrl(
  raw: string,
  configuredBases = [
    process.env.OBJECT_STORAGE_PUBLIC_BASE_URL,
    inferredAliyunOssPublicBaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ].filter((value): value is string => !!value),
): boolean {
  try {
    const target = new URL(raw);
    if (target.protocol !== "https:" || target.username || target.password) return false;
    const targetPath = safePathname(target);
    if (targetPath === null) return false;

    return configuredBases.some((rawBase) => {
      try {
        const base = new URL(rawBase);
        if (base.protocol !== "https:" || base.origin !== target.origin) return false;
        const basePath = safePathname(base);
        if (basePath === null) return false;
        if (targetPath === basePath) return true;
        return targetPath.startsWith(`${basePath}/`);
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}
