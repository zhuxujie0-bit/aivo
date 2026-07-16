// ================================================================================
// Direct OpenAI image generation (GPT Image) — replaces the fal.ai proxy for the
// generation call, while still hosting the result on fal.storage so every
// downstream consumer (DB persistence, gallery, /api/download, /api/add-overlay,
// the url-allowlist) keeps working unchanged.
// --------------------------------------------------------------------------------
// Why this exists:
//   The app historically called `fal.subscribe("openai/gpt-image-2", …)` — that is
//   OpenAI's GPT Image model *proxied through fal*. fal returns a hosted CDN URL.
//   Calling OpenAI directly returns base64 bytes (no URL), so we upload those bytes
//   to fal.storage to get back a `fal.media` URL — identical to what the old path
//   produced. Result: all 8 former callsites change to `generateImages()` /
//   `editImages()` and nothing downstream has to know the generator changed.
//
// Config (image generation is decoupled from the text proxy on purpose, because
// the image API may live on a different endpoint than the text aggregator):
//   OPENAI_IMAGE_API_KEY  — key for image calls. Falls back to OPENAI_API_KEY.
//   OPENAI_IMAGE_BASE_URL — endpoint for image calls. If UNSET, goes DIRECT to
//                           api.openai.com (the SDK default) — NOT the text proxy.
//                           Set it only if your image endpoint is a proxy.
//   OPENAI_IMAGE_MODEL    — image model id (defaults to "gpt-image-2"); env-driven.
// ================================================================================

import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import OpenAI, { toFile } from "openai";
import { fal } from "@fal-ai/client";
import { resolveMediaProviderForUseCase, type ResolvedMediaProvider } from "@/lib/media-provider-config";

fal.config({ credentials: process.env.FAL_KEY });

// Platform is catered to gpt-image-2 — that's the default; override via env only.
export const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";

// Lazy singleton. Image calls go DIRECT to api.openai.com unless OPENAI_IMAGE_BASE_URL
// is explicitly set. We must pass an explicit URL here — NOT undefined — because the
// OpenAI SDK falls back to readEnv('OPENAI_BASE_URL') when baseURL is undefined, which
// would silently route image calls through the app's TEXT proxy (that proxy rejects a
// raw OpenAI key → "401 ... api key invalid"). Kept separate from the text getOpenAI().
const OPENAI_DIRECT_BASE_URL = "https://api.openai.com/v1";
let _openai: OpenAI | null = null;
const getOpenAI = () =>
  (_openai ??= new OpenAI({
    apiKey: process.env.OPENAI_IMAGE_API_KEY || process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_IMAGE_BASE_URL || OPENAI_DIRECT_BASE_URL,
  }));

// OpenAI's image API takes a string size; these are the values the app uses. The
// 1024-based three line up 1:1 with the {1024×1024, 1024×1536, 1536×1024} the route
// ratio→size maps produce; "auto" lets the model preserve the source aspect (used
// by the edit-based ai-tools that must keep the original composition).
export type ImageSize = "1024x1024" | "1024x1536" | "1536x1024" | "auto";
export type ImageQuality = "low" | "medium" | "high";
export type ImageFormat = "jpeg" | "png";
export type ImageProviderScope = "default" | "ai-tool";

const SEEDREAM_EDIT_MODEL = "bytedance/seedream/v5/pro/edit";

/** Map the app's `{width,height}` size object to OpenAI's string `size`. */
export function toImageSize(size: { width: number; height: number }): ImageSize {
  if (size.width === 1024 && size.height === 1536) return "1024x1536";
  if (size.width === 1536 && size.height === 1024) return "1536x1024";
  return "1024x1024";
}

// b64 image parts → fal.storage uploads → fal.media URLs (same host the old path
// returned, so the allowlist + download/overlay routes need no changes).
// Local dev fallback: if FAL_KEY is absent, persist files under public/ so the app
// can still show generated images without a hosted CDN.
const LOCAL_GENERATED_DIR = path.join(process.cwd(), "public", "generated-local");

async function uploadB64ToFal(
  data: Array<{ b64_json?: string | null }> | undefined,
  format: ImageFormat,
): Promise<string[]> {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const parts = (data ?? []).filter((d): d is { b64_json: string } => !!d?.b64_json);
  if (!process.env.FAL_KEY) {
    await fs.mkdir(LOCAL_GENERATED_DIR, { recursive: true });
    const ext = format === "png" ? "png" : "jpg";
    const urls = await Promise.all(
      parts.map(async (d) => {
        const fileName = `${Date.now()}-${randomUUID()}.${ext}`;
        await fs.writeFile(path.join(LOCAL_GENERATED_DIR, fileName), Buffer.from(d.b64_json, "base64"));
        return `/generated-local/${fileName}`;
      }),
    );
    return urls.filter(Boolean);
  }
  const urls = await Promise.all(
    parts.map(async (d) => {
      const bytes = Buffer.from(d.b64_json, "base64");
      const blob = new Blob([new Uint8Array(bytes)], { type: mime });
      return fal.storage.upload(blob);
    }),
  );
  return urls.filter(Boolean);
}

export interface GenerateImagesInput {
  prompt: string;
  size: ImageSize;
  quality: ImageQuality;
  n: number;
  outputFormat?: ImageFormat; // defaults to jpeg
}

/**
 * Text-to-image via OpenAI GPT Image. Returns hosted fal.media URLs (NOT base64),
 * so callers persist/return them exactly as they did with the fal path.
 */
export async function generateImages(input: GenerateImagesInput): Promise<string[]> {
  const format = input.outputFormat ?? "jpeg";
  const res = await getOpenAI().images.generate({
    model: OPENAI_IMAGE_MODEL,
    prompt: input.prompt,
    size: input.size,
    quality: input.quality,
    n: Math.min(Math.max(1, input.n), 4),
    output_format: format,
  });
  return uploadB64ToFal(res.data, format);
}

export interface EditImagesInput {
  prompt: string;
  imageUrl: string; // reference image (a fal.media URL from /api/upload)
  size: ImageSize;
  quality: ImageQuality;
  n: number; // number of variants
  outputFormat?: ImageFormat; // defaults to jpeg
  // How faithfully gpt-image-2 preserves the INPUT image (product) during an edit.
  // Defaults to "high" — e-commerce edits must keep the product pixel-faithful
  // (colors, logos, label text). "low" lets the model reinterpret it more loosely.
  inputFidelity?: "high" | "low";
  providerScope?: ImageProviderScope;
}

export async function getImageEditProviderMeta(
  providerScope: ImageProviderScope = "default",
): Promise<{ provider: string; model: string }> {
  if (providerScope === "ai-tool") {
    const provider = await resolveMediaProviderForUseCase("ai-tool-image-edit");
    if (provider) return { provider: provider.provider, model: provider.model || OPENAI_IMAGE_MODEL };
  }
  return { provider: "openai", model: OPENAI_IMAGE_MODEL };
}

/**
 * Image-to-image (edit) via OpenAI GPT Image. The OpenAI edit endpoint wants the
 * image bytes, not a URL, so we fetch the reference once and reuse it across all
 * variants. Variants run as parallel n=1 calls — same shape the old fal edit path
 * used — so per-variant concurrency is preserved.
 */
// Some image models (gpt-image-1) accept `input_fidelity` to control how faithfully
// the INPUT image is preserved; others (gpt-image-2) REJECT the param with a 400
// ("does not support the 'input_fidelity' parameter"). Gate it so an edit never
// fails just because the configured model doesn't take it.
const SUPPORTS_INPUT_FIDELITY = /gpt-image-1\b/.test(OPENAI_IMAGE_MODEL);

async function loadReferenceImage(url: string): Promise<{ bytes: Buffer; contentType: string }> {
  if (url.startsWith("/generated-local/")) {
    const fileName = path.basename(url);
    const bytes = await fs.readFile(path.join(LOCAL_GENERATED_DIR, fileName));
    const contentType = fileName.endsWith(".png") ? "image/png" : "image/jpeg";
    return { bytes, contentType };
  }
  if (url.startsWith("/")) {
    const filePath = path.join(process.cwd(), "public", url.replace(/^\/+/, ""));
    const bytes = await fs.readFile(filePath);
    const contentType = filePath.endsWith(".png") ? "image/png" : "image/jpeg";
    return { bytes, contentType };
  }
  const ref = await fetch(url);
  if (!ref.ok) throw new Error(`Failed to fetch reference image: ${ref.status}`);
  return { bytes: Buffer.from(await ref.arrayBuffer()), contentType: ref.headers.get("content-type") || "image/png" };
}

function toSeedreamImageSize(size: ImageSize): "auto_2K" | { width: number; height: number } {
  if (size === "1024x1536") return { width: 1024, height: 1536 };
  if (size === "1536x1024") return { width: 1536, height: 1024 };
  if (size === "1024x1024") return { width: 1024, height: 1024 };
  return "auto_2K";
}

function falImageUrls(result: unknown): string[] {
  const images = (result as { data?: { images?: Array<{ url?: unknown }> } })?.data?.images;
  if (!Array.isArray(images)) return [];
  return images.map((image) => image.url).filter((url): url is string => typeof url === "string" && !!url);
}

async function runFalSeedreamEdit(
  provider: ResolvedMediaProvider,
  input: { prompt: string; imageUrls: string[]; size: ImageSize; n: number; format: ImageFormat },
): Promise<string[]> {
  const model = provider.model || SEEDREAM_EDIT_MODEL;
  const imageUrls = input.imageUrls.filter(Boolean).slice(-10);
  if (imageUrls.length === 0) return [];
  fal.config({ credentials: provider.apiKey });
  const result = await fal.subscribe(model, {
    input: {
      prompt: input.prompt,
      image_urls: imageUrls,
      image_size: toSeedreamImageSize(input.size),
      num_images: Math.min(Math.max(1, input.n), 4),
      output_format: input.format,
      enable_safety_checker: true,
    },
  });
  return falImageUrls(result);
}

async function runScopedEditFromUrls(input: {
  providerScope?: ImageProviderScope;
  prompt: string;
  imageUrls: string[];
  size: ImageSize;
  n: number;
  format: ImageFormat;
}): Promise<string[] | null> {
  if (input.providerScope !== "ai-tool") return null;
  const provider = await resolveMediaProviderForUseCase("ai-tool-image-edit");
  if (!provider) return null;
  if (provider.provider === "openai") return null;
  if (provider.provider === "fal") return runFalSeedreamEdit(provider, input);
  throw new Error(`Media provider ${provider.provider} is not implemented for image edits`);
}

// Shared edit core: run N parallel n=1 edits off in-memory reference bytes, then
// re-host the results on fal.storage (same fal.media output the old path produced).
async function runEdit(
  refBytes: Buffer,
  contentType: string,
  input: { prompt: string; size: ImageSize; quality: ImageQuality; n: number; format: ImageFormat; inputFidelity?: "high" | "low" },
): Promise<string[]> {
  const count = Math.min(Math.max(1, input.n), 4);
  const results = await Promise.all(
    Array.from({ length: count }, async () => {
      const file = await toFile(new Uint8Array(refBytes), "reference.png", { type: contentType || "image/png" });
      const res = await getOpenAI().images.edit({
        model: OPENAI_IMAGE_MODEL,
        prompt: input.prompt,
        image: file,
        size: input.size,
        quality: input.quality,
        ...(SUPPORTS_INPUT_FIDELITY ? { input_fidelity: input.inputFidelity ?? "high" } : {}),
        n: 1,
        output_format: input.format,
      });
      return uploadB64ToFal(res.data, input.format);
    }),
  );
  return results.flat().filter(Boolean);
}

export async function editImages(input: EditImagesInput): Promise<string[]> {
  const format = input.outputFormat ?? "jpeg";
  const scoped = await runScopedEditFromUrls({
    providerScope: input.providerScope,
    prompt: input.prompt,
    imageUrls: [input.imageUrl],
    size: input.size,
    n: input.n,
    format,
  });
  if (scoped) return scoped;
  const ref = await loadReferenceImage(input.imageUrl);
  return runEdit(ref.bytes, ref.contentType, {
    prompt: input.prompt, size: input.size, quality: input.quality, n: input.n, format, inputFidelity: input.inputFidelity,
  });
}

// Shared MULTI-reference edit core: hand ALL reference images to a single edit
// call so the model can pull the most relevant angle/state per role — fixes the
// bug where only the first uploaded reference was ever used. gpt-image's edit
// endpoint accepts an array of input images.
const MAX_EDIT_REFS = 6;
async function runEditMulti(
  refs: { bytes: Buffer; contentType: string }[],
  input: { prompt: string; size: ImageSize; quality: ImageQuality; n: number; format: ImageFormat; inputFidelity?: "high" | "low" },
): Promise<string[]> {
  const count = Math.min(Math.max(1, input.n), 4);
  const results = await Promise.all(
    Array.from({ length: count }, async () => {
      const files = await Promise.all(
        refs.map((r, i) => toFile(new Uint8Array(r.bytes), `reference-${i}.png`, { type: r.contentType || "image/png" })),
      );
      const res = await getOpenAI().images.edit({
        model: OPENAI_IMAGE_MODEL,
        prompt: input.prompt,
        image: files, // multiple reference images
        size: input.size,
        quality: input.quality,
        ...(SUPPORTS_INPUT_FIDELITY ? { input_fidelity: input.inputFidelity ?? "high" } : {}),
        n: 1,
        output_format: input.format,
      });
      return uploadB64ToFal(res.data, input.format);
    }),
  );
  return results.flat().filter(Boolean);
}

/**
 * Image-to-image from MULTIPLE reference URLs — every reference is passed to each
 * edit call so the model sees all the user's uploaded angles (cross-section, whole
 * product, lifestyle…) and renders the angle most relevant to the role's prompt,
 * instead of being locked to the first image. Single-url input falls back to the
 * normal editImages path.
 */
export async function editImagesMulti(input: {
  prompt: string;
  imageUrls: string[];
  size: ImageSize;
  quality: ImageQuality;
  n: number;
  outputFormat?: ImageFormat;
  inputFidelity?: "high" | "low";
  providerScope?: ImageProviderScope;
}): Promise<string[]> {
  const format = input.outputFormat ?? "jpeg";
  const urls = input.imageUrls.filter((u) => typeof u === "string" && !!u).slice(0, MAX_EDIT_REFS);
  if (urls.length === 0) return [];
  const scoped = await runScopedEditFromUrls({
    providerScope: input.providerScope,
    prompt: input.prompt,
    imageUrls: urls,
    size: input.size,
    n: input.n,
    format,
  });
  if (scoped) return scoped;
  if (urls.length === 1) {
    return editImages({ prompt: input.prompt, imageUrl: urls[0], size: input.size, quality: input.quality, n: input.n, outputFormat: format, inputFidelity: input.inputFidelity, providerScope: input.providerScope });
  }
  const refs = await Promise.all(urls.map((u) => loadReferenceImage(u)));
  return runEditMulti(refs, { prompt: input.prompt, size: input.size, quality: input.quality, n: input.n, format, inputFidelity: input.inputFidelity });
}

/**
 * Image-to-image from RAW bytes already in memory (e.g. a web-grounding reference
 * photo) — skips the URL fetch the URL path needs, so it works when the reference is
 * not a hosted URL. Output still lands on fal.storage like every other generated image.
 */
export async function editImagesFromBytes(input: {
  prompt: string;
  imageBytes: Buffer | Uint8Array;
  mimeType?: string;
  size: ImageSize;
  quality: ImageQuality;
  n: number;
  outputFormat?: ImageFormat;
  inputFidelity?: "high" | "low";
}): Promise<string[]> {
  const format = input.outputFormat ?? "jpeg";
  const buf = Buffer.isBuffer(input.imageBytes) ? input.imageBytes : Buffer.from(input.imageBytes);
  return runEdit(buf, input.mimeType || "image/png", {
    prompt: input.prompt, size: input.size, quality: input.quality, n: input.n, format, inputFidelity: input.inputFidelity,
  });
}

/**
 * Convenience for the single-image edit ai-tools (recolor / translate / regenerate
 * / text-removal): one reference in, one URL out (or null if nothing came back).
 */
export async function editImageOnce(input: {
  prompt: string;
  imageUrl: string;
  size?: ImageSize;
  quality?: ImageQuality;
  outputFormat?: ImageFormat;
  inputFidelity?: "high" | "low";
  providerScope?: ImageProviderScope;
}): Promise<string | null> {
  const urls = await editImages({
    prompt: input.prompt,
    imageUrl: input.imageUrl,
    size: input.size ?? "auto",
    quality: input.quality ?? "high", // edits default to high quality (Contabo has no 60s cap)
    n: 1,
    outputFormat: input.outputFormat,
    inputFidelity: input.inputFidelity, // editImages defaults this to "high"
    providerScope: input.providerScope,
  });
  return urls[0] ?? null;
}
