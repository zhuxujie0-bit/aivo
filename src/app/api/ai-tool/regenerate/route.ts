import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

/**
 * 重新生成 (regenerate) — produce a FRESH take of an existing canvas image while
 * keeping the product itself identical. The old flow did text-to-image from the
 * image's stored sourcePrompt, which drifted the product (e.g. a phone sticker
 * turned into an outfit). We instead run image-to-image via gpt-image-2/edit and
 * pin the product pixel-identical (same approach as the detail-page route), so
 * only styling/background/composition vary.
 */
export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "regenerate", async () => {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const prompt =
      `Regenerate this commercial product image as a fresh variation. ` +
      `Keep the product EXACTLY as-is — identical product, same shape, colors, text/labels, material, branding and proportions. ` +
      `Do NOT swap, redesign, restyle or replace the product with a different object. ` +
      `Only produce a new take of the styling around it: vary the background, lighting, props, camera angle and composition for a polished e-commerce look.`;

    const result = await fal.subscribe("openai/gpt-image-2/edit", {
      input: {
        image_urls: [imageUrl],
        prompt,
        image_size: "auto",
        quality: "medium",
        num_images: 1,
        output_format: "png",
      },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from gpt-image-2/edit");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
