const ABSOLUTE_URL_RE = /^[a-z][a-z0-9+.-]*:/i;

function cleanBase(value: string | undefined): string {
  return (value || "").trim().replace(/\/+$/, "");
}

export function publicBaseUrlFromHeaders(headers: Headers, requestUrl?: string): string {
  const configured =
    cleanBase(process.env.PUBLIC_BASE_URL) ||
    cleanBase(process.env.NEXT_PUBLIC_SITE_URL) ||
    cleanBase(process.env.NEXT_PUBLIC_BASE_URL) ||
    cleanBase(process.env.NEXT_PUBLIC_APP_URL);
  if (configured) return configured;

  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host")?.trim();
  if (host) {
    const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    return `${proto}://${host}`.replace(/\/+$/, "");
  }

  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {
      return "";
    }
  }
  return "";
}

export function toPublicUrl(url: unknown, baseUrl: string): string {
  const raw = typeof url === "string" ? url.trim() : "";
  if (!raw) return "";
  if (ABSOLUTE_URL_RE.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;

  const base = cleanBase(baseUrl);
  if (!base) return raw;
  try {
    return new URL(raw, `${base}/`).toString();
  } catch {
    return raw;
  }
}
