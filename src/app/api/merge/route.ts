import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { fal } from "@fal-ai/client";
import { isAllowedImageHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

fal.config({ credentials: process.env.FAL_KEY });
export const maxDuration = 60;

type Layer = { url: string; x: number; y: number; w: number; h: number; rotation?: number };

// 合并图层: composite the selected canvas images into one PNG at their relative
// geometry (canvas units in, pixels out via a bounded render scale). Layers are
// drawn in array order (back → front). Rotated layers are rotated about their
// center on a transparent background, then placed by center so the geometry
// matches the on-canvas appearance exactly.
export async function POST(req: NextRequest) {
  try {
    const { layers, outW, outH } = (await req.json()) as { layers: Layer[]; outW: number; outH: number };
    if (!Array.isArray(layers) || layers.length < 2) return NextResponse.json({ error: "need at least 2 layers" }, { status: 400 });
    if (layers.length > 12) return NextResponse.json({ error: "too many layers (max 12)" }, { status: 400 });
    if (!(outW > 0 && outH > 0)) return NextResponse.json({ error: "bad output dims" }, { status: 400 });
    for (const l of layers) {
      l.url = resolveInput(l.url); // client may send a proxied url → fetch the REAL provider bytes
      if (!isAllowedImageHost(l.url)) return NextResponse.json({ error: "layer host not allowed" }, { status: 400 });
      if (!(l.w > 0 && l.h > 0)) return NextResponse.json({ error: "bad layer dims" }, { status: 400 });
    }

    // Canvas units → pixels: upscale small canvases for quality, cap at 2048.
    const scale = Math.min(2048 / Math.max(outW, outH), 4);
    const W = Math.max(1, Math.round(outW * scale));
    const H = Math.max(1, Math.round(outH * scale));

    // Sequential decode keeps peak memory bounded.
    const comps: sharp.OverlayOptions[] = [];
    for (const l of layers) {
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

    const out = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(comps)
      .png()
      .toBuffer();

    const url = await fal.storage.upload(new Blob([new Uint8Array(out)], { type: "image/png" }));
    return NextResponse.json({ url: proxify(url) });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
