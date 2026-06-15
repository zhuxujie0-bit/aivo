import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "translate", async () => {
    const { imageUrl, targetLang } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const lang = targetLang || "英文";
    // STRICT boundary: preserve the product/scene pixel-identical, only translate text.
    const prompt =
      `Keep the product/object EXACTLY as-is — pixel-identical product, background, layout, composition, colors, lighting. ` +
      `ONLY translate every piece of visible text/copy/labels into ${lang}, matching the original font style, size, color and position as closely as possible. ` +
      `Do NOT redesign, move, recolor or alter the product or any non-text element.`;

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
