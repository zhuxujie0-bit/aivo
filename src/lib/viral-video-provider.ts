import { fal } from "@fal-ai/client";
import {
  buildMotionControlInput,
  KLING_MOTION_MODEL,
  type MotionControlArgs,
} from "@/lib/viral-video-motion";
import { resolveMediaProviderForUseCase } from "@/lib/media-provider-config";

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
    const provider = await resolveMediaProviderForUseCase("video-motion-control");
    if (provider?.provider && provider.provider !== "fal") {
      throw new Error(`Video motion provider ${provider.provider} is not supported`);
    }
    if (provider?.apiKey) fal.config({ credentials: provider.apiKey });
    const model = provider ? provider.model : KLING_MOTION_MODEL;
    const result = await fal.queue.submit(model, {
      input: buildMotionControlInput(input),
    });
    return {
      requestId: result.request_id,
      provider: "fal",
      model,
    };
  }
}

let defaultProvider: ViralVideoProvider | null = null;

export function getViralVideoProvider(): ViralVideoProvider {
  if (!defaultProvider) defaultProvider = new FalViralVideoProvider();
  return defaultProvider;
}
