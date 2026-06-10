import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/url-allowlist";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl, prompt, negativePrompt } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });
    if (!isAllowedImageHost(imageUrl)) return NextResponse.json({ error: "imageUrl host not allowed" }, { status: 400 });

    // Prompt-guided extraction (EVF-SAM): segment ONLY the described subject
    // (e.g. "the main product"), excluding annotations via negative_prompt.
    // EVF-SAM returns a binary MASK; we composite it onto the original as the
    // alpha channel to produce a clean transparent cut-out (mask_only:false
    // returns a debug overlay, not a cut-out — see commit history).
    if (typeof prompt === "string" && prompt.trim()) {
      const seg = await fal.subscribe("fal-ai/evf-sam", {
        input: {
          image_url: imageUrl,
          prompt: prompt.trim(),
          ...(typeof negativePrompt === "string" && negativePrompt.trim()
            ? { negative_prompt: negativePrompt.trim() }
            : {}),
          mask_only: true,
          fill_holes: true,
        },
      });
      const maskUrl = (seg.data as { image?: { url: string } })?.image?.url;
      if (!maskUrl) throw new Error("No mask from evf-sam");

      const [origBuf, maskBuf] = await Promise.all([
        fetch(imageUrl).then((r) => r.arrayBuffer()).then((b) => Buffer.from(b)),
        fetch(maskUrl).then((r) => r.arrayBuffer()).then((b) => Buffer.from(b)),
      ]);

      const meta = await sharp(origBuf).metadata();
      const W = meta.width ?? 0;
      const H = meta.height ?? 0;
      if (!W || !H) throw new Error("could not read source dimensions");

      // White (object) → opaque, black (rest) → transparent.
      const alpha = await sharp(maskBuf).resize(W, H, { fit: "fill" }).greyscale().raw().toBuffer();
      const out = await sharp(origBuf)
        .removeAlpha()
        .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } })
        .png()
        .toBuffer();

      const url = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "image/png" }));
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
