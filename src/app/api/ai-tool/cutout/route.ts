import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";
import sharp from "sharp";
import { chatCompletionWithFallback } from "@/lib/llm";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

// EVF-SAM needs a CONCRETE noun — vague prompts ("the main product") return an
// empty mask. A small vision model names the actual product so the segmentation
// prompt is always specific.
async function nameMainSubject(imageUrl: string): Promise<string> {
  try {
    const r = await chatCompletionWithFallback({
      max_completion_tokens: 30,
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

// Apply a white-on-black mask as the alpha channel → transparent cut-out, and
// report the subject's bounding box as fractions of the source. The frontend
// uses the bbox to place the cut-out at the SAME display scale the subject had
// in the source image (otherwise it lands at a default size — much too big).
// NOTE: joinChannel(raw) silently drops the alpha (output stays 3-channel);
// the reliable path is ensureAlpha + a dest-in composite.
// Edge handling: ONLY a median filter to drop isolated speckle islands — NO
// blur/linear defringe (that amplified EVF-SAM's blocky mask noise into chunks).
async function maskToAlpha(
  origBuf: Buffer, maskBuf: Buffer, w: number, h: number
): Promise<{ buffer: Buffer; bbox: { left: number; top: number; width: number; height: number } }> {
  const alphaRaw = await sharp(maskBuf)
    .resize(w, h, { fit: "fill" })
    .toColourspace("b-w")
    .median(3)
    .raw()
    .toBuffer();
  const maskAsAlpha = await sharp({ create: { width: w, height: h, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .joinChannel(alphaRaw, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
  const cut = await sharp(origBuf).ensureAlpha().composite([{ input: maskAsAlpha, blend: "dest-in" }]).png().toBuffer();
  const { data, info } = await sharp(cut)
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 })
    .png()
    .toBuffer({ resolveWithObject: true });
  const left = Math.abs(info.trimOffsetLeft ?? 0);
  const top = Math.abs(info.trimOffsetTop ?? 0);
  return { buffer: data, bbox: { left: left / w, top: top / h, width: info.width / w, height: info.height / h } };
}

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "cutout", async () => {
    const { imageUrl: rawImageUrl, prompt } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url BEFORE the host allowlist.
    const imageUrl = resolveInput(rawImageUrl);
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
        const { buffer: out, bbox } = await maskToAlpha(origBuf, maskBuf, w, h);
        const url = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "image/png" }));
        return NextResponse.json({ url: proxify(url), subject, bbox });
      }
    }

    // Fallback (empty mask / segmentation failed): plain background removal.
    const result = await fal.subscribe("fal-ai/birefnet", { input: { image_url: imageUrl, output_format: "png" } });
    const url = (result.data as { image?: { url: string } })?.image?.url;
    if (!url) throw new Error("No result from cutout");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
