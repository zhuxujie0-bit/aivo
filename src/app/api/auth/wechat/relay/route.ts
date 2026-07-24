import { NextRequest, NextResponse } from "next/server";
import { authorizeWeChatLoginEvent } from "@/lib/supabase";
import {
  type WeChatLoginRelayPayload,
  verifyWeChatLoginRelay,
} from "@/lib/wechat-login-relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.WECHAT_OA_TOKEN ?? "";
  const signature = req.headers.get("x-wechat-relay-signature") ?? "";

  let payload: WeChatLoginRelayPayload;
  try {
    payload = (await req.json()) as WeChatLoginRelayPayload;
  } catch {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  if (
    typeof payload.scene !== "string" ||
    !/^login_[A-Za-z0-9_-]{1,100}$/.test(payload.scene) ||
    typeof payload.openid !== "string" ||
    payload.openid.length < 1 ||
    payload.openid.length > 128 ||
    typeof payload.timestamp !== "number" ||
    !verifyWeChatLoginRelay(payload, signature, secret)
  ) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const authorized = await authorizeWeChatLoginEvent(
    payload.scene,
    payload.openid,
  );
  if (!authorized) {
    return NextResponse.json({ error: "scene not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
