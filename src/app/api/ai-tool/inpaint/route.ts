import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { runAiToolCharge } from "@/lib/credit-guard";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 120;

// flux-pro/v1/fill requires image_url and mask_url to share IDENTICAL pixel
// dimensions, and rejects very large inputs. The client's MaskBrush exports a
// fixed 1024-wide mask, while the source image can be any resolution (canvas
// images are often 4096²). Mismatch / oversize → the model 500s. So we normalize
// here: read the image's real size, cap the longest side, and resize BOTH the
// image and the mask to the same target dimensions before calling the model.
const MAX_SIDE = 1536;

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "inpaint", async () => {
    const { imageUrl: rawImageUrl, maskUrl: rawMaskUrl, prompt } = await req.json();
    // Unseal proxied /api/m/… urls back to REAL provider urls BEFORE the host allowlist.
    const imageUrl = resolveInput(rawImageUrl);
    const maskUrl = resolveInput(rawMaskUrl);
    if (!imageUrl || !maskUrl) return NextResponse.json({ error: "imageUrl and maskUrl are required" }, { status: 400 });
    if (!isAllowedImageHost(imageUrl) || !isAllowedImageHost(maskUrl)) {
      return NextResponse.json({ error: "无效的图片或蒙版地址,请重新上传。" }, { status: 400 });
    }

    const [imgRes, maskRes] = await Promise.all([fetch(imageUrl), fetch(maskUrl)]);
    if (!imgRes.ok) throw new Error(`fetch image failed ${imgRes.status}`);
    if (!maskRes.ok) throw new Error(`fetch mask failed ${maskRes.status}`);
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    const maskBuf = Buffer.from(await maskRes.arrayBuffer());

    const meta = await sharp(imgBuf).metadata();
    const W = meta.width ?? 1024, H = meta.height ?? 1024;
    const scale = Math.min(1, MAX_SIDE / Math.max(W, H));
    const tw = Math.max(1, Math.round(W * scale));
    const th = Math.max(1, Math.round(H * scale));

    // Mask: white = repaint, black = keep. Resize to the exact target dims.
    const maskOut = await sharp(maskBuf).resize(tw, th, { fit: "fill" }).png().toBuffer();
    const maskForFlux = await fal.storage.upload(new Blob([new Uint8Array(maskOut)], { type: "image/png" }));

    // Image: reuse the original URL when already within the cap; otherwise
    // downscale to the target dims and re-upload so it matches the mask exactly.
    let imageForFlux = imageUrl;
    if (scale < 1) {
      const imgOut = await sharp(imgBuf).resize(tw, th, { fit: "fill" }).png().toBuffer();
      imageForFlux = await fal.storage.upload(new Blob([new Uint8Array(imgOut)], { type: "image/png" }));
    }

    // The mask inherently protects unmasked product pixels; prompt steers the masked area only.
    const fullPrompt =
      (prompt || "") +
      " — blend seamlessly with the surrounding image; match lighting, perspective, color and style; keep everything outside the masked area untouched.";

    const result = await fal.subscribe("fal-ai/flux-pro/v1/fill", {
      input: {
        image_url: imageForFlux,
        mask_url: maskForFlux,
        prompt: fullPrompt,
      },
    });
    const url = ((result.data as { images?: Array<{ url: string }> })?.images ?? [])[0]?.url;
    if (!url) throw new Error("No result from flux-pro/v1/fill");
    return NextResponse.json({ url: proxify(url) });
    });
  } catch (err) {
    console.error("[inpaint] error:", err);
    return safeErrorResponse(err);
  }
}
