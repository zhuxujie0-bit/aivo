import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { runAiToolCharge } from "@/lib/credit-guard";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";
import { editImages } from "@/lib/openai-image";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 180;

type EnhanceMode = "preserve" | "creative";

type CreativeValidation = {
  accepted: boolean;
  reason?: "aspect" | "structure" | "unreadable";
};

const SEEDREAM_CREATIVE_PROMPT = [
  "AI 超清增强（Seedream 5.0 Pro 商品图模式）：以输入图作为唯一产品参考，输出同一主体、同一视角、同一裁切和同一白色背景。",
  "严格保留产品外形、比例、颜色、Logo、文字、标签、瓶盖、挂扣和所有可见结构；不新增、删除、移动或改写任何物体与文字。",
  "仅提升分辨率、清晰度、降噪、光影和摄影质感。对透明、反光、金属或玻璃材质，必须沿用输入图边缘与内部结构，不能重绘、变形或虚构细节。",
].join("");

function parseEnhanceMode(value: unknown): EnhanceMode {
  return value === "creative" ? "creative" : "preserve";
}

async function enhanceWithSeedream(imageUrl: string): Promise<string> {
  const urls = await editImages({
    prompt: SEEDREAM_CREATIVE_PROMPT,
    imageUrl,
    size: "auto",
    quality: "high",
    n: 1,
    outputFormat: "png",
    providerScope: "ai-tool",
  });
  const url = urls[0];
  if (!url) throw new Error("No result from Seedream creative enhance");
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

  // This is the default route. It only runs deterministic image operations, so
  // product geometry, labels, logos and transparent materials cannot be redrawn.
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

async function prepareSeedreamReference(imageUrl: string): Promise<{ url: string; flattened: boolean }> {
  const ref = await fetch(imageUrl);
  if (!ref.ok) throw new Error(`Failed to fetch Seedream reference: ${ref.status}`);

  const sourceBytes = Buffer.from(await ref.arrayBuffer());
  const input = sharp(sourceBytes, { limitInputPixels: false }).rotate();
  const metadata = await input.metadata();
  if (!metadata.hasAlpha) return { url: imageUrl, flattened: false };

  // Seedream receives a solid reference frame for PNG/WebP inputs. This prevents
  // the alpha channel from being interpreted as a missing product area to redraw.
  const outputBuffer = await input
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 100, mozjpeg: true })
    .toBuffer();
  const blob = new Blob([new Uint8Array(outputBuffer)], { type: "image/jpeg" });
  return { url: await fal.storage.upload(blob), flattened: true };
}

function meanEdgeDifference(source: Buffer, candidate: Buffer, width: number, height: number): number {
  let total = 0;
  let samples = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const sourceEdge = Math.abs(source[index + 1] - source[index - 1]) + Math.abs(source[index + width] - source[index - width]);
      const candidateEdge = Math.abs(candidate[index + 1] - candidate[index - 1]) + Math.abs(candidate[index + width] - candidate[index - width]);
      total += Math.abs(sourceEdge - candidateEdge);
      samples += 1;
    }
  }
  return samples === 0 ? 1 : total / (samples * 510);
}

async function validateCreativeEnhancement(sourceUrl: string, candidateUrl: string): Promise<CreativeValidation> {
  try {
    const [sourceResponse, candidateResponse] = await Promise.all([fetch(sourceUrl), fetch(candidateUrl)]);
    if (!sourceResponse.ok || !candidateResponse.ok) return { accepted: false, reason: "unreadable" };

    const [sourceBytes, candidateBytes] = await Promise.all([
      sourceResponse.arrayBuffer().then(Buffer.from),
      candidateResponse.arrayBuffer().then(Buffer.from),
    ]);
    const [sourceMeta, candidateMeta] = await Promise.all([
      sharp(sourceBytes, { limitInputPixels: false }).rotate().metadata(),
      sharp(candidateBytes, { limitInputPixels: false }).rotate().metadata(),
    ]);
    const sourceAspect = (sourceMeta.width || 1) / (sourceMeta.height || 1);
    const candidateAspect = (candidateMeta.width || 1) / (candidateMeta.height || 1);
    if (Math.abs(sourceAspect - candidateAspect) / sourceAspect > 0.015) return { accepted: false, reason: "aspect" };

    const previewSize = 128;
    const [sourcePreview, candidatePreview] = await Promise.all([
      sharp(sourceBytes, { limitInputPixels: false }).rotate().resize(previewSize, previewSize, { fit: "fill" }).greyscale().raw().toBuffer(),
      sharp(candidateBytes, { limitInputPixels: false }).rotate().resize(previewSize, previewSize, { fit: "fill" }).greyscale().raw().toBuffer(),
    ]);
    if (meanEdgeDifference(sourcePreview, candidatePreview, previewSize, previewSize) > 0.16) {
      return { accepted: false, reason: "structure" };
    }
    return { accepted: true };
  } catch {
    return { accepted: false, reason: "unreadable" };
  }
}

async function preserveResponse(imageUrl: string, options: { autoFallback?: boolean; notice?: string } = {}) {
  try {
    const safeEnhancedUrl = await enhanceImageSafely(imageUrl);
    return NextResponse.json({
      url: proxify(safeEnhancedUrl),
      mode: "preserve",
      autoFallback: !!options.autoFallback,
      notice: options.notice || "已使用保真超清：产品轮廓、Logo 和文字保持锁定。",
    });
  } catch (err) {
    console.error("[ai-tool/enhance] preserve enhancement failed; refusing generative fallback:", String(err));
    return NextResponse.json(
      { error: "保真超清处理失败，请稍后重试。为避免改变产品结构，系统没有改用生成式模型。" },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    return await runAiToolCharge(req, "enhance", async () => {
      const { imageUrl: rawImageUrl, mode } = await req.json();
      const imageUrl = resolveInput(rawImageUrl);
      if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });

      const requestedMode = parseEnhanceMode(mode);
      if (requestedMode === "preserve") return preserveResponse(imageUrl);

      try {
        const { url: seedreamReferenceUrl, flattened } = await prepareSeedreamReference(imageUrl);
        const seedreamUrl = await enhanceWithSeedream(seedreamReferenceUrl);
        const validation = await validateCreativeEnhancement(imageUrl, seedreamUrl);
        if (!validation.accepted) {
          console.warn("[ai-tool/enhance] Seedream output needs visual review:", validation.reason);
        }
        return NextResponse.json({
          url: proxify(seedreamUrl),
          mode: "creative",
          provider: "seedream",
          autoFallback: false,
          notice: validation.accepted
            ? `已使用 Seedream 5.0 Pro 质感增强${flattened ? "（透明通道已转为白底参考图）" : ""}。`
            : "已使用 Seedream 5.0 Pro 生成增强结果；系统检测到细节差异，请先确认产品结构后使用。",
        });
      } catch (err) {
        console.error("[ai-tool/enhance] Seedream creative enhancement failed:", String(err));
        return NextResponse.json(
          { error: "Seedream 质感增强未完成，请稍后重试。系统没有回退到基础放大。" },
          { status: 502 },
        );
      }
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
