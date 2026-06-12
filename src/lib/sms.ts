import Dysmsapi, * as $Dysmsapi from "@alicloud/dysmsapi20170525";
import * as $OpenApi from "@alicloud/openapi-client";
import * as $Util from "@alicloud/tea-util";

export interface SendSmsResult {
  success: boolean;
  message: string;
}

/** mock 模式下的固定验证码 */
export const MOCK_SMS_CODE = "888888";

/**
 * 是否处于短信 mock（开发降级）模式。
 *
 * 两种情况都视为 mock，此时不调用阿里云、固定码为 888888：
 *   1. 显式开关 `ALIYUN_SMS_MOCK=true`
 *   2. 阿里云凭证缺失（任一必填项为空）—— 本地/未配置环境自动降级
 */
export function isSmsMock(): boolean {
  if (process.env.ALIYUN_SMS_MOCK === "true") return true;
  const accessKeyId = process.env.ALIYUN_ACCESS_KEY_ID;
  const accessKeySecret = process.env.ALIYUN_ACCESS_KEY_SECRET;
  const signName = process.env.SMS_SIGN_NAME;
  const templateCode = process.env.SMS_TEMPLATE_CODE;
  return !accessKeyId || !accessKeySecret || !signName || !templateCode;
}

/**
 * 发送短信验证码到指定手机号。
 *
 * 开发降级：当 `ALIYUN_SMS_MOCK=true` 或阿里云凭证缺失时，固定码为 888888，
 * 仅打印日志、不调用阿里云。
 */
export async function sendSmsCode(
  phone: string,
  code: string,
): Promise<SendSmsResult> {
  // ── 开发降级（显式开关 或 凭证缺失）───────────────────
  if (isSmsMock()) {
    console.log(`[SMS MOCK] 验证码 ${code} → ${phone}`);
    return { success: true, message: "验证码已发送（开发模式）" };
  }

  // ── 环境变量（isSmsMock 已保证此处全部存在）────────────
  const accessKeyId = process.env.ALIYUN_ACCESS_KEY_ID!;
  const accessKeySecret = process.env.ALIYUN_ACCESS_KEY_SECRET!;
  const signName = process.env.SMS_SIGN_NAME!;
  const templateCode = process.env.SMS_TEMPLATE_CODE!;
  const templateVar = process.env.SMS_TEMPLATE_VAR || "code";

  // ── 发送 ───────────────────────────────────────────────
  try {
    const config = new $OpenApi.Config({
      accessKeyId,
      accessKeySecret,
    });
    config.endpoint = "dysmsapi.aliyuncs.com";

    const client = new Dysmsapi(config);
    const req = new $Dysmsapi.SendSmsRequest({
      phoneNumbers: phone,
      signName,
      templateCode,
      templateParam: JSON.stringify({ [templateVar]: code }),
    });

    const resp = await client.sendSmsWithOptions(req, new $Util.RuntimeOptions({}));

    const body = resp.body;
    if (!body) {
      console.error("[SMS ERROR] 空响应体");
      return { success: false, message: "验证码发送失败，请稍后重试" };
    }

    if (body.code === "OK") {
      return { success: true, message: "验证码已发送" };
    }

    console.error("[SMS ERROR]", body.code, body.message);
    return {
      success: false,
      message: body.message || "验证码发送失败，请稍后重试",
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "未知短信服务错误";
    console.error("[SMS EXCEPTION]", msg);
    return { success: false, message: "短信服务异常，请稍后重试" };
  }
}
