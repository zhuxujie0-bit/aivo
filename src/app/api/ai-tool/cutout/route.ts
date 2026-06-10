import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl, prompt, negativePrompt } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

    // Prompt-guided extraction (EVF-SAM): segments ONLY the described subject
    // (e.g. "the main product") and can exclude annotations via negative_prompt
    // ("text, icons, labels…"). This is what users want on composed graphics /
    // detail pages, where plain background removal keeps every element.
    if (typeof prompt === "string" && prompt.trim()) {
      const seg = await fal.subscribe("fal-ai/evf-sam", {
        input: {
          image_url: imageUrl,
          prompt: prompt.trim(),
          ...(typeof negativePrompt === "string" && negativePrompt.trim()
            ? { negative_prompt: negativePrompt.trim() }
            : {}),
          mask_only: false, // return the masked image, not the binary mask
          fill_holes: true,
        },
      });
      const url = (seg.data as { image?: { url: string } })?.image?.url;
      if (!url) throw new Error("No result from evf-sam");
      return NextResponse.json({ url });
    }

    // No prompt → plain background removal (keeps all foreground).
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
