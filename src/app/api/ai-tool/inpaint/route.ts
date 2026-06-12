import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { isAllowedImageHost } from "@/lib/url-allowlist";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl, maskUrl, prompt } = await req.json();
    if (!imageUrl || !maskUrl) return NextResponse.json({ error: "imageUrl and maskUrl are required" }, { status: 400 });
    if (!isAllowedImageHost(imageUrl) || !isAllowedImageHost(maskUrl)) {
      return NextResponse.json({ error: "imageUrl and maskUrl must be fal CDN URLs" }, { status: 400 });
    }

    // The mask inherently protects unmasked product pixels; prompt only steers the masked area.
    const fullPrompt =
      (prompt || "") +
      " — blend seamlessly with the surrounding image; match lighting, perspective, color and style; keep everything outside the masked area untouched.";

    const result = await fal.subscribe("fal-ai/flux-pro/v1/fill", {
      input: {
        image_url: imageUrl,
        mask_url: maskUrl,
        prompt: fullPrompt,
      },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from flux-pro/v1/fill");
    return NextResponse.json({ url });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
