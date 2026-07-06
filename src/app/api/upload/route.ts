import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { validateMedia } from "@/lib/fal-media";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });

export const maxDuration = 60;

interface UploadedFile {
  url: string;
  kind: "image" | "audio" | "video";
  mime: string;
  name: string;
}

// Process one file (transparency-safe; never flattens alpha onto a black matte):
//   - image:
//       · SVG → rasterize to transparent PNG (fal won't serve SVG inline)
//       · WebP / GIF → pass through untouched (alpha / animation)
//       · PNG → sharp.rotate().png() (normalizes EXIF orientation, keeps alpha)
//       · JPEG → sharp.rotate().jpeg() (opaque photos, fixes orientation)
//       · HEIC / TIFF / BMP / anything else → sharp.rotate().png() (alpha-safe,
//         since browsers can't display those directly)
//   - audio/video → validate type + size, pass through to fal.storage untouched
async function processFile(file: File): Promise<UploadedFile> {
  const validation = validateMedia(file.type, file.size);
  if (!validation.ok || !validation.kind) {
    throw new Error(validation.error || "Invalid media");
  }
  const kind = validation.kind;
  const type = file.type.toLowerCase();

  console.log("[upload] file:", file.name, file.type, file.size, "→", kind);

  if (kind === "image") {
    // 1a. SVG → rasterize to a high-res TRANSPARENT PNG. We cannot pass SVG
    //     through: fal.media serves uploaded SVG as `application/octet-stream`
    //     with `content-disposition: attachment` + `nosniff`, so an <img src>
    //     won't render it. PNG keeps transparency AND displays. (For a true
    //     vector logo, reference a static asset via the URL field, e.g.
    //     /engintel-logo.svg — Next serves that as image/svg+xml inline.)
    if (type === "image/svg+xml") {
      const svgBuffer = Buffer.from(await file.arrayBuffer());
      const pngBuffer = await sharp(svgBuffer, { density: 200 })
        .resize({ width: 1200, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      const blob = new Blob([new Uint8Array(pngBuffer)], { type: "image/png" });
      const url = await fal.storage.upload(blob);
      return { url, kind, mime: "image/png", name: file.name.replace(/\.svg$/i, ".png") };
    }

    // 1b. WebP & GIF → pass through untouched (raster with alpha/animation,
    //     served correctly by fal). Upload the original File so bytes + mime
    //     are preserved exactly.
    if (type === "image/webp" || type === "image/gif") {
      const url = await fal.storage.upload(file);
      return { url, kind, mime: file.type, name: file.name };
    }

    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // 2. JPEG → keep JPEG (already opaque photos; rotate fixes EXIF orientation).
    if (type === "image/jpeg") {
      const jpegBuffer = await sharp(inputBuffer)
        .rotate()
        .jpeg({ quality: 90 })
        .toBuffer();
      const blob = new Blob([new Uint8Array(jpegBuffer)], { type: "image/jpeg" });
      const url = await fal.storage.upload(blob);
      return { url, kind, mime: "image/jpeg", name: file.name };
    }

    // 3. PNG (keep PNG to preserve alpha) and everything else sharp can decode
    //    but browsers can't show (HEIC, TIFF, BMP, …) → PNG, which preserves
    //    any transparency. rotate() still normalizes EXIF orientation.
    const pngBuffer = await sharp(inputBuffer)
      .rotate()
      .png()
      .toBuffer();
    const blob = new Blob([new Uint8Array(pngBuffer)], { type: "image/png" });
    const url = await fal.storage.upload(blob);
    return { url, kind, mime: "image/png", name: file.name };
  }

  // audio / video — pass through untouched
  const url = await fal.storage.upload(file);
  return { url, kind, mime: file.type, name: file.name };
}

export async function POST(req: NextRequest) {
  try {
    const returnRawUrls = ["1", "true", "yes"].includes(
      (new URL(req.url).searchParams.get("raw") || "").toLowerCase(),
    );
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

    // Most surfaces should keep provider media hidden behind /api/m/… . The clip
    // studio is a special case: it immediately POSTs the uploaded video back to
    // the server/HeyGen, so it can request raw public https urls to avoid proxy
    // token mismatches breaking clip creation after upload.
    const files = returnRawUrls
      ? results
      : results.map((f) => ({ ...f, url: proxify(f.url) }));

    // Backward-compatible: when a single legacy `file` was used (and no multi
    // files), ALSO return top-level { url } so existing callers don't break.
    if (singleFile && multiFiles.length === 0) {
      const only = files[files.length - 1];
      return NextResponse.json({ url: only.url, files });
    }

    return NextResponse.json({ files });
  } catch (err) {
    console.error("[upload] error:", err);
    return safeErrorResponse(err);
  }
}
