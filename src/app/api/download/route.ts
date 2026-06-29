import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";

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
    const buffer = Buffer.from(await res.arrayBuffer());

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
