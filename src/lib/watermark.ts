// ── AIVO 下载水印(仅免费/仅充值档用户)──────────────────────────────────────────
// 免费用户(从未买过订阅套餐)导出图片/视频时，在画面中央烧进更明显的 "AIVO" 水印。
// 判定见 credits.userHasPaidPlan；这里只负责「把水印烧进 buffer」。
//   · 图片:sharp 合成 SVG 文字(样式镜像 /api/export flatten，保持一致观感)。
//   · 视频:ffmpeg overlay 一张生成的 PNG(不依赖字体文件，跨部署更稳)。视频水印是
//     BEST-EFFORT —— 服务器若没装 ffmpeg / 转码失败，调用方回退原始字节，绝不让下载失败。
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { ffmpegBin } from "@/lib/video-stitch";

// 品牌锁定——水印文案固定 AIVO，勿改。
export const WATERMARK_TEXT = "AIVO";

function watermarkSvg(text: string, W: number, H: number): { svg: string; boxW: number; boxH: number } {
  const safe = text.slice(0, 40).replace(/[<>&]/g, "");
  const fs = Math.max(56, Math.round(Math.min(W, H) * 0.16));
  const padX = Math.round(fs * 0.22);
  const padY = Math.round(fs * 0.14);
  const boxW = Math.round(safe.length * fs * 0.74) + padX * 2;
  const boxH = fs + padY * 2;
  const x = Math.round(boxW / 2);
  const y = Math.round(boxH / 2 + fs * 0.1);
  const svg = `<svg width="${boxW}" height="${boxH}" xmlns="http://www.w3.org/2000/svg"><text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="${fs}" font-weight="800" letter-spacing="${Math.max(2, Math.round(fs * 0.035))}" fill="rgba(48,48,48,0.38)" stroke="rgba(255,255,255,0.16)" stroke-width="${Math.max(2, Math.round(fs * 0.02))}">${safe}</text></svg>`;
  return { svg, boxW, boxH };
}

/**
 * 给图片中央合成 AIVO 水印，返回 PNG buffer(调用方再转成目标格式)。
 * 失败会抛出——图片水印是同步生成的核心一环，调用方按需 try/catch 决定回退。
 */
export async function watermarkImageBuffer(buf: Buffer, text = WATERMARK_TEXT): Promise<Buffer> {
  const img = sharp(buf);
  const meta = await img.metadata();
  const W = meta.width ?? 1024;
  const H = meta.height ?? 1024;
  const { svg, boxW, boxH } = watermarkSvg(text, W, H);
  return img
    .composite([{ input: Buffer.from(svg), left: Math.max(0, Math.round((W - boxW) / 2)), top: Math.max(0, Math.round((H - boxH) / 2)) }])
    .png()
    .toBuffer();
}

/**
 * 给视频中央烧进 AIVO 水印(ffmpeg overlay 生成的 PNG)。BEST-EFFORT:
 * 任意失败(无 ffmpeg / 转码超时 / 坏字节)都抛出，调用方 catch 后回退原始视频字节。
 * 音轨直接 copy;视频重编码用 veryfast 预设，并加 90s 超时防卡死。
 */
export async function watermarkVideoBuffer(buf: Buffer, text = WATERMARK_TEXT): Promise<Buffer> {
  const bin = await ffmpegBin(); // 抛错 = 服务器没装 ffmpeg → 调用方回退
  const id = randomUUID();
  const inPath = path.join(os.tmpdir(), `wmk-${id}-in.mp4`);
  const pngPath = path.join(os.tmpdir(), `wmk-${id}-mark.png`);
  const outPath = path.join(os.tmpdir(), `wmk-${id}-out.mp4`);
  try {
    await fs.writeFile(inPath, buf);
    // 以 1080 高为基准生成水印 PNG;overlay 直接贴，尺寸差异在可接受范围。
    const { svg, boxW, boxH } = watermarkSvg(text, 1920, 1080);
    const png = await sharp(Buffer.from(svg), { density: 144 })
      .resize(boxW, boxH, { fit: "fill" })
      .png()
      .toBuffer();
    await fs.writeFile(pngPath, png);

    const args = [
      "-y",
      "-i", inPath,
      "-i", pngPath,
      "-filter_complex", "overlay=(W-w)/2:(H-h)/2",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "copy",
      "-movflags", "+faststart",
      outPath,
    ];
    await new Promise<void>((resolve, reject) => {
      const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      const timer = setTimeout(() => { try { p.kill("SIGKILL"); } catch { /* already gone */ } reject(new Error("watermark ffmpeg timeout")); }, 90_000);
      p.stderr.on("data", (d) => { stderr += d.toString(); });
      p.on("error", (e) => { clearTimeout(timer); reject(e); });
      p.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`watermark ffmpeg exit ${code}: ${stderr.slice(-400)}`));
      });
    });
    return await fs.readFile(outPath);
  } finally {
    for (const f of [inPath, pngPath, outPath]) {
      fs.unlink(f).catch(() => { /* best-effort temp cleanup */ });
    }
  }
}
