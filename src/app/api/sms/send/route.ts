import { NextRequest, NextResponse } from "next/server";
import { generateCode, hashCode } from "@/lib/otp";
import { sendSmsCode } from "@/lib/sms";
import { insertSmsCode, getRecentSmsActivity } from "@/lib/supabase";

// POST /api/sms/send — send a phone-OTP login code.
// Contract: .team/contracts/sms-accounts.md
// Auth: PUBLIC (a user logging in is not yet authenticated). NOT in proxy.ts
// PROTECTED_PREFIXES. Abuse is bounded by the rate-limit below.

const PHONE_RE = /^1[3-9]\d{9}$/;
const COOLDOWN_MS = 60 * 1000; // ≤ 1 per 60s per phone (drives the client countdown)
const COOLDOWN_SEC = COOLDOWN_MS / 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_PER_HOUR = 5;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请输入正确的手机号" }, { status: 400 });
  }

  const phone = (body as { phone?: unknown }).phone;
  if (typeof phone !== "string" || !PHONE_RE.test(phone)) {
    return NextResponse.json({ error: "请输入正确的手机号" }, { status: 400 });
  }

  // Rate-limit using the sms_codes rows as the ledger.
  // On 429 we always return a `retryAfter` (whole seconds, ≥ 1) so the client
  // can show an accurate "请 N 秒后再试" countdown instead of a generic failure.
  const { count, lastSentAt } = await getRecentSmsActivity(phone, HOUR_MS);

  if (lastSentAt) {
    const elapsed = Date.now() - new Date(lastSentAt).getTime();
    if (elapsed < COOLDOWN_MS) {
      const retryAfter = Math.max(1, Math.ceil((COOLDOWN_MS - elapsed) / 1000));
      return NextResponse.json(
        { error: `验证码已发送，请 ${retryAfter} 秒后再试`, retryAfter },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }
  }
  if (count >= MAX_PER_HOUR) {
    const retryAfter = 3600;
    return NextResponse.json(
      { error: "操作过于频繁，请 1 小时后再试", retryAfter },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const code = generateCode();

  // Store the hash first; if storage fails we never send a code we can't verify.
  const stored = await insertSmsCode(phone, hashCode(phone, code));
  if (!stored) {
    return NextResponse.json(
      { error: "验证码发送失败，请稍后再试" },
      { status: 500 },
    );
  }

  // Dev bypass: SMS_DEV_LOG=true → skip the real Aliyun send (e.g. 运营商报备
  // pending) and log the code so local testing can complete the OTP flow.
  // Remove the env to switch back to real SMS once the signature is filed.
  if (process.env.SMS_DEV_LOG === "true") {
    console.log(`[sms][DEV] 验证码 for ${phone}: ${code}`);
    return NextResponse.json({ ok: true, dev: true, message: "验证码已发送", cooldown: COOLDOWN_SEC });
  }

  const sent = await sendSmsCode(phone, code);
  if (!sent) {
    // Dev fallback: when Aliyun SMS isn't configured (no creds), don't fail —
    // log the plaintext code server-side so local testing can complete the OTP
    // flow. Production (creds present + send genuinely failed) still errors.
    if (!process.env.ALIYUN_SMS_ACCESS_KEY_ID) {
      console.log(`[sms][DEV] 验证码 for ${phone}: ${code}`);
      return NextResponse.json({ ok: true, dev: true, message: "验证码已发送", cooldown: COOLDOWN_SEC });
    }
    return NextResponse.json(
      { error: "验证码发送失败，请稍后再试" },
      { status: 500 },
    );
  }

  // `cooldown` is the server's authoritative per-phone window — the client
  // starts its "重新获取(Ns)" countdown from this so a second click lands after
  // the rate-limit window, not before it (which is what produced the rapid
  // 429 → 429 → 200 spam the user perceived as random failure).
  return NextResponse.json({ ok: true, message: "验证码已发送", cooldown: COOLDOWN_SEC });
}
