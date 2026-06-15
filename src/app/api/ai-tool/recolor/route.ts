import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "recolor", async () => {
    const { imageUrl, prompt } = await req.json();
    if (!imageUrl || !prompt) return NextResponse.json({ error: "imageUrl and prompt are required" }, { status: 400 });

    const result = await fal.subscribe("openai/gpt-image-2/edit", {
      input: {
        prompt: `Change the color of this product: ${prompt}. Keep the exact same product shape, material texture, composition, and lighting. Only change the color.`,
        image_urls: [imageUrl],
        num_images: 1,
        quality: "medium",
        output_format: "jpeg",
      },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result image");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
