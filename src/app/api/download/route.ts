import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { resolveUserId } from "@/lib/credit-guard";
import { userHasPaidPlan } from "@/lib/credits";
import { watermarkImageBuffer } from "@/lib/watermark";

export async function POST(req: NextRequest) {
  try {
    const { imageUrl: rawImageUrl, format = "jpg", quality = 90 } = await req.json() as {
      imageUrl: string;
      format?: "jpg" | "png" | "webp";
      quality?: number;
    };

    if (!rawImageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });
    // Resolve a client-supplied proxied url back to the REAL provider url so we fetch the real bytes.
    const imageUrl = resolveInput(rawImageUrl);
    if (!isAllowedImageHost(imageUrl)) return NextResponse.json({ error: "imageUrl host not allowed" }, { status: 400 });

    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
    let buffer: Buffer = Buffer.from(await res.arrayBuffer());

    // 免费/仅充值档用户导出 → 右下角烧进 AIVO 水印;买过订阅套餐的用户不打。
    // 水印失败绝不该让下载失败,失败就下原图。
    const paidPlan = await userHasPaidPlan(resolveUserId(req));
    if (!paidPlan) {
      try { buffer = await watermarkImageBuffer(buffer); }
      catch (e) { console.error("[download] image watermark failed, serving clean:", String(e)); }
    }

    let converted: Buffer;
    let contentType: string;
    let ext: string;

    const q = Math.min(100, Math.max(1, quality));

    if (format === "png") {
      converted = await sharp(buffer).png({ compressionLevel: Math.round((100 - q) / 11) }).toBuffer();
      contentType = "image/png";
      ext = "png";
    } else if (format === "webp") {
      converted = await sharp(buffer).webp({ quality: q }).toBuffer();
      contentType = "image/webp";
      ext = "webp";
    } else {
      converted = await sharp(buffer).jpeg({ quality: q, mozjpeg: true }).toBuffer();
      contentType = "image/jpeg";
      ext = "jpg";
    }

    return new NextResponse(new Uint8Array(converted), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="szyqai.${ext}"`,
        "Content-Length": String(converted.length),
      },
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
