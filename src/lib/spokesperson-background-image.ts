import { fal } from "@fal-ai/client";
import { resolveMediaProviderForUseCase } from "@/lib/media-provider-config";

const DEFAULT_SEEDREAM_BACKGROUND_MODEL = "bytedance/seedream/v5/pro/text-to-image";
const MAX_PROMPT_LENGTH = 600;

type FalImageResponse = {
  images?: Array<{ url?: string }>;
};

export function validateSpokespersonBackgroundPrompt(value: unknown): string {
  if (typeof value !== "string") throw new Error("请填写背景描述");
  const prompt = value.trim();
  if (!prompt) throw new Error("请填写背景描述");
  if (prompt.length > MAX_PROMPT_LENGTH) throw new Error("背景描述不能超过 600 个字符");
  return prompt;
}

export function buildSpokespersonBackgroundPrompt(prompt: string): string {
  return [
    "Create one premium vertical 9:16 commercial video background.",
    "This image is a background plate for a separately composited presenter.",
    "Keep the central lower-third uncluttered for the presenter.",
    "Do not include people, faces, readable text, logos, watermarks, frames, UI, captions, or product labels.",
    `User art direction: ${prompt}`,
  ].join(" ");
}

export async function generateSpokespersonBackground(input: { prompt: string }): Promise<{
  url: string;
  provider: "fal";
  model: string;
}> {
  const prompt = validateSpokespersonBackgroundPrompt(input.prompt);
  const provider = await resolveMediaProviderForUseCase("digital-human-background");
  if (!provider) throw new Error("AI 背景服务暂未配置");
  if (provider.provider !== "fal") throw new Error("AI 背景服务配置无效");

  const model = provider.model || DEFAULT_SEEDREAM_BACKGROUND_MODEL;
  fal.config({ credentials: provider.apiKey });
  const result = await fal.subscribe(model, {
    input: {
      prompt: buildSpokespersonBackgroundPrompt(prompt),
      image_size: "portrait_16_9",
      num_images: 1,
      output_format: "png",
      enable_safety_checker: true,
    },
  });
  const url = (result.data as FalImageResponse).images?.[0]?.url;
  if (!url) throw new Error("AI 背景未返回图片");

  return { url, provider: "fal", model };
}
