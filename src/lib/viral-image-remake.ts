import { IMAGE_COST } from "@/lib/credit-costs";

export const VIRAL_IMAGE_RATIOS = ["1:1", "3:4", "4:3", "9:16", "16:9"] as const;
export const VIRAL_IMAGE_COUNTS = [1, 2, 3, 4] as const;

export type ViralImageRatio = (typeof VIRAL_IMAGE_RATIOS)[number];
export type ViralImageCount = (typeof VIRAL_IMAGE_COUNTS)[number];
export type ViralImageSize = "1024x1024" | "1024x1536" | "1536x1024";

export function isViralImageRatio(value: unknown): value is ViralImageRatio {
  return VIRAL_IMAGE_RATIOS.includes(value as ViralImageRatio);
}

export function isViralImageCount(value: unknown): value is ViralImageCount {
  return typeof value === "number" && VIRAL_IMAGE_COUNTS.includes(value as ViralImageCount);
}

export function viralImageSize(ratio: ViralImageRatio): ViralImageSize {
  if (ratio === "1:1") return "1024x1024";
  if (ratio === "3:4" || ratio === "9:16") return "1024x1536";
  return "1536x1024";
}

export function viralImageCost(numImages: number): number {
  return IMAGE_COST * numImages;
}

export function buildViralImagePrompt(input: {
  productBrief?: string;
  ratio: ViralImageRatio;
}): string {
  const brief = input.productBrief?.trim() || "No additional product brief was provided.";

  return `Create a fresh, high-conversion commercial product image in ${input.ratio} composition.

INPUT ROLE BOUNDARIES (mandatory):
- IMAGE 1 is VISUAL INSPIRATION ONLY. Learn its composition, camera angle, lighting direction, color palette, spacing, visual hierarchy, and emotional rhythm.
- IMAGES 2+ are the ONLY SOURCE OF PRODUCT IDENTITY. Preserve the user's product shape, proportions, colors, materials, logo, labels, packaging structure, and distinctive details faithfully.

Do not copy competitor branding, logos, product identity, price, sales figures, ratings, certifications, promotional claims, or exact text from IMAGE 1. Do not replace the user's product with the reference product. Produce an original arrangement rather than a pixel-for-pixel copy.

Product requirements supplied by the user:
${brief}

Keep any visible text that belongs to the user's product faithful and legible. Do not invent unsupported product claims, numbers, awards, guarantees, certifications, or comparison language. The final image should feel professionally art-directed, realistic, commercially usable, and clearly feature the user's product.`;
}
