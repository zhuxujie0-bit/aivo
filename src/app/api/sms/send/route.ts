import { NextRequest, NextResponse } from "next/server";
import { generateCode, hashCode } from "@/lib/otp";
import { sendSmsCode } from "@/lib/sms";
import { insertSmsCode, getRecentSmsActivity } from "@/lib/supabase";

// POST /api/sms/send — send a phone-OTP login code.
// Contract: .team/contracts/sms-accounts.md
// Auth: PUBLIC (a user logging in is not yet authenticated). NOT in proxy.ts
// PROTECTED_PREFIXES. Abuse is bounded by the rate-limit below.

const PHONE_RE = /^1[3-9]\d{9}$/;
const COOLDOWN_MS = 60 * 1000; // ≤ 1 per 60s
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
  const { count, lastSentAt } = await getRecentSmsActivity(phone, HOUR_MS);

  if (lastSentAt) {
    const elapsed = Date.now() - new Date(lastSentAt).getTime();
    if (elapsed < COOLDOWN_MS) {
      const retryAfter = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return NextResponse.json(
        { error: "请求过于频繁，请稍后再试", retryAfter },
        { status: 429 },
      );
    }
  }
  if (count >= MAX_PER_HOUR) {
    return NextResponse.json(
      { error: "请求过于频繁，请稍后再试", retryAfter: 3600 },
      { status: 429 },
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

  const sent = await sendSmsCode(phone, code);
  if (!sent) {
    return NextResponse.json(
      { error: "验证码发送失败，请稍后再试" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
