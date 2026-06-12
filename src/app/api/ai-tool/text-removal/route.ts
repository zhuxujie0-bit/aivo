import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    // Removes on-image text/copy while preserving the background and the product.
    const result = await fal.subscribe("fal-ai/image-editing/text-removal", {
      input: { image_url: imageUrl },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from image-editing/text-removal");
    return NextResponse.json({ url });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
