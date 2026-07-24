import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import { editImages } from "@/lib/openai-image";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 180;

const SEEDREAM_ENHANCE_PROMPT = [
  "AI 超清增强：在不改变原图的构图、产品外形、比例、颜色、Logo、文字、标签和材质的前提下，",
  "提升清晰度与细节，轻度去除压缩噪点和模糊。",
  "保持真实电商产品摄影质感，不新增或删除任何物体，不改写任何可见文字。",
].join("");

async function enhanceWithSeedream(imageUrl: string): Promise<string> {
  const urls = await editImages({
    prompt: SEEDREAM_ENHANCE_PROMPT,
    imageUrl,
    size: "auto",
    quality: "high",
    n: 1,
    outputFormat: "png",
    inputFidelity: "high",
    providerScope: "ai-tool",
  });
  const url = urls[0];
  if (!url) throw new Error("No result from Seedream enhance");
  return url;
}

async function enhanceImageSafely(imageUrl: string): Promise<string> {
  const ref = await fetch(imageUrl);
  if (!ref.ok) throw new Error(`Failed to fetch source image: ${ref.status}`);

  const sourceType = (ref.headers.get("content-type") || "").toLowerCase();
  const sourceBytes = Buffer.from(await ref.arrayBuffer());
  const input = sharp(sourceBytes, { limitInputPixels: false }).rotate();
  const metadata = await input.metadata();

  const width = metadata.width || 0;
  const height = metadata.height || 0;
  const hasAlpha = !!metadata.hasAlpha;
  const isPngLike = hasAlpha || sourceType.includes("png") || sourceType.includes("webp");

  const maxSide = Math.max(width, height);
  const upscaleRatio = maxSide > 0 && maxSide < 1400 ? 2 : 1;
  const targetWidth = width > 0 ? Math.min(Math.round(width * upscaleRatio), 2400) : undefined;
  const targetHeight = height > 0 ? Math.min(Math.round(height * upscaleRatio), 2400) : undefined;

  // Product shots, especially transparent / reflective items, break when a
  // generative model "enhances" by repainting them. Keep this path fully
  // deterministic: mild upscale for small inputs, then denoise + local contrast
  // + sharpen. This makes AI超清 meaningfully different from 4x 无损放大 while
  // preserving the exact product structure.
  let pipeline = input
    .resize(targetWidth, targetHeight, {
      fit: "inside",
      withoutEnlargement: false,
      kernel: sharp.kernel.lanczos3,
    })
    .median(1)
    .linear(1.02, -(hasAlpha ? 0 : 2))
    .gamma(1.03)
    .sharpen({ sigma: 1.05, m1: 0.25, m2: 1.4, x1: 2, y2: 8, y3: 12 });

  if (isPngLike) {
    pipeline = pipeline.png({ compressionLevel: 9 });
  } else {
    pipeline = pipeline.jpeg({ quality: 96, mozjpeg: true });
  }

  const outputBuffer = await pipeline.toBuffer();
  const mime = isPngLike ? "image/png" : "image/jpeg";
  const blob = new Blob([new Uint8Array(outputBuffer)], { type: mime });
  return fal.storage.upload(blob);
}

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "enhance", async () => {
      const { imageUrl: rawImageUrl } = await req.json();
      // Unseal a proxied /api/m/… url back to the REAL provider url before the provider call.
      const imageUrl = resolveInput(rawImageUrl);
      if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

      try {
        const seedreamUrl = await enhanceWithSeedream(imageUrl);
        return NextResponse.json({ url: proxify(seedreamUrl) });
      } catch (err) {
        console.warn("[ai-tool/enhance] Seedream enhance failed, falling back to local enhance:", String(err));
      }

      try {
        const safeEnhancedUrl = await enhanceImageSafely(imageUrl);
        return NextResponse.json({ url: proxify(safeEnhancedUrl) });
      } catch (err) {
        console.warn("[ai-tool/enhance] local enhance failed, falling back to aura-sr:", String(err));
      }

      const fallback = await fal.subscribe("fal-ai/aura-sr", {
        input: { image_url: imageUrl, upscale_factor: 2, overlapping_tiles: true },
      });
      const fallbackData = fallback.data as { image?: { url: string }; images?: Array<{ url: string }> };
      const fallbackUrl = fallbackData?.image?.url ?? fallbackData?.images?.[0]?.url;
      if (!fallbackUrl) throw new Error("No result from enhance fallback");
      return NextResponse.json({ url: proxify(fallbackUrl) });
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
