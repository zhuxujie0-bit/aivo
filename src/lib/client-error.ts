// ──────────────────────────────────────────────────────────────────────────
// Client-facing error sanitizer — the single choke point between a raw thrown
// error and what the END USER sees in their browser.
//
// Why this exists: provider client libs (heygen.ts, ark-video.ts, fal helpers)
// bake provider names + upstream status text into the errors they throw, and
// routes used to forward those straight to the client via String(err). That
// leaks WHO we use (HeyGen, 火山/Ark, fal, OpenAI, ...) and exposes API-key /
// env-var names. This module classifies any error into a SAFE, provider-free
// category and returns only a clean Chinese message + a short stable code.
//
// Rules:
//   • Never leak a provider/key name. The user-facing strings here are the ONLY
//     thing that reaches the client; the raw error is logged server-side only.
//   • Classification reads the raw message (which DOES carry "422"/"401"/etc.)
//     to pick the right bucket — but the returned message never contains it.
//   • An upstream 401/403 (OUR key is broken) is OUR fault, not the user's, so
//     it maps to a generic E500 — we never echo a provider's 401 to the user.
// ──────────────────────────────────────────────────────────────────────────
import { NextResponse } from "next/server.js";

export interface ClassifyOpts {
  /** Domain hint. "host" + a 422 → the avatar-face copy (the user can fix it). */
  kind?: string;
  /** Force the HTTP status on the response (message/code stay sanitized). */
  status?: number;
}

export interface SafeError {
  status: number;
  code: string;
  message: string;
}

function rawOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/**
 * Map any error to a provider-free { status, code, message }. Logs the full raw
 * error server-side so debugging detail is never lost.
 */
export function classifyError(err: unknown, opts?: ClassifyOpts): SafeError {
  const raw = rawOf(err);
  const t = raw.toLowerCase();

  let result: SafeError;

  // Avatar face not detected — only meaningful on the host/talking-avatar path,
  // and only for a 422 (unprocessable). The user CAN fix this (better photo).
  if (opts?.kind === "host" && (/\b422\b/.test(t) || /unprocessable/.test(t))) {
    result = { status: 400, code: "E_FACE", message: "无法识别清晰人脸,请换一张正脸、单人、光线充足的照片。" };
  }
  // A lip-sync source must contain a visible person who is speaking. Keep the
  // upstream provider name out of the message, but tell the creator exactly
  // what to change instead of showing an opaque E500.
  else if (/no speaker is detected|speaker.*not.*detected|active speaker.*not.*detected/.test(t)) {
    result = { status: 400, code: "E_SPEAKER", message: "未检测到清晰的口播人脸，请换一段单人正脸、嘴部可见且有人说话的原始片段后重试。" };
  }
  // Content / compliance moderation — only classify explicit moderation signals.
  // Provider protocol errors often contain generic words such as "content" or
  // "blocked"; treating those as a user-policy failure hides the real outage.
  else if (/(content[\s_-]?(policy|filter)|moderation|safety(?:[\s_-]?(filter|check|violation))?|sensitive[\s_-]?(content|word)|policy[\s_-]?violation|violat(?:e|ion).*?(policy|content|safety)|合规|敏感(?:内容|词)|违规(?:内容|宣传)|审核(?:不通过|拒绝))/.test(t)) {
    result = { status: 400, code: "E_CONTENT", message: "内容存在合规风险,请调整后重试。" };
  }
  // Rate limited — transient, the user just waits.
  else if (/\b429\b|rate.?limit|too many|频繁/.test(t)) {
    result = { status: 429, code: "E_RATE", message: "请求过于频繁,请稍后再试。" };
  }
  // Timeout — transient.
  else if (/timeout|timed out|etimedout|aborted|超时/.test(t)) {
    result = { status: 504, code: "E_TIMEOUT", message: "生成超时,请稍后重试。" };
  }
  // Bad input the user supplied — unprocessable / invalid image.
  else if (/\b422\b|unprocessable|invalid image|no image|invalid input/.test(t)) {
    result = { status: 400, code: "E_INPUT", message: "提交的素材无法处理,请更换后重试。" };
  }
  // Everything else, including upstream 401/403/5xx and our own config — OUR
  // problem, shown generically. Never a bare 401 to the user.
  else {
    result = { status: 500, code: "E500", message: "生成失败,请稍后重试。(错误码 E500)" };
  }

  if (opts?.status) result = { ...result, status: opts.status };
  // Full detail to the server log only — never to the client.
  console.error(`[client-error] ${result.code} ·`, raw.slice(0, 800));
  return result;
}

/**
 * Provider-free message string. Drop-in replacement for `String(err)` in SSE
 * `send({ event: "error", message: ... })` / `{ type: "error", error: ... }`.
 */
export function safeClientMessage(err: unknown, opts?: ClassifyOpts): string {
  return classifyError(err, opts).message;
}

/**
 * Sanitized JSON error response for REST routes. Replaces
 * `NextResponse.json({ error: String(err) }, { status: 500 })`. Pass
 * `{ status }` to keep a specific HTTP status (e.g. 502 for a payment gateway).
 */
export function safeErrorResponse(err: unknown, opts?: ClassifyOpts): NextResponse {
  const c = classifyError(err, opts);
  return NextResponse.json({ error: c.message, code: c.code }, { status: c.status });
}

export default { classifyError, safeClientMessage, safeErrorResponse };
