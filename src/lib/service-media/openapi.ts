import {
  SERVICE_MEDIA_OPERATIONS,
  SERVICE_MEDIA_STATES,
  type ServiceMediaOperation,
} from "@/lib/service-media/contracts";

type OpenApiDocument = Record<string, unknown>;

const operationDescriptions: Record<ServiceMediaOperation, string> = {
  poster: "Generate a poster image from a prompt.",
  product_image: "Generate a product image from a prompt and optional source image.",
  scene_replace: "Replace the scene around a source product image.",
  cutout: "Remove the background from a source image.",
  upscale: "Upscale a source image.",
  recolor: "Recolor a source image using the requested prompt.",
  image_translate: "Translate text embedded in a source image.",
};

const errorSchema = {
  type: "object",
  required: ["code", "error"],
  properties: {
    code: { type: "string" },
    error: { type: "string" },
  },
};

const invalidApiKeyResponse = {
  description: "Invalid AIVO account API key",
  content: {
    "application/json": {
      schema: errorSchema,
      examples: {
        invalidKey: { value: { code: "AIVO_API_KEY_INVALID", error: "AIVO API key is invalid" } },
      },
    },
  },
};

const scopeDeniedResponse = {
  description: "AIVO API key scope denied",
  content: {
    "application/json": {
      schema: errorSchema,
      examples: {
        scopeDenied: { value: { code: "AIVO_API_SCOPE_DENIED", error: "AIVO API key is missing the required scope" } },
      },
    },
  },
};

const insufficientCreditsResponse = {
  description: "Insufficient account credits",
  content: {
    "application/json": {
      schema: errorSchema,
      examples: {
        insufficientCredits: {
          value: { code: "AIVO_INSUFFICIENT_CREDITS", error: "AIVO account has insufficient credits" },
        },
      },
    },
  },
};

const commonRequestProperties = {
  prompt: { type: "string", maxLength: 4000 },
  input_urls: {
    type: "array",
    maxItems: 8,
    items: { type: "string", format: "uri" },
  },
  aspect_ratio: { type: "string", enum: ["1:1", "4:5", "16:9", "9:16"], default: "1:1" },
  language: { type: "string", example: "zh-CN" },
  target_language: { type: "string", example: "en" },
  options: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["faithful", "commerce"] },
      protected_terms: { type: "array", maxItems: 50, items: { type: "string" } },
      quality: { type: "string", enum: ["standard", "hd"] },
    },
    additionalProperties: false,
  },
  metadata: { type: "object", additionalProperties: true },
};

const operationRequestSchemas: Array<{
  operation: ServiceMediaOperation;
  required: string[];
  exactlyOneInput?: boolean;
}> = [
  { operation: "poster", required: ["prompt"] },
  { operation: "product_image", required: ["prompt"] },
  { operation: "scene_replace", required: ["prompt", "input_urls"], exactlyOneInput: true },
  { operation: "cutout", required: ["input_urls"], exactlyOneInput: true },
  { operation: "upscale", required: ["input_urls"], exactlyOneInput: true },
  { operation: "recolor", required: ["prompt", "input_urls"], exactlyOneInput: true },
  { operation: "image_translate", required: ["target_language", "input_urls"], exactlyOneInput: true },
];

const requestSchema = {
  oneOf: operationRequestSchemas.map(({ operation, required, exactlyOneInput }) => ({
    type: "object",
    required: ["operation", "request"],
    properties: {
      operation: {
        type: "string",
        const: operation,
        description: operationDescriptions[operation],
      },
      request: {
        type: "object",
        required,
        properties: {
          ...commonRequestProperties,
          ...(exactlyOneInput
            ? {
                input_urls: {
                  type: "array",
                  minItems: 1,
                  maxItems: 1,
                  items: { type: "string", format: "uri" },
                },
              }
            : {}),
        },
        additionalProperties: false,
      },
    },
    additionalProperties: false,
  })),
};

const jobSchema = {
  type: "object",
  required: ["id", "state", "operation", "created_at", "status_url"],
  properties: {
    id: { type: "string", example: "smj_01HXYZ" },
    state: { type: "string", enum: SERVICE_MEDIA_STATES },
    operation: { type: "string", enum: SERVICE_MEDIA_OPERATIONS },
    created_at: { type: "string", format: "date-time" },
    updated_at: { type: "string", format: "date-time" },
    status_url: { type: "string", format: "uri-reference" },
    result: {
      type: "object",
      required: ["output_urls", "mime_type", "generation_parameters"],
      properties: {
        output_urls: { type: "array", items: { type: "string", format: "uri" } },
        mime_type: { type: "string", example: "image/webp" },
        generation_parameters: { type: "object", additionalProperties: true },
      },
    },
    error: {
      type: "object",
      properties: {
        code: { type: "string" },
        message: { type: "string" },
      },
    },
  },
};

const accountKeySecurity = [{ bearerAuth: [], workspaceHeader: [] }];
const createScopeDescription =
  "Requires API key scope media.jobs.write. Legacy media.poster.write supports poster only; older keys may require rotation for non-poster operations.";
const readScopeDescription = "Requires API key scope `media.jobs.read` for workspace-scoped status and event access.";
const cancelScopeDescription =
  "Requires the operation-specific write scope: media.jobs.write for media jobs. Legacy media.poster.write supports poster only; older keys may require rotation for non-poster cancellation.";

/**
 * Builds the account-key media contract without exposing implementation details.
 * The supplied origin keeps the docs correct in DEV and prod.
 */
export function buildServiceMediaOpenApiDocument(origin: string): OpenApiDocument {
  return {
    openapi: "3.1.0",
    info: {
      title: "AIVO Account Media API",
      version: "v1",
      description:
        "Asynchronous media API for approved AIVOYA workspaces. Authenticate with `Authorization: Bearer aivo_live_...`; accepted jobs bill the AIVO account that owns the API key.",
    },
    servers: [{ url: origin }],
    tags: [{ name: "Media jobs", description: "Asynchronous media generation and transformation jobs." }],
    paths: {
      "/api/v1/media/jobs": {
        post: {
          tags: ["Media jobs"],
          summary: "Create a media job",
          description: createScopeDescription,
          security: accountKeySecurity,
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: true,
              schema: { type: "string", maxLength: 200 },
              description: "Required for job creation. Reuse the same key to safely replay a create request.",
            },
          ],
          requestBody: {
            required: true,
            content: { "application/json": { schema: requestSchema } },
          },
          responses: {
            "202": { description: "Queued", content: { "application/json": { schema: jobSchema } } },
            "200": { description: "Idempotent replay", content: { "application/json": { schema: jobSchema } } },
            "400": { description: "Invalid request", content: { "application/json": { schema: errorSchema } } },
            "401": invalidApiKeyResponse,
            "402": insufficientCreditsResponse,
            "403": scopeDeniedResponse,
            "409": { description: "Idempotency conflict", content: { "application/json": { schema: errorSchema } } },
            "429": { description: "Provider rate limited", content: { "application/json": { schema: errorSchema } } },
            "502": { description: "Provider request failed", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
      "/api/v1/media/jobs/{id}": {
        get: {
          tags: ["Media jobs"],
          summary: "Get a media job",
          description: readScopeDescription,
          security: accountKeySecurity,
          parameters: [{ $ref: "#/components/parameters/JobId" }],
          responses: {
            "200": { description: "Current job state", content: { "application/json": { schema: jobSchema } } },
            "401": invalidApiKeyResponse,
            "403": scopeDeniedResponse,
            "404": { description: "Job not found", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
      "/api/v1/media/jobs/{id}/cancel": {
        post: {
          tags: ["Media jobs"],
          summary: "Cancel a queued or running media job",
          description: cancelScopeDescription,
          security: accountKeySecurity,
          parameters: [{ $ref: "#/components/parameters/JobId" }],
          responses: {
            "200": { description: "Cancellation result", content: { "application/json": { schema: jobSchema } } },
            "401": invalidApiKeyResponse,
            "403": scopeDeniedResponse,
            "404": { description: "Job not found", content: { "application/json": { schema: errorSchema } } },
            "409": { description: "Job cannot be cancelled", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
      "/api/v1/media/jobs/{id}/events": {
        get: {
          tags: ["Media jobs"],
          summary: "Stream job progress events",
          description: readScopeDescription,
          security: accountKeySecurity,
          parameters: [
            { $ref: "#/components/parameters/JobId" },
            {
              name: "Last-Event-ID",
              in: "header",
              required: false,
              schema: { type: "string" },
              description: "Resume a previous event stream from the given event id.",
            },
          ],
          responses: {
            "200": {
              description: "Server-sent event stream",
              content: {
                "text/event-stream": {
                  schema: {
                    type: "string",
                    example:
                      "id: sme_01HXYZ\nevent: progress\ndata: {\"id\":\"smj_01HXYZ\",\"state\":\"running\",\"type\":\"started\",\"data\":{\"operation\":\"poster\"},\"created_at\":\"2026-08-06T08:00:00.000Z\"}\n\n",
                  },
                },
              },
            },
            "401": invalidApiKeyResponse,
            "403": scopeDeniedResponse,
            "404": { description: "Job not found", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "AIVO account API key",
          description: "Send `Authorization: Bearer aivo_live_...` for an active AIVO account API key.",
        },
        workspaceHeader: {
          type: "apiKey",
          in: "header",
          name: "X-AIVO-Workspace",
          description: "Required workspace namespace for AIVOYA audit and idempotency, for example `aivoya`.",
        },
      },
      parameters: {
        JobId: {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string" },
        },
      },
    },
  };
}
