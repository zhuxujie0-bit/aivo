import { createHash } from "node:crypto";
import {
  cleanup,
  downloadToTemp,
  probeLocalDurationSec,
} from "@/lib/ffmpeg-core";
import {
  openViralVideoQuotePayload,
  signViralVideoQuotePayload,
} from "@/lib/viral-video-quote-token";
import {
  VIRAL_VIDEO_CREDITS_PER_SECOND,
  validateMotionDuration,
  viralVideoCost,
} from "@/lib/viral-video-motion";

const QUOTE_TTL_MS = 15 * 60 * 1000;

export interface ViralVideoQuotePayload {
  videoHash: string;
  durationSeconds: number;
  billableSeconds: number;
  creditsPerSecond: number;
  cost: number;
  exp: number;
}

export interface ViralVideoQuote extends ViralVideoQuotePayload {
  quoteToken: string;
}

function hashVideoUrl(videoUrl: string): string {
  return createHash("sha256").update(videoUrl).digest("hex");
}

export async function probeMotionVideo(videoUrl: string): Promise<number> {
  const temp = await downloadToTemp(videoUrl, "mp4");
  try {
    const duration = await probeLocalDurationSec(temp);
    if (!duration) throw new Error("无法读取参考视频时长，请更换 MP4 视频");
    return validateMotionDuration(duration);
  } finally {
    cleanup(temp);
  }
}

export function issueViralVideoQuote(
  videoUrl: string,
  durationSeconds: number,
  now = Date.now(),
): ViralVideoQuote {
  validateMotionDuration(durationSeconds);
  const payload: ViralVideoQuotePayload = {
    videoHash: hashVideoUrl(videoUrl),
    durationSeconds,
    billableSeconds: Math.ceil(durationSeconds),
    creditsPerSecond: VIRAL_VIDEO_CREDITS_PER_SECOND,
    cost: viralVideoCost(durationSeconds),
    exp: now + QUOTE_TTL_MS,
  };
  return {
    ...payload,
    quoteToken: signViralVideoQuotePayload(JSON.stringify(payload)),
  };
}

export function verifyViralVideoQuote(
  videoUrl: string,
  quoteToken: string,
  now = Date.now(),
): ViralVideoQuotePayload {
  const invalid = () => new Error("报价已过期，请重新获取");
  const decoded = openViralVideoQuotePayload(quoteToken);
  if (!decoded) throw invalid();

  try {
    const payload = JSON.parse(decoded) as Partial<ViralVideoQuotePayload>;
    const durationSeconds = Number(payload.durationSeconds);
    const billableSeconds = Number(payload.billableSeconds);
    const creditsPerSecond = Number(payload.creditsPerSecond);
    const cost = Number(payload.cost);
    const exp = Number(payload.exp);
    if (
      payload.videoHash !== hashVideoUrl(videoUrl) ||
      !Number.isFinite(exp) ||
      exp < now ||
      creditsPerSecond !== VIRAL_VIDEO_CREDITS_PER_SECOND ||
      billableSeconds !== Math.ceil(validateMotionDuration(durationSeconds)) ||
      cost !== viralVideoCost(durationSeconds)
    ) {
      throw invalid();
    }
    return {
      videoHash: payload.videoHash,
      durationSeconds,
      billableSeconds,
      creditsPerSecond,
      cost,
      exp,
    };
  } catch {
    throw invalid();
  }
}
