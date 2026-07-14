// ── LLM chat-completion with provider fallback ───────────────────────────────
//
// Single entry point for every text-LLM call in the app. Replaces the per-site
//   getOpenAI().chat.completions.create({ model: OPENAI_TEXT_MODEL, ... })
// pattern with one that walks an ORDERED list of providers (configured in the
// admin console / llm-config.ts) and transparently fails over to the next when
// one is unreachable.
//
// WHY: from the 北京 ECS, OpenAI is network-blocked (see MEMORY.md "prod API
// connectivity") — the AI优化 step threw "Connection error". This lets the same
// build front DeepSeek / 火山 Ark as the primary and keep OpenAI as a fallback
// (or vice-versa) WITHOUT touching the 8 call sites' parse/guard logic.
//
// SIGNATURE-COMPATIBLE BY DESIGN: callers pass the SAME params they passed to
// `.chat.completions.create(...)` MINUS `model` (each provider supplies its own
// model), and get back the SAME `ChatCompletion` object (`{ choices: [...] }`).
// So `response.choices[0]?.message?.content?.trim()` keeps working verbatim.
//
// Fallover policy (per provider, in `order`):
//   • APIConnectionError / APIConnectionTimeoutError  → try next (network/blocked)
//   • InternalServerError / any status >= 500          → try next (provider down)
//   • missing API key (env unset)                      → skip, try next
//   • 4xx (bad request / auth / rate-limit)            → also try next, but LOG
//       DISTINCTLY (a 4xx usually means a misconfigured provider, not an outage;
//       surfacing it loudly helps the operator fix the admin config). We still
//       fall through so one broken provider entry can't take the whole app down.
//   • all providers exhausted                          → throw the LAST error.

import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
import { listResolvedProviders, type ResolvedProvider } from "@/lib/llm-config";

// Params a caller may pass — exactly the OpenAI non-streaming create params,
// except `model` is owned by each provider (so we Omit it). `messages` +
// `max_completion_tokens` + any other field flow straight through unchanged.
export type ChatFallbackParams = Omit<ChatCompletionCreateParamsNonStreaming, "model">;

type MutableChatFallbackParams = ChatFallbackParams & {
  max_completion_tokens?: number | null;
  max_tokens?: number | null;
  temperature?: number | null;
};

function isGpt55Model(model: string): boolean {
  return /(^|\/)gpt-5\.5(?:$|[-:])/i.test(model.trim());
}

function normalizeParamsForModel(
  params: ChatFallbackParams,
  model: string,
  isOpenAIHost: boolean,
): ChatFallbackParams {
  const normalized = { ...params } as MutableChatFallbackParams;

  // GPT-5.5 only accepts the default temperature. Omitting the field is safer
  // than forwarding a caller's custom value (for example 0.3), which returns a
  // deterministic 400 and prevents the request from ever reaching generation.
  if (isGpt55Model(model)) {
    delete normalized.temperature;
    if (normalized.max_tokens != null && normalized.max_completion_tokens == null) {
      normalized.max_completion_tokens = normalized.max_tokens;
    }
    delete normalized.max_tokens;
    return normalized;
  }

  // OpenAI uses `max_completion_tokens`, but many OpenAI-compatible providers
  // only honor the legacy `max_tokens` field.
  if (!isOpenAIHost && normalized.max_completion_tokens != null) {
    normalized.max_tokens = normalized.max_completion_tokens;
    delete normalized.max_completion_tokens;
  }

  return normalized;
}

// Per-provider request timeout (ms). A blocked host should fail FAST and move on
// rather than hang the whole request near the 60s Vercel/edge cap. The SDK's
// own `timeout` raises APIConnectionTimeoutError, which we treat as retryable.
const PROVIDER_TIMEOUT_MS = Number(process.env.LLM_PROVIDER_TIMEOUT_MS) || 30_000;

// ── Automatic per-provider retry (transient failures) ────────────────────────
//
// WHY: the 文字 chain is often configured with a SINGLE provider (只有 ChatGPT).
// With no second provider to fail over to, one transient hiccup (timeout / 5xx /
// 429 / connection reset) used to throw immediately → the route's catch fell back
// to the English `buildCommercialPrompt` template. Retrying the SAME provider a
// few times before giving up dramatically cuts that "掉到英文兜底" rate.
//
// THE 60s VERCEL CEILING (最重要的坑): `/api/expand-prompt` fires TWO expand calls
// in PARALLEL (风格一 + 风格二) plus downstream work, all inside one 60s function.
// Naïve "5 retries × 30s SDK timeout = 150s" would be killed by Vercel at 60s —
// strictly worse. So the retry loop is bounded by a WALL-CLOCK BUDGET (deadline),
// NOT just a retry count:
//   • LLM_RETRY_DEADLINE_MS (default 40s) — the whole chatCompletionWithFallback
//     retry budget. Once Date.now() passes the deadline we STOP retrying and let
//     the error propagate so the route returns well under 60s. This deadline is
//     shared across ALL providers + ALL their retries (not per-provider).
//   • LLM_RETRY_TIMEOUT_MS (default 15s) — a SHORTER single-attempt timeout used
//     ONLY on the retry path (overrides the 30s PROVIDER_TIMEOUT_MS via the SDK's
//     per-request `timeout` option), so several attempts fit inside the budget.
//     Connection-refused / blocked hosts fail fast anyway; only slow timeouts eat
//     wall-clock, so a shorter per-attempt timeout is what makes retries affordable.
//   • LLM_RETRY_BASE_MS / LLM_RETRY_MAX_BACKOFF_MS — exponential backoff base + cap
//     (300ms → 600 → 1200 …, capped) with ±50% jitter to avoid thundering herd.
//     The backoff is kept small so the sleep itself doesn't eat the budget.
//
// Worst-case wall clock is bounded by the deadline, NOT by retries × timeout: the
// loop never STARTS a new attempt (or sleep) once the deadline has passed, so the
// only overshoot is at most one in-flight attempt (≤ LLM_RETRY_TIMEOUT_MS). With
// the defaults: 40s deadline + one straggler ≤15s = ≤55s < 60s. See computeBudget.
const RETRY_MAX_ATTEMPTS = Math.max(1, Number(process.env.LLM_MAX_RETRIES) || 5);
const RETRY_DEADLINE_MS = Number(process.env.LLM_RETRY_DEADLINE_MS) || 40_000;
const RETRY_TIMEOUT_MS = Number(process.env.LLM_RETRY_TIMEOUT_MS) || 15_000;
const RETRY_BASE_MS = Number(process.env.LLM_RETRY_BASE_MS) || 400;
const RETRY_MAX_BACKOFF_MS = Number(process.env.LLM_RETRY_MAX_BACKOFF_MS) || 4_000;

// Sleep helper (business code — plain Date.now()/setTimeout is fine here).
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Backoff for the Nth retry (attempt index 0 = first retry). Exponential off
// RETRY_BASE_MS, capped at RETRY_MAX_BACKOFF_MS, with ±50% jitter so parallel
// callers (the two风格 expand calls) don't retry in lockstep.
function backoffFor(attemptIndex: number): number {
  const exp = Math.min(RETRY_MAX_BACKOFF_MS, RETRY_BASE_MS * 2 ** attemptIndex);
  const jitter = exp * (0.5 + Math.random()); // 0.5×–1.5× of the capped value
  return Math.round(Math.min(RETRY_MAX_BACKOFF_MS, jitter));
}

// Cache one OpenAI client per (baseURL|apiKey) so we don't open a fresh
// connection pool on every call. Keyed by both so a key rotation re-clients.
const clientCache = new Map<string, OpenAI>();
function clientFor(p: ResolvedProvider): OpenAI {
  const cacheKey = `${p.baseURL || ""}|${p.apiKey}`;
  let client = clientCache.get(cacheKey);
  if (!client) {
    client = new OpenAI({
      apiKey: p.apiKey,
      baseURL: p.baseURL || undefined,
      timeout: PROVIDER_TIMEOUT_MS,
      // One try per provider here; the loop below is our retry/failover layer,
      // so we disable the SDK's internal retries to avoid 3× the latency on a
      // dead host before we even move to the next provider.
      maxRetries: 0,
    });
    clientCache.set(cacheKey, client);
  }
  return client;
}

// Is this error a transport/server failure we should fail OVER on (vs a 4xx)?
// This is also the "should we RETRY the same provider?" predicate — the two
// notions coincide: timeout / connection / 5xx / 429 are transient (retry helps),
// whereas other 4xx (401/403 auth, 400 bad request, 404 missing model) are NOT —
// retrying them just wastes the 60s budget. 429 (rate-limit) is the one 4xx we DO
// retry, because backing off and trying again is exactly the right response to it.
function isRetryableTransport(err: unknown): boolean {
  if (err instanceof OpenAI.APIConnectionTimeoutError) return true;
  if (err instanceof OpenAI.APIConnectionError) return true;
  if (err instanceof OpenAI.InternalServerError) return true;
  if (err instanceof OpenAI.RateLimitError) return true; // 429 — back off + retry
  if (err instanceof OpenAI.APIError) {
    const status = err.status;
    if (typeof status === "number" && status >= 500) return true;
    if (status === 429) return true; // 429 even if not surfaced as RateLimitError
  }
  return false;
}

function statusOf(err: unknown): number | undefined {
  return err instanceof OpenAI.APIError && typeof err.status === "number" ? err.status : undefined;
}

// ── Vision graceful-degrade ──────────────────────────────────────────────────
// Some configured providers are TEXT-ONLY (e.g. a gpt-5.4 text endpoint). The app
// sometimes sends MULTIMODAL messages (an uploaded product photo and/or prior
// generated images carried as conversational context) whose `content` is an array
// of parts including `{ type: "image_url", ... }`. A text-only provider rejects
// that with a 400 like:
//   "Failed to deserialize the JSON body … unknown variant `image_url`, expected `text`"
// The IMAGE itself still reaches the fal image model independently (the routes pass
// imageUrl → fal "gpt-image-2/edit") — the LLM seeing it is only a nice-to-have for
// describing the product. So when a provider can't do vision we DEGRADE the LLM call
// to text-only (strip image_url parts) rather than failing the whole request.

// Does this message array contain any `image_url` (or other non-text) content part?
// Only then is a text-only retry meaningful; otherwise a 400 is a genuine error.
function messagesHaveImageParts(messages: ChatCompletionMessageParam[]): boolean {
  return messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((part) => part.type !== "text"),
  );
}

// Return a copy of `messages` reduced to text-only: any array `content` keeps only
// its `text` parts (joined with newlines); string content passes through unchanged.
// A message whose array had ONLY image parts becomes "" (still a valid text message).
function sanitizeMessagesToTextOnly(
  messages: ChatCompletionMessageParam[],
): ChatCompletionMessageParam[] {
  return messages.map((m) => {
    if (!Array.isArray(m.content)) return m;
    const text = m.content
      .filter(
        (part): part is Extract<typeof part, { type: "text" }> =>
          part.type === "text",
      )
      .map((part) => part.text)
      .join("\n");
    // Reconstruct with a plain string content, preserving the discriminated role
    // (each message variant's content accepts a string).
    return { ...m, content: text } as ChatCompletionMessageParam;
  });
}

// Is this a 4xx that specifically means "this provider can't handle the image_url
// content part" (vs an auth/rate/other 400)? Match the known serde + capability
// phrasings so we only retry-as-text-only on a true vision-unsupported error.
function isVisionUnsupportedError(err: unknown): boolean {
  const status = statusOf(err);
  if (status === undefined || status < 400 || status >= 500) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("image_url") ||
    msg.includes("unknown variant") ||
    msg.includes("expected `text`") ||
    msg.includes("expected 'text'") ||
    msg.includes("expected \"text\"") ||
    msg.includes("does not support image") ||
    msg.includes("no support for image") ||
    msg.includes("image input")
  );
}

/**
 * Run a chat completion against the configured providers in order, failing over
 * to the next on a network/server error, missing key, or 4xx. Returns the first
 * successful `ChatCompletion`. Throws the last error if every provider fails.
 *
 * Drop-in for `getOpenAI().chat.completions.create({ model, ...rest })`:
 *   const res = await chatCompletionWithFallback({ messages, max_completion_tokens });
 *   const text = res.choices[0]?.message?.content?.trim() ?? "";
 */
export async function chatCompletionWithFallback(
  params: ChatFallbackParams,
): Promise<ChatCompletion> {
  // Internal resolved list carries the real key (never leaves this process).
  const providers = await listResolvedProviders();
  const enabled = providers
    .filter((p) => p.enabled)
    .sort((a, b) => a.order - b.order);

  if (enabled.length === 0) {
    throw new Error(
      "[llm] no enabled providers configured (llm_providers table / fallback store is empty)",
    );
  }

  let lastError: unknown = null;
  let attempted = 0;

  // Shared wall-clock retry budget across ALL providers + ALL their retries. Once
  // Date.now() passes this, we stop retrying (and stop starting new providers'
  // retries) so the whole call returns comfortably inside Vercel's 60s cap. Plain
  // Date.now() is fine — this is ordinary business code, not a monotonic-clock use.
  const deadline = Date.now() + RETRY_DEADLINE_MS;

  for (const p of enabled) {
    // No usable key → skip without counting as a real attempt (nothing was sent).
    if (!p.apiKey) {
      // NEVER interpolate p.apiKeyEnv here — an operator may have pasted the raw
      // key into that field, so printing it would leak the secret to the UI/logs.
      console.warn(`[llm] skip provider "${p.label}" (${p.id}): no usable API key`);
      lastError = new Error(`provider "${p.label}" has no usable API key — check the admin LLM config`);
      continue;
    }

    attempted++;
    try {
      const client = clientFor(p);
      // Normalize model-specific sampling/token capabilities before either the
      // first request or a vision-degraded retry uses this payload.
      const isOpenAIHost = !p.baseURL || /(^|\/\/|\.)openai\.com/.test(p.baseURL);
      let sendParams = normalizeParamsForModel(params, p.model, isOpenAIHost);

      // Vision graceful-degrade. If this provider is EXPLICITLY text-only
      // (supportsVision === false) and the messages carry image parts, strip them
      // up front to skip a guaranteed 400 round-trip. Otherwise send as-is and let
      // the catch below retry text-only only if the provider actually rejects vision.
      const hadImageParts = messagesHaveImageParts(sendParams.messages);
      if (p.supportsVision === false && hadImageParts) {
        sendParams = { ...sendParams, messages: sanitizeMessagesToTextOnly(sendParams.messages) };
        console.warn(
          `[llm] provider "${p.label}" (${p.model}) marked text-only (supportsVision:false) — sending image-stripped messages`,
        );
      }

      // ── Per-provider transient-failure retry loop ─────────────────────────
      // Try this SAME provider up to RETRY_MAX_ATTEMPTS times on transient errors
      // (timeout / connection / 5xx / 429), bounded by the shared `deadline`. A
      // NON-retryable error (4xx auth/bad-request/missing-model, or the vision
      // path below) breaks out to the outer catch → next provider, unchanged. On a
      // retry path we pass a SHORTER per-request timeout (RETRY_TIMEOUT_MS) so
      // several attempts fit inside the 60s ceiling; the FIRST attempt keeps the
      // client's default (PROVIDER_TIMEOUT_MS) to not slow the happy path.
      let providerErr: unknown = null;
      for (let attempt = 0; attempt < RETRY_MAX_ATTEMPTS; attempt++) {
        // Budget check BEFORE starting an attempt (except the very first, which we
        // always allow — every provider deserves at least one real try). Stopping
        // here is what guarantees we never overshoot 60s by more than one in-flight
        // request. We DON'T `return` — we break to the outer catch so failover to
        // the next provider (if any) still happens, then the last error propagates.
        if (attempt > 0 && Date.now() >= deadline) {
          console.warn(
            `[llm] provider "${p.label}" (${p.model}) retry budget exhausted (deadline hit after ${attempt} attempt(s)) → giving up on this provider`,
          );
          break;
        }
        // Only the retries (attempt > 0) get the shorter timeout override; the
        // first attempt uses the client default so the happy path is unaffected.
        const perRequestTimeout = attempt === 0 ? undefined : RETRY_TIMEOUT_MS;
        try {
          const res = await client.chat.completions.create(
            {
              ...sendParams,
              model: p.model,
              stream: false,
            },
            perRequestTimeout != null ? { timeout: perRequestTimeout } : undefined,
          );
          // Non-streaming create → ChatCompletion. (stream:false is pinned above so
          // the union narrows; callers never request streaming through this helper.)
          return res as ChatCompletion;
        } catch (innerErr) {
          // A text-only provider rejecting our image_url part? Retry this SAME
          // provider ONCE with image parts stripped — vision degrades to text. Only
          // when (a) it's a vision-unsupported 4xx and (b) we actually sent images
          // (if we already stripped them, hadImageParts is true but sendParams is
          // clean, so the retry would be identical → guard on the current payload).
          // This vision degrade is INDEPENDENT of the transient-retry loop: it's a
          // one-shot payload fix, not a "same request again" retry, so it lives here
          // and its own success returns directly.
          if (isVisionUnsupportedError(innerErr) && messagesHaveImageParts(sendParams.messages)) {
            console.warn(
              `[llm] provider "${p.label}" (${p.model}) rejected image_url (vision unsupported) → retrying text-only:`,
              (innerErr as Error).message,
            );
            const res = await client.chat.completions.create({
              ...sendParams,
              messages: sanitizeMessagesToTextOnly(sendParams.messages),
              model: p.model,
              stream: false,
            });
            return res as ChatCompletion;
          }

          providerErr = innerErr;

          // NON-transient (4xx auth/bad-request/missing-model)? Retrying won't help
          // → break out and let the outer catch move to the next provider.
          if (!isRetryableTransport(innerErr)) break;

          // Transient. If we have retries left AND budget left, back off + retry
          // this same provider; otherwise fall out to the next provider.
          const isLastAttempt = attempt >= RETRY_MAX_ATTEMPTS - 1;
          const backoff = backoffFor(attempt);
          const budgetLeft = deadline - Date.now();
          if (isLastAttempt || backoff >= budgetLeft) {
            if (isLastAttempt) {
              console.warn(
                `[llm] provider "${p.label}" (${p.model}) exhausted ${RETRY_MAX_ATTEMPTS} attempt(s), all transient → next provider:`,
                (innerErr as Error).message,
              );
            } else {
              console.warn(
                `[llm] provider "${p.label}" (${p.model}) transient error but retry budget too low (${budgetLeft}ms left, need ${backoff}ms backoff) → next provider:`,
                (innerErr as Error).message,
              );
            }
            break;
          }
          const status = statusOf(innerErr);
          console.warn(
            `[llm] provider "${p.label}" (${p.model}) transient error${status ? ` [${status}]` : ""} on attempt ${attempt + 1}/${RETRY_MAX_ATTEMPTS} → retrying in ${backoff}ms:`,
            (innerErr as Error).message,
          );
          await sleep(backoff);
        }
      }
      // The retry loop only falls through here when it gave up on this provider;
      // rethrow the captured error into the outer catch for failover/last-error.
      throw providerErr ?? new Error(`[llm] provider "${p.label}" failed with no captured error`);
    } catch (err) {
      lastError = err;
      if (isRetryableTransport(err)) {
        console.warn(
          `[llm] provider "${p.label}" (${p.model}) transport/server error → next:`,
          (err as Error).message,
        );
      } else {
        // 4xx (or non-API error): log DISTINCTLY — this is usually a misconfig
        // (wrong baseURL, bad model id, invalid key), not a transient outage.
        const status = statusOf(err);
        console.error(
          `[llm] provider "${p.label}" (${p.model}) request failed${status ? ` [${status}]` : ""} → next (check admin LLM config):`,
          (err as Error).message,
        );
      }
      // Fall through to the next provider regardless.
    }
  }

  // Everything failed. Surface the last underlying error so the caller's
  // existing catch (e.g. "Connection error" / refund) behaves as before.
  console.error(`[llm] all ${attempted} attempted provider(s) failed`);
  throw lastError instanceof Error
    ? lastError
    : new Error(`[llm] all providers failed: ${String(lastError)}`);
}
