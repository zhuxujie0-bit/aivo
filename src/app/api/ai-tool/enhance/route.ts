import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 180;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "enhance", async () => {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    // LOW creativity + high resemblance = preserve the product, only add clarity/detail.
    const result = await fal.subscribe("fal-ai/clarity-upscaler", {
      input: {
        image_url: imageUrl,
        creativity: 0.25,
        resemblance: 1,
        num_inference_steps: 18,
      },
    });
    const data = result.data as { image?: { url: string }; images?: Array<{ url: string }> };
    const url = data?.image?.url ?? data?.images?.[0]?.url;
    if (!url) throw new Error("No result from clarity-upscaler");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
