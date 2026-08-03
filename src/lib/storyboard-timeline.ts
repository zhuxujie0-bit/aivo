/**
 * Server-owned timing for multi-shot films. Provider clips are intentionally
 * rendered a little longer and trimmed here, so their variable runtimes cannot
 * change the final 30/45/60 second delivery promise.
 */
export const STORYBOARD_TARGET_DURATIONS = [30, 45, 60] as const;
export type StoryboardTargetDuration = (typeof STORYBOARD_TARGET_DURATIONS)[number];

export const STORYBOARD_SHOT_COUNTS: Record<StoryboardTargetDuration, number> = {
  30: 6,
  45: 9,
  60: 12,
};

export const STORYBOARD_TRANSITION_SECONDS = 0.4;

export interface StoryboardTimelinePlan {
  targetDurationS: StoryboardTargetDuration;
  shotCount: number;
  transitionSec: number;
  /** How much of every generated clip is retained before the crossfade. */
  clipDurationS: number;
  /** A provider-safe integer request. The stitcher trims it to clipDurationS. */
  providerDurationS: number;
}

export function isStoryboardTargetDuration(value: number): value is StoryboardTargetDuration {
  return STORYBOARD_TARGET_DURATIONS.includes(value as StoryboardTargetDuration);
}

export function storyboardShotCount(durationS: number): number {
  if (!isStoryboardTargetDuration(durationS)) {
    throw new Error("多镜成片仅支持 30、45 或 60 秒");
  }
  return STORYBOARD_SHOT_COUNTS[durationS];
}

export function buildStoryboardTimeline(
  durationS: number,
  shotCount: number,
  transitionSec = STORYBOARD_TRANSITION_SECONDS,
): StoryboardTimelinePlan {
  if (!isStoryboardTargetDuration(durationS)) {
    throw new Error("多镜成片仅支持 30、45 或 60 秒");
  }
  const expectedShotCount = storyboardShotCount(durationS);
  if (shotCount !== expectedShotCount) {
    throw new Error(`${durationS} 秒成片必须使用 ${expectedShotCount} 镜`);
  }
  if (!Number.isFinite(transitionSec) || transitionSec < 0 || transitionSec > 1) {
    throw new Error("转场时长必须在 0 到 1 秒之间");
  }

  const clipDurationS = Number(
    ((durationS + transitionSec * (shotCount - 1)) / shotCount).toFixed(6),
  );
  // Both Seedance paths accept 4–15 second integer durations. Render a little
  // extra and trim after normalisation rather than trusting provider timing.
  const providerDurationS = Math.min(15, Math.max(4, Math.ceil(clipDurationS)));
  if (providerDurationS < clipDurationS) {
    throw new Error("当前时长方案超出视频模型的单镜时长范围");
  }
  return { targetDurationS: durationS, shotCount, transitionSec, clipDurationS, providerDurationS };
}

export function assertCompleteStoryboardClips(
  clips: Array<string | null | undefined>,
  expectedShotCount: number,
): asserts clips is string[] {
  if (clips.length !== expectedShotCount) {
    throw new Error(`分镜数量不完整：期望 ${expectedShotCount} 镜，实际 ${clips.length} 镜`);
  }
  const missing = clips
    .map((url, index) => (typeof url === "string" && url.trim() ? -1 : index))
    .filter((index) => index >= 0);
  if (missing.length) {
    throw new Error(`第 ${missing.map((index) => index + 1).join("、")} 镜未完成，不能导出半成品`);
  }
}
