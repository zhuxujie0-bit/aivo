import { isSafePublicHttpsUrl } from "@/lib/url-guard";

export const MAX_PROMPT_LENGTH = 4000;
export const MAX_REFERENCE_IMAGE_URLS = 8;
export const POSTER_ASPECT_RATIOS = ["1:1", "4:5", "16:9", "9:16"] as const;

export type PosterAspectRatio = (typeof POSTER_ASPECT_RATIOS)[number];

export type PublicApiErrorCode =
  | "AIVO_API_KEY_INVALID"
  | "AIVO_API_SCOPE_DENIED"
  | "AIVO_REQUEST_INVALID"
  | "AIVO_IDEMPOTENCY_KEY_REQUIRED"
  | "AIVO_IDEMPOTENCY_CONFLICT"
  | "AIVO_CONFIGURATION_MISSING"
  | "AIVO_JOB_NOT_FOUND"
  | "AIVO_JOB_NOT_CANCELLABLE"
  | "AIVO_INSUFFICIENT_CREDITS"
  | "AIVO_PROVIDER_SUBMISSION_FAILED"
  | "AIVO_PROVIDER_CANCEL_FAILED";

export class PublicApiError extends Error {
  constructor(
    readonly code: PublicApiErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "PublicApiError";
  }
}

export interface CreatePosterJobCommand {
  operation: "poster";
  request: {
    prompt: string;
    imageUrls: string[];
    aspectRatio: PosterAspectRatio;
    language?: string;
    metadata?: Record<string, unknown>;
  };
}

export interface PublicMediaJobView {
  id: string;
  operation: "poster";
  state: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  createdAt: string;
  updatedAt: string;
  statusUrl: string;
  result?: { outputUrls: string[]; mimeType?: string; model?: string };
  error?: { code: string; message: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(message: string): PublicApiError {
  return new PublicApiError("AIVO_REQUEST_INVALID", 400, message);
}

function stringField(
  value: unknown,
  field: string,
  { required = true, maxLength }: { required?: boolean; maxLength?: number } = {},
): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") throw invalid(`${field} must be a string`);
  const normalized = value.trim();
  if (required && !normalized) throw invalid(`${field} is required`);
  if (maxLength && normalized.length > maxLength) {
    throw invalid(`${field} must be at most ${maxLength} characters`);
  }
  return normalized;
}

function isAllowedReferenceImageUrl(rawUrl: string): boolean {
  if (!isSafePublicHttpsUrl(rawUrl)) return false;
  const allowedHosts = (process.env.AIVO_PUBLIC_MEDIA_INPUT_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedHosts.length) return false;
  const host = new URL(rawUrl).hostname.toLowerCase();
  return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

export function parseCreatePosterJobCommand(input: unknown): CreatePosterJobCommand {
  if (!isRecord(input)) throw invalid("body must be a JSON object");
  if (input.operation !== "poster") throw invalid('operation must be "poster"');
  if (!isRecord(input.request)) throw invalid("request must be a JSON object");

  const prompt = stringField(input.request.prompt, "request.prompt", {
    maxLength: MAX_PROMPT_LENGTH,
  });
  const aspectRatio = input.request.aspectRatio;
  if (!POSTER_ASPECT_RATIOS.includes(aspectRatio as PosterAspectRatio)) {
    throw invalid(`request.aspectRatio must be one of ${POSTER_ASPECT_RATIOS.join(", ")}`);
  }

  const rawImageUrls = input.request.imageUrls ?? [];
  if (!Array.isArray(rawImageUrls) || rawImageUrls.length > MAX_REFERENCE_IMAGE_URLS) {
    throw invalid(`request.imageUrls must contain at most ${MAX_REFERENCE_IMAGE_URLS} URLs`);
  }
  const imageUrls = rawImageUrls.map((value, index) => {
    const url = stringField(value, `request.imageUrls[${index}]`, { maxLength: 2048 });
    if (!url || !isAllowedReferenceImageUrl(url)) {
      throw invalid(
        `request.imageUrls[${index}] must match the configured AIVO media host allowlist`,
      );
    }
    return url;
  });

  const language = stringField(input.request.language, "request.language", {
    required: false,
    maxLength: 32,
  });
  if (input.request.metadata !== undefined && !isRecord(input.request.metadata)) {
    throw invalid("request.metadata must be a JSON object");
  }

  return {
    operation: "poster",
    request: {
      prompt: prompt!,
      imageUrls,
      aspectRatio: aspectRatio as PosterAspectRatio,
      ...(language ? { language } : {}),
      ...(input.request.metadata ? { metadata: input.request.metadata } : {}),
    },
  };
}

export function requireIdempotencyKey(value: string | null): string {
  const key = value?.trim();
  if (!key || key.length > 200) {
    throw new PublicApiError(
      "AIVO_IDEMPOTENCY_KEY_REQUIRED",
      400,
      "Idempotency-Key header is required",
    );
  }
  return key;
}
