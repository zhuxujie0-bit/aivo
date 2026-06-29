import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { imageUrl: rawImageUrl, left, top, width, height } = await req.json();
    // Unseal a proxied /api/m/… url back to the REAL provider url BEFORE the host allowlist.
    const imageUrl = resolveInput(rawImageUrl);
    if (!imageUrl) return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });
    if (!isAllowedImageHost(imageUrl)) {
      return NextResponse.json({ error: "无效的图片地址,请重新上传图片。" }, { status: 400 });
    }

    const fL = Number(left), fT = Number(top), fW = Number(width), fH = Number(height);
    if (![fL, fT, fW, fH].every((n) => Number.isFinite(n))) {
      return NextResponse.json({ error: "left, top, width, height must be numbers (0..1 fractions)" }, { status: 400 });
    }

    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());

    const meta = await sharp(buf).metadata();
    const imgW = meta.width ?? 0;
    const imgH = meta.height ?? 0;
    if (imgW < 1 || imgH < 1) throw new Error("Could not read image dimensions");

    // Convert fractions → pixels and clamp inside bounds.
    let cropLeft = Math.round(fL * imgW);
    let cropTop = Math.round(fT * imgH);
    let cropW = Math.round(fW * imgW);
    let cropH = Math.round(fH * imgH);

    cropLeft = Math.min(Math.max(0, cropLeft), imgW - 1);
    cropTop = Math.min(Math.max(0, cropTop), imgH - 1);
    cropW = Math.max(1, Math.min(cropW, imgW - cropLeft));
    cropH = Math.max(1, Math.min(cropH, imgH - cropTop));

    const out = await sharp(buf)
      .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
      .png()
      .toBuffer();

    const url = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "image/png" }));
    if (!url) throw new Error("Failed to upload cropped image");
    return NextResponse.json({ url: proxify(url) });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
