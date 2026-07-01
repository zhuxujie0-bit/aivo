import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { isAllowedImageHost, isAllowedMediaHost } from "@/lib/url-allowlist";
import { makeZip } from "@/lib/zip";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { resolveUserId } from "@/lib/credit-guard";
import { userHasPaidPlan } from "@/lib/credits";
import { watermarkImageBuffer, WATERMARK_TEXT } from "@/lib/watermark";

export const maxDuration = 120;

type Layer = { url: string; x: number; y: number; w: number; h: number; rotation?: number; kind?: "image" | "video" };
type Format = "jpg" | "png" | "webp";

const MAX_LAYERS = 40;
const MAX_DIM = 2048;

// Convert a buffer to the requested format/quality (mirrors /api/download).
async function convert(buf: Buffer, format: Format, quality: number): Promise<{ data: Buffer; ext: string; mime: string }> {
  const q = Math.min(100, Math.max(1, quality));
  if (format === "png") return { data: await sharp(buf).png({ compressionLevel: Math.round((100 - q) / 11) }).toBuffer(), ext: "png", mime: "image/png" };
  if (format === "webp") return { data: await sharp(buf).webp({ quality: q }).toBuffer(), ext: "webp", mime: "image/webp" };
  return { data: await sharp(buf).jpeg({ quality: q, mozjpeg: true }).toBuffer(), ext: "jpg", mime: "image/jpeg" };
}

function fileResponse(data: Buffer, mime: string, filename: string): NextResponse {
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(data.length),
    },
  });
}

// Canvas export. Two modes:
//   flatten → composite every layer at its relative geometry into one image.
//   items   → convert each layer separately and bundle them into a STORE zip.
// Shares the sequential-decode compositor + 2048 cap from /api/merge.
export async function POST(req: NextRequest) {
  try {
    const { layers, outW, outH, format = "jpg", quality = 90, mode = "flatten", background = "white", watermark } =
      (await req.json()) as {
        layers: Layer[]; outW: number; outH: number;
        format?: Format; quality?: number; mode?: "flatten" | "items";
        background?: "white" | "transparent"; watermark?: string;
      };

    if (!Array.isArray(layers) || layers.length < 1) return NextResponse.json({ error: "need at least 1 layer" }, { status: 400 });
    if (layers.length > MAX_LAYERS) return NextResponse.json({ error: `too many layers (max ${MAX_LAYERS})` }, { status: 400 });

    // Resolve any client-supplied proxied urls back to the REAL provider urls BEFORE the
    // host allowlist checks + server-side fetch below (covers both items and flatten modes).
    for (const l of layers) l.url = resolveInput(l.url);

    // 免费/仅充值档用户导出 → 图片打 AIVO 水印;买过订阅套餐的用户拿干净图。
    // 视频水印很重(ffmpeg 重编码),ZIP 里可能多条 → 会顶爆 120s 上限,故 ZIP 内视频
    // 直接透传;单条视频下载走 /api/download-video 才打视频水印。
    const applyMark = !(await userHasPaidPlan(resolveUserId(req)));

    // ── items mode: bundle each layer into a zip (images converted, videos passed through) ──
    if (mode === "items") {
      // Validate against the media allowlist (permits 火山/Ark video hosts too).
      for (const l of layers) {
        if (!isAllowedMediaHost(l.url)) return NextResponse.json({ error: "layer host not allowed" }, { status: 400 });
      }
      const fmt = format;
      const files: { name: string; data: Uint8Array }[] = [];
      // Per-layer best-effort: a single un-fetchable layer (e.g. a video still
      // rendering → 404) must NOT sink the whole zip. Skip the bad one, count it,
      // and keep bundling the rest. Only if EVERY layer fails do we 400.
      let skipped = 0;
      for (let i = 0; i < layers.length; i++) {
        const nn = String(i + 1).padStart(2, "0");
        try {
          const res = await fetch(layers[i].url);
          if (!res.ok) { skipped++; continue; }
          const buf = Buffer.from(await res.arrayBuffer());
          if (layers[i].kind === "video") {
            // Video bytes go in raw — sharp can't process video; ZIP-video watermark
            // skipped to protect the 120s route budget (see applyMark note above).
            files.push({ name: `素材-${nn}.mp4`, data: new Uint8Array(buf) });
          } else {
            let ibuf: Buffer = buf;
            if (applyMark) {
              try { ibuf = await watermarkImageBuffer(buf); }
              catch (e) { console.error(`[export] watermark layer ${nn} skipped:`, String(e)); }
            }
            const { data, ext } = await convert(ibuf, fmt, quality);
            files.push({ name: `图层-${nn}.${ext}`, data: new Uint8Array(data) });
          }
        } catch (err) {
          // Network error / corrupt-image decode failure → skip this layer too.
          console.error(`[export] layer ${nn} skipped:`, String(err));
          skipped++;
        }
      }
      if (files.length === 0) {
        return NextResponse.json({ error: "所有素材都无法获取" }, { status: 400 });
      }
      const zip = makeZip(files);
      return new NextResponse(new Uint8Array(Buffer.from(zip)), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="canvas.zip"`,
          "Content-Length": String(zip.length),
          "X-Export-Skipped": String(skipped),
        },
      });
    }

    // ── flatten mode: composite onto one canvas (images only) ──
    // Validate against the stricter image allowlist; videos cannot be flattened.
    for (const l of layers) {
      if (l.kind === "video") return NextResponse.json({ error: "视频无法合并为一张图,请用打包每张" }, { status: 400 });
      if (!isAllowedImageHost(l.url)) return NextResponse.json({ error: "layer host not allowed" }, { status: 400 });
    }
    if (!(outW > 0 && outH > 0)) return NextResponse.json({ error: "bad output dims" }, { status: 400 });
    const scale = Math.min(MAX_DIM / Math.max(outW, outH), 4);
    const W = Math.max(1, Math.round(outW * scale));
    const H = Math.max(1, Math.round(outH * scale));

    const comps: sharp.OverlayOptions[] = [];
    for (const l of layers) {
      if (!(l.w > 0 && l.h > 0)) return NextResponse.json({ error: "bad layer dims" }, { status: 400 });
      const res = await fetch(l.url);
      if (!res.ok) return NextResponse.json({ error: `failed to fetch layer (${res.status})` }, { status: 502 });
      const buf = Buffer.from(await res.arrayBuffer());
      const w = Math.max(1, Math.round(l.w * scale));
      const h = Math.max(1, Math.round(l.h * scale));
      const resized = sharp(buf).resize(w, h, { fit: "fill" });
      if (l.rotation) {
        const rotated = await resized.png().toBuffer()
          .then((b) => sharp(b).rotate(l.rotation!, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
        const rm = await sharp(rotated).metadata();
        comps.push({
          input: rotated,
          left: Math.round((l.x + l.w / 2) * scale - (rm.width ?? w) / 2),
          top: Math.round((l.y + l.h / 2) * scale - (rm.height ?? h) / 2),
        });
      } else {
        comps.push({ input: await resized.png().toBuffer(), left: Math.round(l.x * scale), top: Math.round(l.y * scale) });
      }
    }

    // Bottom-right text watermark. Free/topup-only users are FORCED to AIVO (overrides
    // any client-supplied text); paid-plan users keep their own optional canvas watermark.
    const effWatermark = applyMark ? WATERMARK_TEXT : (typeof watermark === "string" ? watermark : "");
    if (effWatermark.trim()) {
      const text = effWatermark.trim().slice(0, 40).replace(/[<>&]/g, "");
      const fs = Math.max(16, Math.round(Math.min(W, H) * 0.035));
      const padX = Math.round(fs * 0.7), padY = Math.round(fs * 0.5);
      const boxW = Math.round(text.length * fs * 0.62) + padX * 2;
      const boxH = fs + padY * 2;
      const svg = `<svg width="${boxW}" height="${boxH}" xmlns="http://www.w3.org/2000/svg"><text x="${padX}" y="${padY + fs * 0.82}" font-family="Arial, sans-serif" font-size="${fs}" font-weight="600" fill="rgba(255,255,255,0.55)">${text}</text></svg>`;
      comps.push({ input: Buffer.from(svg), left: Math.max(0, W - boxW - padX), top: Math.max(0, H - boxH - padY) });
    }

    const transparent = background === "transparent" && format !== "jpg";
    const bg = transparent ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 255, g: 255, b: 255, alpha: 1 };
    const flat = await sharp({ create: { width: W, height: H, channels: 4, background: bg } })
      .composite(comps)
      .png()
      .toBuffer();

    const { data, ext, mime } = await convert(flat, format, quality);
    return fileResponse(data, mime, `canvas.${ext}`);
  } catch (err) {
    return safeErrorResponse(err);
  }
}
