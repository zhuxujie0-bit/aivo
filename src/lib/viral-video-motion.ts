export const KLING_MOTION_MODEL = "fal-ai/kling-video/v3/standard/motion-control";
export const VIRAL_VIDEO_CREDITS_PER_SECOND = 20;

export type MotionOrientation = "video" | "image";

export interface MotionControlInput {
  image_url: string;
  video_url: string;
  character_orientation: MotionOrientation;
  keep_original_sound: boolean;
  prompt?: string;
}

export interface MotionControlArgs {
  imageUrl: string;
  videoUrl: string;
  orientation: MotionOrientation;
  keepOriginalSound: boolean;
  prompt?: string;
}

export function validateMotionDuration(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 3 || seconds > 30) {
    throw new Error("参考视频时长必须为 3-30 秒");
  }
  return seconds;
}

export function viralVideoCost(seconds: number): number {
  return Math.ceil(validateMotionDuration(seconds)) * VIRAL_VIDEO_CREDITS_PER_SECOND;
}

export function buildMotionControlInput(args: MotionControlArgs): MotionControlInput {
  const prompt = (args.prompt || "").trim().slice(0, 500);
  return {
    image_url: args.imageUrl,
    video_url: args.videoUrl,
    character_orientation: args.orientation,
    keep_original_sound: args.keepOriginalSound,
    ...(prompt ? { prompt } : {}),
  };
}
