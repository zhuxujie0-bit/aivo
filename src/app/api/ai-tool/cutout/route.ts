import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    const result = await fal.subscribe("fal-ai/birefnet", {
      input: { image_url: imageUrl, output_format: "png" },
    });
    const url = (result.data as { image?: { url: string } })?.image?.url;
    if (!url) throw new Error("No result from birefnet");
    return NextResponse.json({ url });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
