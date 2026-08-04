import { isSafePublicHttpsUrl } from "@/lib/url-guard";

export const SERVICE_MEDIA_OPERATIONS = [
  "poster",
  "product_image",
  "scene_replace",
  "cutout",
  "upscale",
  "recolor",
  "image_translate",
] as const;

export const SERVICE_MEDIA_STATES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
] as const;

export type ServiceMediaOperation = (typeof SERVICE_MEDIA_OPERATIONS)[number];
export type ServiceMediaState = (typeof SERVICE_MEDIA_STATES)[number];
export type ServiceMediaErrorCode =
  | "AIVO_SERVICE_AUTH_INVALID"
  | "VALIDATION_ERROR"
  | "INPUT_URL_NOT_ALLOWED"
  | "IDEMPOTENCY_CONFLICT"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_REQUEST_FAILED"
  | "JOB_NOT_FOUND"
  | "JOB_NOT_CANCELLABLE";

export class ServiceMediaError extends Error {
  constructor(
    readonly code: ServiceMediaErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ServiceMediaError";
  }
}

export type ServiceMediaRequest = {
  prompt?: string;
  inputUrls: string[];
  aspectRatio: "1:1" | "4:5" | "16:9" | "9:16";
  language?: string;
  targetLanguage?: string;
  options: {
    mode?: "faithful" | "commerce";
    protectedTerms?: string[];
    quality?: "standard" | "hd";
  };
  metadata?: Record<string, unknown>;
};

export type CreateServiceMediaJob = {
  operation: ServiceMediaOperation;
  request: ServiceMediaRequest;
};

export type ServiceMediaResult = {
  outputUrls: string[];
  mimeType: string;
  generationParameters: Record<string, string | number | boolean | null>;
};

const MAX_PROMPT_LENGTH = 4_000;
const MAX_INPUT_URLS = 8;
const MAX_METADATA_CHARS = 20_000;
const ASPECT_RATIOS = ["1:1", "4:5", "16:9", "9:16"] as const;
const LANG_CODE = /^[A-Za-z][A-Za-z-]{1,30}$/;

function validation(message: string): never {
  throw new ServiceMediaError("VALIDATION_ERROR", 400, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(
  value: unknown,
  name: string,
  { required = false, max = 0 }: { required?: boolean; max?: number } = {},
): string | undefined {
  if (value === undefined || value === null) {
    if (required) validation(`${name} is required`);
    return undefined;
  }
  if (typeof value !== "string") validation(`${name} must be a string`);
  const normalized = value.trim();
  if (required && !normalized) validation(`${name} is required`);
  if (max > 0 && normalized.length > max) validation(`${name} is too long`);
  return normalized;
}

function parseInputUrls(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_INPUT_URLS) {
    validation(`request.input_urls must contain at most ${MAX_INPUT_URLS} URLs`);
  }

  const allowedHosts = (process.env.AIVO_SERVICE_ALLOWED_INPUT_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  return value.map((item, index) => {
    const raw = stringField(item, `request.input_urls[${index}]`, { required: true, max: 2_048 });
    if (!raw || !isSafePublicHttpsUrl(raw)) {
      throw new ServiceMediaError("INPUT_URL_NOT_ALLOWED", 400, "Input URL is not a safe public HTTPS URL");
    }
    const host = new URL(raw).hostname.toLowerCase();
    if (!allowedHosts.length || !allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
      throw new ServiceMediaError("INPUT_URL_NOT_ALLOWED", 400, "Input URL host is not allowed");
    }
    return raw;
  });
}

function parseOptions(value: unknown): ServiceMediaRequest["options"] {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) validation("request.options must be an object");
  const allowed = new Set(["mode", "protected_terms", "quality"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) validation("request.options contains unsupported fields");

  const mode = stringField(value.mode, "request.options.mode", { max: 32 });
  if (mode !== undefined && mode !== "faithful" && mode !== "commerce") {
    validation("request.options.mode must be faithful or commerce");
  }
  const quality = stringField(value.quality, "request.options.quality", { max: 16 });
  if (quality !== undefined && quality !== "standard" && quality !== "hd") {
    validation("request.options.quality must be standard or hd");
  }
  let protectedTerms: string[] | undefined;
  if (value.protected_terms !== undefined) {
    if (!Array.isArray(value.protected_terms) || value.protected_terms.length > 50) {
      validation("request.options.protected_terms must contain at most 50 strings");
    }
    protectedTerms = value.protected_terms.map((term, index) =>
      stringField(term, `request.options.protected_terms[${index}]`, { required: true, max: 120 })!,
    );
  }
  return {
    ...(mode ? { mode: mode as "faithful" | "commerce" } : {}),
    ...(quality ? { quality: quality as "standard" | "hd" } : {}),
    ...(protectedTerms ? { protectedTerms } : {}),
  };
}

function parseLanguage(value: unknown, name: string): string | undefined {
  const language = stringField(value, name, { max: 32 });
  if (language && !LANG_CODE.test(language)) validation(`${name} must be a language code`);
  return language;
}

/**
 * Parses the public service contract.  Field names intentionally stay snake_case
 * at the HTTP boundary and are normalized to camelCase internally.
 */
export function parseCreateServiceMediaJob(input: unknown): CreateServiceMediaJob {
  if (!isRecord(input)) validation("body must be a JSON object");
  if (!SERVICE_MEDIA_OPERATIONS.includes(input.operation as ServiceMediaOperation)) {
    validation(`operation must be one of ${SERVICE_MEDIA_OPERATIONS.join(", ")}`);
  }
  if (!isRecord(input.request)) validation("request must be a JSON object");

  const operation = input.operation as ServiceMediaOperation;
  const request = input.request;
  const prompt = stringField(request.prompt, "request.prompt", {
    required: ["poster", "product_image", "scene_replace", "recolor"].includes(operation),
    max: MAX_PROMPT_LENGTH,
  });
  const inputUrls = parseInputUrls(request.input_urls);
  const requiresOneImage = ["scene_replace", "cutout", "upscale", "recolor", "image_translate"].includes(operation);
  if (requiresOneImage && inputUrls.length !== 1) {
    validation(`request.input_urls must contain exactly one source image for ${operation}`);
  }

  const rawAspectRatio = request.aspect_ratio ?? "1:1";
  if (!ASPECT_RATIOS.includes(rawAspectRatio as (typeof ASPECT_RATIOS)[number])) {
    validation(`request.aspect_ratio must be one of ${ASPECT_RATIOS.join(", ")}`);
  }

  const language = parseLanguage(request.language, "request.language");
  const targetLanguage = parseLanguage(request.target_language, "request.target_language");
  if (operation === "image_translate" && !targetLanguage) validation("request.target_language is required for image_translate");
  const options = parseOptions(request.options);
  if (request.metadata !== undefined && !isRecord(request.metadata)) validation("request.metadata must be an object");
  if (request.metadata && JSON.stringify(request.metadata).length > MAX_METADATA_CHARS) {
    validation("request.metadata is too large");
  }

  return {
    operation,
    request: {
      ...(prompt ? { prompt } : {}),
      inputUrls,
      aspectRatio: rawAspectRatio as ServiceMediaRequest["aspectRatio"],
      ...(language ? { language } : {}),
      ...(targetLanguage ? { targetLanguage } : {}),
      options,
      ...(request.metadata ? { metadata: request.metadata } : {}),
    },
  };
}

/** Validates the HTTP Idempotency-Key header before it reaches persistence. */
export function parseIdempotencyKey(value: string | null): string {
  const key = value?.trim() ?? "";
  if (!key || key.length > 200) validation("Idempotency-Key is required and must be at most 200 characters");
  return key;
}

export function publicJobResult(result: ServiceMediaResult): {
  output_urls: string[];
  mime_type: string;
  generation_parameters: Record<string, string | number | boolean | null>;
} {
  return {
    output_urls: result.outputUrls,
    mime_type: result.mimeType,
    generation_parameters: result.generationParameters,
  };
}
