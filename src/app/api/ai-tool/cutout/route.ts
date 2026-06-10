import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import OpenAI from "openai";
import { isAllowedImageHost } from "@/lib/url-allowlist";

fal.config({ credentials: process.env.FAL_KEY });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
export const maxDuration = 120;

// EVF-SAM needs a CONCRETE noun — vague prompts ("the main product") return an
// empty mask. A small vision model names the actual product so the segmentation
// prompt is always specific.
async function nameMainSubject(imageUrl: string): Promise<string> {
  try {
    const r = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 30,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Identify the single main product/object in this image. Reply with ONLY a short noun phrase naming it (e.g. 'a stainless steel tumbler', 'a red gift box', 'a pair of earbuds'). No other words." },
          { type: "image_url", image_url: { url: imageUrl } },
        ],
      }],
    });
    return (r.choices[0]?.message?.content || "").trim().replace(/^["']|["']$/g, "") || "the main product";
  } catch {
    return "the main product";
  }
}

// Apply a white-on-black mask as the alpha channel → transparent cut-out.
// NOTE: joinChannel(raw) silently drops the alpha (output stays 3-channel);
// the reliable path is ensureAlpha + a dest-in composite.
// Edge polish: feather the mask's staircase edge, pull it ~1px inward to kill
// the light-background halo, then trim transparent borders so the result is a
// tight "sticker" instead of a full-canvas transparent sheet.
async function maskToAlpha(origBuf: Buffer, maskBuf: Buffer, w: number, h: number): Promise<Buffer> {
  const alphaRaw = await sharp(maskBuf)
    .resize(w, h, { fit: "fill" })
    .toColourspace("b-w")
    .blur(1.2)
    .linear(2.0, -255 * 0.6)
    .blur(0.6)
    .raw()
    .toBuffer();
  const maskAsAlpha = await sharp({ create: { width: w, height: h, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .joinChannel(alphaRaw, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
  const cut = await sharp(origBuf).ensureAlpha().composite([{ input: maskAsAlpha, blend: "dest-in" }]).png().toBuffer();
  const trimmed = await sharp(cut).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 }).png().toBuffer();
  return sharp(trimmed)
    .extend({ top: 16, bottom: 16, left: 16, right: 16, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

export async function POST(req: NextRequest) {
  try {
    const { imageUrl, prompt } = await req.json();
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });
    if (!isAllowedImageHost(imageUrl)) return NextResponse.json({ error: "imageUrl host not allowed" }, { status: 400 });

    // Subject: an explicit prompt if provided, else auto-named by the vision model.
    const subject = typeof prompt === "string" && prompt.trim() ? prompt.trim() : await nameMainSubject(imageUrl);

    const seg = await fal.subscribe("fal-ai/evf-sam", {
      input: { image_url: imageUrl, prompt: subject, mask_only: true, fill_holes: true },
    });
    const maskUrl = (seg.data as { image?: { url: string } })?.image?.url;

    if (maskUrl) {
      const [origBuf, maskBuf] = await Promise.all([
        fetch(imageUrl).then((r) => r.arrayBuffer()).then((b) => Buffer.from(b)),
        fetch(maskUrl).then((r) => r.arrayBuffer()).then((b) => Buffer.from(b)),
      ]);
      const meta = await sharp(origBuf).metadata();
      const w = meta.width ?? 0;
      const h = meta.height ?? 0;
      const coverage = (await sharp(maskBuf).toColourspace("b-w").stats()).channels[0].mean / 255;
      // Real segmentation (not an empty mask) → composite the transparent cut-out.
      if (w && h && coverage > 0.01) {
        const out = await maskToAlpha(origBuf, maskBuf, w, h);
        const url = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "image/png" }));
        return NextResponse.json({ url, subject });
      }
    }

    // Fallback (empty mask / segmentation failed): plain background removal.
    const result = await fal.subscribe("fal-ai/birefnet", { input: { image_url: imageUrl, output_format: "png" } });
    const url = (result.data as { image?: { url: string } })?.image?.url;
    if (!url) throw new Error("No result from cutout");
    return NextResponse.json({ url });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
