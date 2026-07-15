import { fal } from "@fal-ai/client";
import {
  buildMotionControlInput,
  KLING_MOTION_MODEL,
  type MotionControlArgs,
} from "@/lib/viral-video-motion";

fal.config({ credentials: process.env.FAL_KEY });

export interface ViralVideoSubmission {
  requestId: string;
  provider: "fal" | "kling";
  model: string;
}

export interface ViralVideoProvider {
  submitMotionControl(input: MotionControlArgs): Promise<ViralVideoSubmission>;
}

export class FalViralVideoProvider implements ViralVideoProvider {
  async submitMotionControl(input: MotionControlArgs): Promise<ViralVideoSubmission> {
    const result = await fal.queue.submit(KLING_MOTION_MODEL, {
      input: buildMotionControlInput(input),
    });
    return {
      requestId: result.request_id,
      provider: "fal",
      model: KLING_MOTION_MODEL,
    };
  }
}

let defaultProvider: ViralVideoProvider | null = null;

export function getViralVideoProvider(): ViralVideoProvider {
  if (!defaultProvider) defaultProvider = new FalViralVideoProvider();
  return defaultProvider;
}
