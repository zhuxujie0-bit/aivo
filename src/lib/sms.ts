import Dysmsapi, { SendSmsRequest } from "@alicloud/dysmsapi20170525";
import { Config } from "@alicloud/openapi-client";

/**
 * Aliyun SMS sender for phone-OTP login.
 *
 * Sends a 6-digit verification code via Aliyun Dysmsapi using the signature +
 * template configured in the environment. The template
 * (SMS_335255107) renders:
 *
 *   【宁波引擎数智人工智能】您的验证码为：${code}，请勿泄露于他人！
 *
 * so the only template variable is `code`.
 *
 * Lazy-init: the Aliyun client is built on first use, never at module load /
 * build time, so preview builds don't need the secret present (matches the
 * lazy-init pattern used for the OpenAI clients — see CLAUDE.md).
 *
 * Scope: domestic China numbers only for now (Aliyun signature is a China
 * mainland 签名). International numbers are rejected upstream by the
 * /^1[3-9]\d{9}$/ validator before this is ever called.
 *
 * Errors are logged server-side only; callers surface a generic failure to the
 * client so we never leak Aliyun error codes / account details.
 */

let cachedClient: Dysmsapi | null = null;

function getClient(): Dysmsapi | null {
  if (cachedClient) return cachedClient;

  const accessKeyId = process.env.ALIYUN_SMS_ACCESS_KEY_ID;
  const accessKeySecret = process.env.ALIYUN_SMS_ACCESS_KEY_SECRET;
  if (!accessKeyId || !accessKeySecret) {
    console.error("[sms] missing ALIYUN_SMS_ACCESS_KEY_ID / ALIYUN_SMS_ACCESS_KEY_SECRET");
    return null;
  }

  const config = new Config({ accessKeyId, accessKeySecret });
  // Aliyun Dysmsapi central endpoint. The region id is supplied separately;
  // the service is reachable through the global endpoint for cn-hangzhou.
  config.endpoint = "dysmsapi.aliyuncs.com";
  config.regionId = process.env.ALIYUN_SMS_REGION || "cn-hangzhou";
  // SDK 默认 connect/read 超时仅 3s/6s — 本机代理下首次连接易超时（RequestTimeoutError）。
  // 调大到 15s（可用 ALIYUN_SMS_TIMEOUT_MS 覆盖）。
  config.connectTimeout = Number(process.env.ALIYUN_SMS_TIMEOUT_MS) || 15000;
  config.readTimeout = Number(process.env.ALIYUN_SMS_TIMEOUT_MS) || 15000;

  cachedClient = new Dysmsapi(config);
  return cachedClient;
}

/**
 * Send a verification code to a (validated, domestic) Chinese mobile number.
 * Returns true on Aliyun acceptance (body.code === "OK"), false otherwise.
 * Never throws — the route translates the boolean into a generic HTTP response.
 */
export async function sendSmsCode(phone: string, code: string): Promise<boolean> {
  const client = getClient();
  if (!client) return false;

  const signName = process.env.ALIYUN_SMS_SIGN_NAME;
  const templateCode = process.env.ALIYUN_SMS_TEMPLATE_CODE;
  if (!signName || !templateCode) {
    console.error("[sms] missing ALIYUN_SMS_SIGN_NAME / ALIYUN_SMS_TEMPLATE_CODE");
    return false;
  }

  const request = new SendSmsRequest({
    phoneNumbers: phone,
    signName,
    templateCode,
    // TemplateParam MUST be a JSON string, not an object — passing an object
    // is the classic Aliyun silent-failure trap.
    templateParam: JSON.stringify({ code }),
  });

  // A *thrown* error means a transient/network failure (timeout, DNS, socket
  // reset) — the request never reached Aliyun's business logic, so a single
  // immediate retry is safe (no duplicate SMS). A returned non-OK body.code
  // (isv.BUSINESS_LIMIT_CONTROL, isv.MOBILE_NUMBER_ILLEGAL, quota, …) is a
  // definitive business answer and is NOT retried — retrying would just burn
  // quota and possibly double-bill.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await client.sendSms(request);
      const resultCode = res?.body?.code;
      if (resultCode === "OK") return true;
      console.error(
        `[sms] Aliyun SendSms returned non-OK: code=${resultCode} message=${res?.body?.message}`,
      );
      return false; // business-level rejection — do not retry
    } catch (err) {
      const isLast = attempt === 1;
      console.error(
        `[sms] Aliyun SendSms threw (attempt ${attempt + 1}/2)${isLast ? ", giving up" : ", retrying once"}:`,
        String(err),
      );
      if (isLast) return false;
      // brief backoff before the single retry
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return false;
}
