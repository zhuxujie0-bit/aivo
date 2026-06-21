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
} from "openai/resources/chat/completions";
import { listResolvedProviders, type ResolvedProvider } from "@/lib/llm-config";

// Params a caller may pass — exactly the OpenAI non-streaming create params,
// except `model` is owned by each provider (so we Omit it). `messages` +
// `max_completion_tokens` + any other field flow straight through unchanged.
export type ChatFallbackParams = Omit<ChatCompletionCreateParamsNonStreaming, "model">;

// Per-provider request timeout (ms). A blocked host should fail FAST and move on
// rather than hang the whole request near the 60s Vercel/edge cap. The SDK's
// own `timeout` raises APIConnectionTimeoutError, which we treat as retryable.
const PROVIDER_TIMEOUT_MS = Number(process.env.LLM_PROVIDER_TIMEOUT_MS) || 30_000;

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
function isRetryableTransport(err: unknown): boolean {
  if (err instanceof OpenAI.APIConnectionTimeoutError) return true;
  if (err instanceof OpenAI.APIConnectionError) return true;
  if (err instanceof OpenAI.InternalServerError) return true;
  if (err instanceof OpenAI.APIError) {
    const status = err.status;
    if (typeof status === "number" && status >= 500) return true;
  }
  return false;
}

function statusOf(err: unknown): number | undefined {
  return err instanceof OpenAI.APIError && typeof err.status === "number" ? err.status : undefined;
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
      // OpenAI uses `max_completion_tokens`, but many OpenAI-COMPATIBLE providers
      // (notably DeepSeek) ONLY honor `max_tokens` and SILENTLY IGNORE
      // `max_completion_tokens` → the model generates UNBOUNDED (14s+ for a one-line
      // request, vs 0.8s with max_tokens) instead of stopping at the cap. For
      // non-OpenAI baseURLs, normalize to `max_tokens` so the limit is respected.
      let sendParams = params as ChatFallbackParams & { max_completion_tokens?: number | null };
      const isOpenAIHost = !p.baseURL || /(^|\/\/|\.)openai\.com/.test(p.baseURL);
      if (!isOpenAIHost && sendParams.max_completion_tokens != null) {
        const { max_completion_tokens, ...rest } = sendParams;
        sendParams = { ...rest, max_tokens: max_completion_tokens };
      }
      const res = await client.chat.completions.create({
        ...sendParams,
        model: p.model,
        stream: false,
      });
      // Non-streaming create → ChatCompletion. (stream:false is pinned above so
      // the union narrows; callers never request streaming through this helper.)
      return res as ChatCompletion;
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
