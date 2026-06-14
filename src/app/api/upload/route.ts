import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { validateMedia } from "@/lib/fal-media";

fal.config({ credentials: process.env.FAL_KEY });

export const maxDuration = 60;

interface UploadedFile {
  url: string;
  kind: "image" | "audio" | "video";
  mime: string;
  name: string;
}

// Process one file:
//   - image → re-encode to JPEG via sharp (today's behavior), upload to fal.storage
//   - audio/video → validate type + size, pass through to fal.storage untouched
async function processFile(file: File): Promise<UploadedFile> {
  const validation = validateMedia(file.type, file.size);
  if (!validation.ok || !validation.kind) {
    throw new Error(validation.error || "Invalid media");
  }
  const kind = validation.kind;

  console.log("[upload] file:", file.name, file.type, file.size, "→", kind);

  if (kind === "image") {
    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // Convert to JPEG — handles HEIC, WebP, PNG, BMP, TIFF, and any other format.
    // HEIC (iPhone photos on macOS) is the most common unsupported format.
    const jpegBuffer = await sharp(inputBuffer)
      .rotate() // auto-rotate based on EXIF orientation
      .jpeg({ quality: 90 })
      .toBuffer();

    const blob = new Blob([new Uint8Array(jpegBuffer)], { type: "image/jpeg" });
    const url = await fal.storage.upload(blob);
    return { url, kind, mime: "image/jpeg", name: file.name };
  }

  // audio / video — pass through untouched
  const url = await fal.storage.upload(file);
  return { url, kind, mime: file.type, name: file.name };
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    // New multi-file path: formData.getAll("files")
    const multiFiles = formData.getAll("files").filter((f): f is File => f instanceof File);
    // Legacy single-file path: formData.get("file")
    const legacyFile = formData.get("file");
    const singleFile = legacyFile instanceof File ? legacyFile : null;

    const inputFiles: File[] = [...multiFiles];
    if (singleFile) inputFiles.push(singleFile);

    if (inputFiles.length === 0) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const results = await Promise.all(inputFiles.map(processFile));

    console.log("[upload] done:", results.length, "file(s)");

    // Backward-compatible: when a single legacy `file` was used (and no multi
    // files), ALSO return top-level { url } so existing callers don't break.
    if (singleFile && multiFiles.length === 0) {
      const only = results[results.length - 1];
      return NextResponse.json({ url: only.url, files: results });
    }

    return NextResponse.json({ files: results });
  } catch (err) {
    console.error("[upload] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
