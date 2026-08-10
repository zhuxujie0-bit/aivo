import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import sharp from "sharp";
import { validateMedia } from "@/lib/fal-media";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { extractCloneAudioBuffer } from "@/lib/audio-extraction";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  bindSpokespersonMedia,
  getJob,
} from "@/lib/spokesperson-jobs";

fal.config({ credentials: process.env.FAL_KEY });

export const maxDuration = 120;
const MAX_UPLOAD_FILES = 12;
const MAX_UPLOAD_TOTAL_BYTES = 250 * 1024 * 1024;
const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_RATE_MAX_REQUESTS = 30;
const uploadWindows = new Map<string, number[]>();

interface UploadedFile {
  url: string;
  kind: "image" | "audio" | "video";
  mime: string;
  name: string;
  cloneAudioUrl?: string;
}

function isUploadRateLimited(userId: string): boolean {
  const cutoff = Date.now() - UPLOAD_RATE_WINDOW_MS;
  const recent = (uploadWindows.get(userId) || []).filter((at) => at > cutoff);
  if (recent.length >= UPLOAD_RATE_MAX_REQUESTS) {
    uploadWindows.set(userId, recent);
    return true;
  }
  recent.push(Date.now());
  uploadWindows.set(userId, recent);
  return false;
}

function isLocalSpokespersonJobId(spokespersonJobId: string): boolean {
  return spokespersonJobId.startsWith("local-");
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
async function processFile(file: File, extractAudio: boolean): Promise<UploadedFile> {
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

  if (kind === "video" && extractAudio) {
    const startedAt = Date.now();
    const bytes = Buffer.from(await file.arrayBuffer());
    const originalUpload = fal.storage.upload(
      new Blob([new Uint8Array(bytes)], { type: file.type || "video/mp4" }),
    );
    let cloneAudioUrl: string | undefined;
    try {
      const mp3 = await extractCloneAudioBuffer(bytes);
      cloneAudioUrl = await fal.storage.upload(
        new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }),
      );
      console.info("[upload] clone audio prepared", {
        inputBytes: bytes.length,
        outputBytes: mp3.length,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      // Upload remains usable even when extraction is unavailable. The voice
      // clone route keeps a backwards-compatible video extraction fallback.
      console.warn("[upload] clone audio preparation failed:", String(error));
    }
    return {
      url: await originalUpload,
      kind,
      mime: file.type,
      name: file.name,
      cloneAudioUrl,
    };
  }

  // audio / video — pass through untouched
  const url = await fal.storage.upload(file);
  return { url, kind, mime: file.type, name: file.name };
}

export async function POST(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    if (isUploadRateLimited(session.userId)) {
      return NextResponse.json({ error: "upload rate limit exceeded" }, { status: 429 });
    }

    const returnRawUrls = ["1", "true", "yes"].includes(
      (new URL(req.url).searchParams.get("raw") || "").toLowerCase(),
    );
    const extractAudio = ["1", "true", "yes"].includes(
      (new URL(req.url).searchParams.get("extractAudio") || "").toLowerCase(),
    );
    const spokespersonJobId = (new URL(req.url).searchParams.get("spokespersonJobId") || "").trim();
    const spokespersonRole = (new URL(req.url).searchParams.get("spokespersonRole") || "").trim();
    const shouldPersistSpokespersonJob = spokespersonJobId && !isLocalSpokespersonJobId(spokespersonJobId);
    if (spokespersonJobId) {
      if (spokespersonRole !== "clip" && spokespersonRole !== "sample") {
        return NextResponse.json({ error: "invalid spokespersonRole" }, { status: 400 });
      }
    }
    if (shouldPersistSpokespersonJob) {
      const job = await getJob(spokespersonJobId, session.userId);
      if (!job) {
        return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
      }
    }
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
    if (inputFiles.length > MAX_UPLOAD_FILES) {
      return NextResponse.json(
        { error: `Too many files (max ${MAX_UPLOAD_FILES})` },
        { status: 413 },
      );
    }
    const totalBytes = inputFiles.reduce((total, file) => total + file.size, 0);
    if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
      return NextResponse.json(
        { error: "Upload total is too large" },
        { status: 413 },
      );
    }
    if (extractAudio && inputFiles.length !== 1) {
      return NextResponse.json(
        { error: "Audio extraction accepts exactly one video" },
        { status: 400 },
      );
    }

    const results: UploadedFile[] = [];
    for (const file of inputFiles) {
      results.push(await processFile(file, extractAudio));
    }
    if (spokespersonJobId) {
      if (results.length !== 1) {
        return NextResponse.json({ error: "spokesperson upload accepts one file" }, { status: 400 });
      }
    }
    if (shouldPersistSpokespersonJob) {
      const bound = await bindSpokespersonMedia(
        spokespersonJobId,
        session.userId,
        spokespersonRole as "clip" | "sample",
        { url: results[0].url, cloneAudioUrl: results[0].cloneAudioUrl },
      );
      if (!bound) {
        return NextResponse.json(
          { error: "uploaded media could not be bound to the job" },
          { status: 503 },
        );
      }
    }

    console.log("[upload] done:", results.length, "file(s)");

    // Most surfaces should keep provider media hidden behind /api/m/… . The clip
    // studio is a special case: it immediately POSTs the uploaded video back to
    // the server/HeyGen, so it can request raw public https urls to avoid proxy
    // token mismatches breaking clip creation after upload.
    const files = returnRawUrls
      ? results
      : results.map((f) => ({
          ...f,
          url: proxify(f.url),
          cloneAudioUrl: f.cloneAudioUrl ? proxify(f.cloneAudioUrl) : undefined,
        }));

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
