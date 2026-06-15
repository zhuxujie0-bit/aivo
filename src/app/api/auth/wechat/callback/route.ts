import { NextRequest } from "next/server";
import {
  verifyWeChatSignature,
  parseWeChatXml,
} from "@/lib/wechat";
import {
  findUserByOpenid,
  createWeChatUser,
  authorizeScene,
} from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET|POST /api/auth/wechat/callback — the WeChat OA server callback.
// Configured in 公众号后台 → 服务器配置 (URL). NOT called by our frontend.
// Contract: .team/contracts/wechat-oa-login.md
// Auth: PUBLIC (cookie-less server-to-server WeChat request; verified by signature).

function checkSignature(req: NextRequest): boolean {
  const sp = req.nextUrl.searchParams;
  return verifyWeChatSignature(
    process.env.WECHAT_OA_TOKEN ?? "",
    sp.get("signature") ?? "",
    sp.get("timestamp") ?? "",
    sp.get("nonce") ?? "",
  );
}

// GET — one-time URL verification handshake. Echo the raw echostr on a valid
// signature, else 401.
export async function GET(req: NextRequest) {
  if (!checkSignature(req)) {
    return new Response("invalid", { status: 401 });
  }
  const echostr = req.nextUrl.searchParams.get("echostr") ?? "";
  return new Response(echostr);
}

// POST — event/message push. MUST reply "success" within 5s and MUST NOT throw
// to WeChat (a non-200 / timeout triggers up-to-3 retries + a user-facing error).
export async function POST(req: NextRequest) {
  if (!checkSignature(req)) {
    return new Response("invalid", { status: 401 });
  }

  try {
    // Safe mode (安全模式) is not implemented yet. If WeChat sends an encrypted
    // body we cannot read it — skip processing but still ack "success".
    // TODO: 安全模式 AES decrypt (WECHAT_OA_AESKEY)
    const encryptType = req.nextUrl.searchParams.get("encrypt_type");
    if (encryptType === "aes") {
      return new Response("success");
    }

    const xml = await req.text();
    const msg = parseWeChatXml(xml);

    if (
      msg.MsgType === "event" &&
      (msg.Event === "subscribe" || msg.Event === "SCAN")
    ) {
      const ek = String(msg.EventKey ?? "");
      const scene = ek.startsWith("qrscene_") ? ek.slice(8) : ek;
      const openid = String(msg.FromUserName ?? "");

      if (scene.startsWith("login_") && openid) {
        const user =
          (await findUserByOpenid(openid)) ?? (await createWeChatUser(openid));
        if (user) {
          const isNew = !user.phone;
          await authorizeScene(scene, openid, user.id, isNew);
        }
      }
    }
  } catch (err) {
    // Never let WeChat see a failure — log and still ack.
    console.error("[wechat/callback] processing error:", err);
  }

  return new Response("success");
}
