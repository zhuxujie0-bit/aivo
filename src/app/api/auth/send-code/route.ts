import { NextRequest, NextResponse } from "next/server";
import { sendSmsCode, isSmsMock, MOCK_SMS_CODE } from "@/lib/sms";
import { saveSmsCode, getLastSmsCodeTime } from "@/lib/supabase";

/**
 * POST /api/auth/send-code
 *
 * 向指定手机号发送短信验证码。
 * 限制：同一手机号 60 秒内只能请求一次。
 */
export async function POST(req: NextRequest) {
  try {
    const { phone } = await req.json();

    // ── 手机号校验 ───────────────────────────────────────
    if (!phone || typeof phone !== "string") {
      return NextResponse.json({ error: "请输入手机号" }, { status: 400 });
    }

    const trimmed = phone.trim();
    // 中国大陆手机号：1 开头的 11 位数字
    if (!/^1[3-9]\d{9}$/.test(trimmed)) {
      return NextResponse.json({ error: "请输入有效的手机号" }, { status: 400 });
    }

    // ── 频率限制 ─────────────────────────────────────────
    const lastTime = await getLastSmsCodeTime(trimmed);
    if (lastTime) {
      const diff = Date.now() - new Date(lastTime).getTime();
      if (diff < 60_000) {
        const waitSec = Math.ceil((60_000 - diff) / 1000);
        return NextResponse.json(
          { error: `发送太频繁，请 ${waitSec} 秒后重试` },
          { status: 429 },
        );
      }
    }

    // ── 生成验证码 ───────────────────────────────────────
    // mock 模式（显式开关 或 阿里云凭证缺失）固定 888888，否则 6 位随机码。
    const code = isSmsMock()
      ? MOCK_SMS_CODE
      : String(Math.floor(100000 + Math.random() * 900000));

    // ── 发送短信 ─────────────────────────────────────────
    const result = await sendSmsCode(trimmed, code);
    if (!result.success) {
      return NextResponse.json({ error: result.message }, { status: 502 });
    }

    // ── 存入数据库 ───────────────────────────────────────
    await saveSmsCode(trimmed, code);

    return NextResponse.json({ ok: true, message: "验证码已发送" });
  } catch {
    return NextResponse.json({ error: "请求参数有误" }, { status: 400 });
  }
}
