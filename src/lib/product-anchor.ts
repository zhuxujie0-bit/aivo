// ── ProductAnchor: single source of truth for product consistency ──────────────
//
// THE PROBLEM this solves
// A product (a bottle, a box, a watch …) must look IDENTICAL across every
// detail-page section, every scene image, and every video keyframe. The old
// failure mode: when no product photo was uploaded, each detail-page section ran
// as an INDEPENDENT text-to-image call, so every panel invented a DIFFERENT
// bottle/brand/label — the "consistency bug".
//
// THE FIX (two parts, both centralized here so there is one source of truth):
//   1. PRODUCT_PRESERVE_CLAUSE — a strong, specific prompt fragment that pins the
//      exact product identity and FORBIDS the model from fabricating a new brand,
//      volume, certification, label text, or packaging structure. Injected into
//      every gpt-image-2/edit prompt that carries a reference image.
//   2. resolveAnchorUrl() — picks the "anchor" image (the uploaded product photo)
//      that every other image edits FROM. When the user uploaded nothing, the
//      caller generates a hero first and feeds THAT back as the anchor (see the
//      "hero-derive" pattern in /api/generate-detail-page), so sections 2..N copy
//      the hero's exact product instead of each inventing their own.
//
// REUSE, DON'T DUPLICATE: PRODUCT_PRESERVE_CLAUSE is imported by
//   · src/lib/prompt-framework.ts   (buildCOTSystemPrompt, reference-image path)
//   · src/app/api/generate-detail-page/route.ts
//   · src/lib/agent/tools.ts        (image / detail / video tools)
// Never copy the clause text — import it.

/**
 * Resolve the product "anchor" URL: the single reference image every other image
 * should be edited FROM so the product stays identical.
 *
 * Today the anchor is simply the user's uploaded product photo (a fal CDN url).
 * Returns null when nothing was uploaded — in that case the caller is expected to
 * generate a hero image first and use ITS returned url as the anchor for the rest
 * (the "hero-derive" flow). This keeps anchor selection in one place so future
 * strategies (below) slot in without touching every call site.
 */
export function resolveAnchorUrl(uploadedImageUrl?: string | null): string | null {
  const u = typeof uploadedImageUrl === "string" ? uploadedImageUrl.trim() : "";
  return u.length > 0 ? u : null;
}

/**
 * The core of the consistency fix. A strong, SPECIFIC instruction injected into
 * every reference-image edit prompt. Two halves:
 *   PRESERVE — the concrete product traits that must survive the edit.
 *   FORBID   — the fabrications the model must NOT introduce (new brand, a made-up
 *              volume/capacity, fake certification, invented label text, or a
 *              different packaging structure).
 *
 * Kept in English because every downstream prompt to gpt-image-2 is English.
 */
export const PRODUCT_PRESERVE_CLAUSE =
  "CRITICAL PRODUCT CONSISTENCY: Treat the reference image as the single source of truth for the product itself. " +
  "PRESERVE EXACTLY, with zero alteration: the product's overall shape and silhouette (e.g. the exact bottle/jar/box form), " +
  "the packaging proportions and structure, the cap/lid color and shape, the label area, its position and outline, " +
  "the product's main color(s) and finish/material, and the real physical appearance of the product. " +
  "Keep the product identical in identity, geometry, and color across this and every other image — same product, not a look-alike. " +
  "STRICTLY FORBIDDEN — never invent or change any of the following: a new brand or brand name, a different capacity/volume/size figure, " +
  "any certification mark, seal, award, or compliance badge, any new or altered text/wording on the label or packaging, " +
  "and any new packaging structure, component, or accessory that is not present in the reference. " +
  "If a detail is not legible in the reference, leave that area neutral rather than fabricating text, numbers, or logos. " +
  "Only the background, lighting, staging, props, camera angle, and surrounding marketing layout may change — the product must not.";

/**
 * Convenience builder: prepend the preserve clause (and an optional precise
 * product description) to a section/scene edit prompt. One helper so callers
 * don't re-assemble the same string differently in three files.
 */
export function buildAnchoredEditPrompt(sectionPrompt: string, productDescription?: string | null): string {
  const desc = typeof productDescription === "string" && productDescription.trim()
    ? ` The product is: ${productDescription.trim()}.`
    : "";
  return `${PRODUCT_PRESERVE_CLAUSE}${desc}\n\n${sectionPrompt}`;
}

// ── Extension point (documented per the abstraction the user asked for) ────────
//
// Today there is exactly one anchoring strategy: "edit" — pass the anchor url to
// openai/gpt-image-2/edit so the model copies the real product. When a dedicated
// reference-image / product-identity model becomes available (e.g. a model that
// takes a product embedding or an IP-Adapter-style reference), add it here and
// branch on it at the (few) call sites that build the fal input — WITHOUT changing
// PRODUCT_PRESERVE_CLAUSE or resolveAnchorUrl, which stay model-agnostic.
//
// Intended evolution:
//   type AnchorStrategy = "edit" | "reference-model";
//   interface AnchorPlan { strategy: AnchorStrategy; anchorUrl: string | null; clause: string }
// For now only "edit" exists; callers use resolveAnchorUrl + PRODUCT_PRESERVE_CLAUSE.
export type AnchorStrategy = "edit" | "reference-model";
