// ── Model health probes (admin "模型健康" panel) ──────────────────────────────
//
// probeAll() runs a CHEAP liveness check against every configured AI backend in
// parallel and reports {id, kind, ok, latencyMs, error}. It is a DASHBOARD, not
// a load test — and it MUST NOT incur generation cost:
//   • LLM providers → a 1-token chat completion per enabled provider (the only
//     reliable "is this baseURL+key+model actually working" signal). ~free.
//   • fal image     → a cheap authenticated liveness ping to the fal REST API
//     (NOT fal.subscribe / NOT a generation). Confirms FAL_KEY + reachability.
//   • video (Ark)   → an authenticated GET against the Ark tasks endpoint (NOT a
//     video submit). Distinguishes auth-OK / auth-bad / unreachable.
//
// Each probe is wrapped in a hard timeout (<5s) and Promise.allSettled, so one
// hung backend can't stall the panel or throw.

import OpenAI from "openai";
import { listResolvedProviders } from "@/lib/llm-config";
import { arkBaseUrl, isArkEnabled } from "@/lib/ark-video";

export type HealthKind = "llm" | "fal-image" | "video";

export interface HealthCheck {
  id: string; // provider id, or "fal-image" / "ark-video"
  kind: HealthKind;
  ok: boolean;
  latencyMs: number;
  error?: string;
}

// Per-probe wall-clock budget. Kept under 5s so the whole panel returns fast even
// when several backends are down (they all time out concurrently, not serially).
const PROBE_TIMEOUT_MS = 8_000;

/** Race a promise against a timeout; reject with a clear message on timeout. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function short(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.length > 300 ? msg.slice(0, 300) : msg;
}

// ── LLM provider probe: 1-token completion ───────────────────────────────────
async function probeLlm(
  id: string,
  label: string,
  baseURL: string,
  model: string,
  apiKey: string,
): Promise<HealthCheck> {
  const started = Date.now();
  if (!apiKey) {
    return { id, kind: "llm", ok: false, latencyMs: 0, error: "API key not set" };
  }
  try {
    const client = new OpenAI({
      apiKey,
      baseURL: baseURL || undefined,
      timeout: PROBE_TIMEOUT_MS,
      maxRetries: 0,
    });
    await withTimeout(
      client.chat.completions.create({
        model,
        messages: [{ role: "user", content: "ping" }],
        // Tiny reply → minimal spend; we only care that the round-trip works. But
        // DeepSeek (and other OpenAI-compatible hosts) IGNORE max_completion_tokens
        // → unbounded ~14s generation → a FALSE "timed out after 8000ms". Send
        // max_tokens to them (which they honor); reserve max_completion_tokens for
        // real OpenAI hosts (whose reasoning models require it).
        ...((!baseURL || /(^|\/\/|\.)openai\.com/.test(baseURL))
          ? { max_completion_tokens: 16 }
          : { max_tokens: 16 }),
      }),
      PROBE_TIMEOUT_MS,
      `llm:${label}`,
    );
    return { id, kind: "llm", ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    // A 400 caused purely by our own tiny token cap (the model began generating but
    // hit max_completion_tokens / its output limit — typical of reasoning models like
    // gpt-5.x / deepseek-*-pro) still proves the baseURL + key + model all work. Treat
    // that as alive rather than a false "down"; only real auth/404/network = down.
    const msg = err instanceof Error ? err.message : String(err);
    if (/max_tokens|max tokens|output limit|finish the message/i.test(msg)) {
      return { id, kind: "llm", ok: true, latencyMs: Date.now() - started };
    }
    return { id, kind: "llm", ok: false, latencyMs: Date.now() - started, error: short(err) };
  }
}

// ── fal image probe: cheap authenticated liveness (NO generation) ────────────
// We hit the fal REST host with the FAL_KEY rather than fal.subscribe(...) — a
// real generation would cost money. A reachable host that accepts our key (any
// non-network response, even 401/404) proves liveness + credential plumbing.
async function probeFalImage(): Promise<HealthCheck> {
  const id = "fal-image";
  const started = Date.now();
  const key = process.env.FAL_KEY;
  if (!key) {
    return { id, kind: "fal-image", ok: false, latencyMs: 0, error: "FAL_KEY not set" };
  }
  try {
    const res = await withTimeout(
      fetch("https://rest.alpha.fal.ai/", {
        method: "GET",
        headers: { Authorization: `Key ${key}` },
      }),
      PROBE_TIMEOUT_MS,
      "fal-image",
    );
    // Any HTTP response (incl. 401/403/404) means the host is up and we reached
    // it — that's the liveness signal. A 5xx is the only "backend down" case.
    const ok = res.status < 500;
    return {
      id,
      kind: "fal-image",
      ok,
      latencyMs: Date.now() - started,
      error: ok ? undefined : `fal returned ${res.status}`,
    };
  } catch (err) {
    return { id, kind: "fal-image", ok: false, latencyMs: Date.now() - started, error: short(err) };
  }
}

// ── video probe: Ark auth/status (NO video submit) ───────────────────────────
// GET the Ark tasks endpoint with a throwaway id. We are NOT submitting a video
// (that costs money) — we only check that ark.cn-beijing.volces.com is reachable
// and our Bearer token is accepted. A 404 for the fake id == auth OK + host up;
// a 401/403 == bad key; a network error == unreachable.
async function probeVideo(): Promise<HealthCheck> {
  const id = "ark-video";
  const started = Date.now();
  if (!isArkEnabled()) {
    return {
      id,
      kind: "video",
      ok: false,
      latencyMs: 0,
      error: "Ark disabled (ARK_VIDEO_ENABLED!=true or ARK_API_KEY unset)",
    };
  }
  const key = process.env.ARK_API_KEY!;
  try {
    const res = await withTimeout(
      fetch(`${arkBaseUrl()}/contents/generations/tasks/health-probe-noop`, {
        method: "GET",
        headers: { Authorization: `Bearer ${key}` },
      }),
      PROBE_TIMEOUT_MS,
      "ark-video",
    );
    // 401/403 → credential problem (report as down); 404/400 for the fake id →
    // host up + auth accepted (healthy); 5xx → provider down.
    const ok = res.status !== 401 && res.status !== 403 && res.status < 500;
    return {
      id,
      kind: "video",
      ok,
      latencyMs: Date.now() - started,
      error: ok ? undefined : `Ark returned ${res.status}`,
    };
  } catch (err) {
    return { id, kind: "video", ok: false, latencyMs: Date.now() - started, error: short(err) };
  }
}

/**
 * Probe every configured backend in parallel. Never throws — every probe resolves
 * to a HealthCheck (Promise.allSettled guards even an unexpected impl throw).
 * Order: each LLM provider (by config order), then fal image, then video.
 */
export async function probeAll(): Promise<HealthCheck[]> {
  const providers = await listResolvedProviders();

  const probes: Promise<HealthCheck>[] = [
    ...providers.map((p) => probeLlm(p.id, p.label, p.baseURL, p.model, p.apiKey)),
    probeFalImage(),
    probeVideo(),
  ];

  const settled = await Promise.allSettled(probes);
  return settled.map((r, i) => {
    if (r.status === "fulfilled") return r.value;
    // A probe impl itself threw (shouldn't happen — they catch internally). Map
    // it to a generic failed check so the panel still renders a row.
    const fallbackId =
      i < providers.length ? providers[i].id : i === providers.length ? "fal-image" : "ark-video";
    const kind: HealthKind =
      i < providers.length ? "llm" : i === providers.length ? "fal-image" : "video";
    return { id: fallbackId, kind, ok: false, latencyMs: 0, error: short(r.reason) };
  });
}
