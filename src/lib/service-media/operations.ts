import { fal } from "@fal-ai/client";
import { generateImages, editImageOnce, type ImageSize } from "@/lib/openai-image";
import { buildProductImageTranslatePrompt } from "@/lib/product-image-translate";
import type { ServiceMediaJob } from "@/lib/service-media/store";
import type { ServiceMediaResult } from "@/lib/service-media/contracts";

const SIZE_BY_RATIO: Record<string, ImageSize> = {
  "1:1": "1024x1024",
  "4:5": "1024x1536",
  "9:16": "1024x1536",
  "16:9": "1536x1024",
};

function imageResult(
  outputUrls: string[],
  mimeType: "image/jpeg" | "image/png",
  generationParameters: ServiceMediaResult["generationParameters"],
): ServiceMediaResult {
  if (!outputUrls.length) throw new Error("Media operation returned no output");
  return { outputUrls, mimeType, generationParameters };
}

async function falImageOperation(
  model: "fal-ai/bria/background/replace" | "fal-ai/birefnet" | "fal-ai/aura-sr",
  input: Record<string, unknown>,
): Promise<unknown> {
  // These three operations use the same Fal models and server credential as
  // their existing AIVO ai-tool routes. This service path never exposes either
  // to AIVOYA and never involves a browser user's session or credits.
  const credentials = process.env.FAL_KEY?.trim();
  if (!credentials) throw new Error("Fal media provider is not configured");
  fal.config({ credentials });
  // The Fal SDK maps each literal model to a distinct input type. The service
  // contract has already validated the operation-specific input above, while
  // this helper intentionally accepts the three model variants as one union.
  return fal.subscribe(model, { input: input as never });
}

function firstImageUrl(result: unknown): string | null {
  const data = (result as { data?: { image?: { url?: unknown }; images?: Array<{ url?: unknown }> } })?.data;
  const first = data?.image?.url ?? data?.images?.[0]?.url;
  return typeof first === "string" && first ? first : null;
}

function productPrompt(job: ServiceMediaJob): string {
  const language = job.request.request.language ? ` Output copy language: ${job.request.request.language}.` : "";
  return `${job.request.request.prompt ?? ""}${language}`.trim();
}

/**
 * Service adapters intentionally call the same low-level generators used by
 * /api/generate and the existing ai-tool routes.  They do not call those HTTP
 * routes, because those routes are coupled to browser session and user credits.
 */
export async function executeServiceMediaOperation(job: ServiceMediaJob): Promise<ServiceMediaResult> {
  const { request } = job.request;
  const size = SIZE_BY_RATIO[request.aspectRatio] ?? "1024x1024";

  switch (job.operation) {
    case "poster": {
      const outputUrls = request.inputUrls[0]
        ? [await editImageOnce({
          prompt: productPrompt(job),
          imageUrl: request.inputUrls[0],
          size,
          quality: request.options.quality === "hd" ? "high" : "medium",
          outputFormat: "jpeg",
        })]
        : await generateImages({
          prompt: productPrompt(job),
          size,
          quality: request.options.quality === "hd" ? "high" : "medium",
          n: 1,
          outputFormat: "jpeg",
        });
      return imageResult(outputUrls.filter((url): url is string => !!url), "image/jpeg", {
        aspect_ratio: request.aspectRatio,
        operation: "poster",
        output_format: "jpeg",
      });
    }

    case "product_image": {
      const outputUrls = request.inputUrls[0]
        ? [await editImageOnce({
          prompt: productPrompt(job),
          imageUrl: request.inputUrls[0],
          size,
          quality: request.options.quality === "hd" ? "high" : "medium",
          outputFormat: "jpeg",
          inputFidelity: "high",
          providerScope: "ai-tool",
        })]
        : await generateImages({
          prompt: productPrompt(job),
          size,
          quality: request.options.quality === "hd" ? "high" : "medium",
          n: 1,
          outputFormat: "jpeg",
        });
      return imageResult(outputUrls.filter((url): url is string => !!url), "image/jpeg", {
        aspect_ratio: request.aspectRatio,
        operation: "product_image",
        output_format: "jpeg",
      });
    }

    case "scene_replace": {
      const result = await falImageOperation("fal-ai/bria/background/replace", {
        image_url: request.inputUrls[0],
        prompt: request.prompt,
      });
      const url = firstImageUrl(result);
      return imageResult(url ? [url] : [], "image/png", {
        operation: "scene_replace",
        output_format: "png",
      });
    }

    case "cutout": {
      const result = await falImageOperation("fal-ai/birefnet", {
        image_url: request.inputUrls[0],
        output_format: "png",
      });
      const url = firstImageUrl(result);
      return imageResult(url ? [url] : [], "image/png", {
        operation: "cutout",
        output_format: "png",
      });
    }

    case "upscale": {
      const result = await falImageOperation("fal-ai/aura-sr", {
        image_url: request.inputUrls[0],
        upscale_factor: 4,
        overlapping_tiles: true,
      });
      const url = firstImageUrl(result);
      return imageResult(url ? [url] : [], "image/png", {
        operation: "upscale",
        upscale_factor: 4,
      });
    }

    case "recolor": {
      const target = request.prompt ?? "";
      const prompt =
        `Recolor only the main product to ${target}. ` +
        "Preserve product count, silhouette, proportions, camera angle, composition, background, shadows, reflections, logos, seams, and material finish. " +
        "Do not add or remove objects or restyle the scene.";
      const url = await editImageOnce({
        prompt,
        imageUrl: request.inputUrls[0],
        quality: "high",
        outputFormat: "jpeg",
        inputFidelity: "high",
        providerScope: "ai-tool",
      });
      return imageResult(url ? [url] : [], "image/jpeg", {
        operation: "recolor",
        output_format: "jpeg",
      });
    }

    case "image_translate": {
      const prompt = buildProductImageTranslatePrompt({
        targetLang: request.targetLanguage,
        mode: request.options.mode,
        protectedTerms: request.options.protectedTerms,
      });
      const url = await editImageOnce({
        prompt,
        imageUrl: request.inputUrls[0],
        size: "auto",
        outputFormat: "png",
        providerScope: "ai-tool",
      });
      return imageResult(url ? [url] : [], "image/png", {
        operation: "image_translate",
        target_language: request.targetLanguage ?? null,
        output_format: "png",
      });
    }
  }
}
