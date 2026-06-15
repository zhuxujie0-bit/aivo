import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 180;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "upscale", async () => {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const result = await fal.subscribe("fal-ai/aura-sr", {
      input: { image_url: imageUrl, upscale_factor: 4, overlapping_tiles: true },
    });
    const url = (result.data as { image?: { url: string } })?.image?.url;
    if (!url) throw new Error("No result from aura-sr");
    return NextResponse.json({ url });
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
