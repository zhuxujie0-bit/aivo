import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";

fal.config({ credentials: process.env.FAL_KEY });

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    console.log("[upload] file:", file.name, file.type, file.size);

    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // Convert to JPEG — handles HEIC, WebP, PNG, BMP, TIFF, and any other format
    // HEIC (iPhone photos on macOS) is the most common unsupported format
    const jpegBuffer = await sharp(inputBuffer)
      .rotate() // auto-rotate based on EXIF orientation
      .jpeg({ quality: 90 })
      .toBuffer();

    const blob = new Blob([new Uint8Array(jpegBuffer)], { type: "image/jpeg" });
    const url = await fal.storage.upload(blob);

    console.log("[upload] done:", url?.slice(0, 80));
    return NextResponse.json({ url });
  } catch (err) {
    console.error("[upload] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
