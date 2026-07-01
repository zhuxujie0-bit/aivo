// ── Multi-platform clip reframe (长视频切片 → 各平台尺寸) ──────────────────────
//
// Takes ONE finished clip (a public https url) and produces copies fitted to the
// aspect ratios the different social platforms want, so one clip → ready for
// 抖音/小红书/B站/视频号/快手/微博 + TikTok/Reels/YouTube.
//
// Method: cheap on-server ffmpeg re-crop (no HeyGen re-run, ~free). Because the
// source clip already has HeyGen's captions BURNED IN and is framed for its own
// ratio, we use a "blurred-background fit" rather than a hard crop: the clip is
// scaled to fully fit inside the target frame (never cropping the speaker or the
// captions), and a blurred, zoomed copy of the same clip fills the letterbox
// bars. This is the professional look and is safe for any source→target ratio.
//
// KNOWN TRADEOFF: off-native ratios look weaker than the native one — the video
// sits smaller inside the frame and the baked-in captions shrink with it. This is
// a free convenience, not a studio re-edit. The clean fix (captions-off + our own
// per-ratio captioning) is a later milestone.

import { runFfmpeg, downloadToTemp, uploadFileToFal, tempPath, cleanup } from "@/lib/ffmpeg-core";

export type ClipRatio = "9:16" | "3:4" | "1:1" | "16:9";

// Target pixel dimensions per ratio (portrait/vertical use 1080 wide; landscape
// uses 1080 tall). Even dimensions required by yuv420p / libx264.
const RATIO_DIMS: Record<ClipRatio, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "3:4": { w: 1080, h: 1440 },
  "1:1": { w: 1080, h: 1080 },
  "16:9": { w: 1920, h: 1080 },
};

export const ALL_RATIOS: ClipRatio[] = ["9:16", "3:4", "1:1", "16:9"];

// HeyGen's native aspect_ratio ("portrait"|"landscape"|"square") → our ratio, so
// callers can skip re-generating the ratio a clip is already in. HeyGen never
// outputs 3:4, so that ratio is always a genuine addition.
export function nativeRatioOf(aspect: string): ClipRatio | null {
  if (aspect === "portrait") return "9:16";
  if (aspect === "landscape") return "16:9";
  if (aspect === "square") return "1:1";
  return null;
}

export function isClipRatio(v: unknown): v is ClipRatio {
  return v === "9:16" || v === "3:4" || v === "1:1" || v === "16:9";
}

// Blurred-background fit filtergraph for a target W×H. No source dimensions needed
// — ffmpeg computes the fit from the input. `increase`+crop fills the frame for
// the blurred bg; `decrease` fits the whole clip on top; overlay centers it.
function blurFitFilter(w: number, h: number): string {
  return (
    `[0:v]split=2[bg][fg];` +
    `[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:5[bgb];` +
    `[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease[fgs];` +
    `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`
  );
}

export interface ReframeOutput {
  ratio: ClipRatio;
  url: string;
}

// Reframe a single source clip into each requested ratio. Downloads the source
// ONCE, then one ffmpeg pass per ratio. Per-ratio failures are isolated: a ratio
// that fails is skipped (logged) and the rest still return. Throws only if the
// source can't be downloaded at all.
export async function reframeClip(videoUrl: string, ratios: ClipRatio[]): Promise<ReframeOutput[]> {
  const wanted = Array.from(new Set(ratios)).filter(isClipRatio);
  if (wanted.length === 0) return [];

  const src = await downloadToTemp(videoUrl, "mp4");
  const outputs: ReframeOutput[] = [];
  try {
    for (const ratio of wanted) {
      const { w, h } = RATIO_DIMS[ratio];
      const out = tempPath("mp4");
      try {
        const { code, stderr } = await runFfmpeg([
          "-y",
          "-i", src,
          "-filter_complex", blurFitFilter(w, h),
          "-map", "[v]",
          "-map", "0:a?", // keep audio if present; optional
          "-c:v", "libx264",
          "-preset", "veryfast",
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-movflags", "+faststart",
          out,
        ]);
        if (code !== 0) throw new Error(`ffmpeg reframe ${ratio} exited ${code}: ${stderr.slice(-300)}`);
        const url = await uploadFileToFal(out, "video/mp4");
        outputs.push({ ratio, url });
      } catch (e) {
        console.error(`[clip-reframe] ratio ${ratio} failed (skipped):`, String(e));
      } finally {
        cleanup(out);
      }
    }
  } finally {
    cleanup(src);
  }
  return outputs;
}
