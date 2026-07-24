import { fal } from "@fal-ai/client";

export interface FalQueueRunOptions {
  requestId?: string;
  webhookUrl?: string;
  // Some use cases resolve a per-service key from the admin provider config
  // instead of using the process-wide default.
  credentials?: string;
  onEnqueue?: (requestId: string, model: string) => Promise<void> | void;
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export class FalQueuePendingError extends Error {
  readonly requestId: string;
  readonly model: string;

  constructor(requestId: string, model: string) {
    super(`Fal ${model} request is still processing`);
    this.name = "FalQueuePendingError";
    this.requestId = requestId;
    this.model = model;
  }
}

export class FalQueueFailedError extends Error {
  readonly requestId: string;
  readonly model: string;

  constructor(requestId: string, model: string, message?: string) {
    super(message || `Fal ${model} request failed`);
    this.name = "FalQueueFailedError";
    this.requestId = requestId;
    this.model = model;
  }
}

export class FalQueueOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FalQueueOutputError";
  }
}

export function isFalQueuePendingError(error: unknown): error is FalQueuePendingError {
  return error instanceof FalQueuePendingError;
}

export function isFalQueueTerminalError(
  error: unknown,
): error is FalQueueFailedError | FalQueueOutputError {
  return error instanceof FalQueueFailedError || error instanceof FalQueueOutputError;
}

function configureFal(configuredCredentials?: string): void {
  const credentials = configuredCredentials?.trim() || process.env.FAL_KEY?.trim();
  if (!credentials) throw new Error("FAL_KEY is not configured");
  fal.config({ credentials });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runFalQueueRequest<T>(
  model: string,
  input: Record<string, unknown> | undefined,
  options: FalQueueRunOptions = {},
): Promise<{ data?: T; requestId: string }> {
  configureFal(options.credentials);
  let requestId = options.requestId?.trim() || "";
  if (!requestId) {
    const submitted = await fal.queue.submit(model, {
      // Fal's generated endpoint types do not include env-overridable model ids.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: input as any,
      webhookUrl: options.webhookUrl,
    });
    requestId = submitted.request_id;
    if (!requestId) throw new Error(`Fal ${model} did not return a request id`);
    await options.onEnqueue?.(requestId, model);
  }

  // Route handlers have a 60s execution cap. Yield a durable pending response
  // before that limit so the caller can resume the same provider request.
  const deadline = Date.now() + Math.max(5_000, options.timeoutMs ?? 35_000);
  const pollIntervalMs = Math.max(250, options.pollIntervalMs ?? 750);
  while (Date.now() < deadline) {
    const status = await fal.queue.status(model, { requestId, logs: false }) as {
      status: string;
      error?: string;
    };
    if (status.status === "FAILED") {
      throw new FalQueueFailedError(requestId, model, status.error);
    }
    if (status.status === "COMPLETED") {
      const result = await fal.queue.result(model, { requestId }) as { data?: T };
      return { data: result.data, requestId };
    }
    await delay(pollIntervalMs);
  }
  throw new FalQueuePendingError(requestId, model);
}
