export type ImageReferenceMode = "none" | "single" | "multiple";

export interface NormalizedImageReferences {
  /** The first real product photo, suitable for a single-image edit API. */
  primary: string | undefined;
  /** All product photos for a multi-reference edit API. */
  references: string[];
  mode: ImageReferenceMode;
}

/**
 * Normalize legacy `imageUrl` and the current upload tray's `imageUrls` into one
 * generation decision. The upload tray is the source of truth: it can be ready a
 * render before React mirrors its first image into the legacy single-url state.
 */
export function normalizeImageReferences(
  imageUrl: string | null | undefined,
  imageUrls: Array<string | null | undefined> | null | undefined,
): NormalizedImageReferences {
  const trayReferences = (imageUrls ?? []).filter(
    (url): url is string => typeof url === "string" && url.trim().length > 0,
  );
  const references = trayReferences.length
    ? [...new Set(trayReferences)]
    : typeof imageUrl === "string" && imageUrl.trim().length > 0
      ? [imageUrl]
      : [];

  return {
    primary: references[0],
    references,
    mode: references.length > 1 ? "multiple" : references.length === 1 ? "single" : "none",
  };
}
