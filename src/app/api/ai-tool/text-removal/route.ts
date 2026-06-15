import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

// Remove ONLY overlay marketing/headline copy superimposed on the image, while
// keeping the product AND any text physically printed on the product/packaging
// (brand name, bottle label). The blanket text-removal model strips product
// labels too, so we use a prompt-guided edit instead.
const PROMPT =
  "Remove ONLY the overlay marketing text superimposed on the image — promotional " +
  "headlines, slogans, captions, decorative copy lines and price/badge text that sit " +
  "ON TOP of the photo. CRITICAL: do NOT remove or alter any text, logo, brand name or " +
  "label that is physically printed on the product itself or its packaging/bottle (e.g. " +
  "the brand name and product name on the bottle) — keep the product 100% unchanged. " +
  "Keep the background, lighting, colors, layout and composition identical. Cleanly fill " +
  "the areas where overlay text was removed so they blend seamlessly with the background.";

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "text-removal", async () => {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const result = await fal.subscribe("openai/gpt-image-2/edit", {
      input: { image_urls: [imageUrl], prompt: PROMPT, image_size: "auto", quality: "medium", num_images: 1, output_format: "png" },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from gpt-image-2/edit (text separation)");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
