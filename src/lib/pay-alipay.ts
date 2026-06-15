// 支付宝当面付封装（alipay.trade.precreate / query / 回调验签）
//
// 官方 SDK：alipay-sdk v4（github.com/alipay/alipay-sdk-nodejs-all）。
// 同时支持两种密钥模式，由 env 变量是否存在自动选择：
//   · 公钥模式：ALIPAY_PUBLIC_KEY（支付宝公钥串）
//   · 证书模式：ALIPAY_APP_CERT_PATH / ALIPAY_PUBLIC_CERT_PATH / ALIPAY_ROOT_CERT_PATH
// 网关由 ALIPAY_GATEWAY 决定（生产 https://openapi.alipay.com；
//   沙箱 https://openapi-sandbox.dl.alipaydev.com/gateway.do）。
import { readFileSync } from "fs";
import { AlipaySdk, type AlipaySdkConfig } from "alipay-sdk";

export function isPayMock(): boolean {
  return process.env.PAY_MOCK === "true";
}

// env 里私钥用 \n 转义存储，还原成真实换行
function restore(pem: string | undefined): string {
  return (pem || "").replace(/\\n/g, "\n");
}

let _sdk: AlipaySdk | null = null;

// 检测应用私钥是 PKCS#1 还是 PKCS#8（支付宝密钥工具两种都可能产出；
// PKCS#8 armor 套到 PKCS#1 内容上会触发 OpenSSL "DECODER unsupported"）。
// 可用 ALIPAY_KEY_TYPE 显式覆盖。
function detectKeyType(privateKeyB64: string): "PKCS1" | "PKCS8" {
  const override = process.env.ALIPAY_KEY_TYPE;
  if (override === "PKCS1" || override === "PKCS8") return override;
  try {
    const buf = Buffer.from(privateKeyB64.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
    if (buf[0] !== 0x30) return "PKCS8";
    let i = 1;
    i = buf[i] & 0x80 ? i + 1 + (buf[i] & 0x7f) : i + 1; // 跳过外层 SEQUENCE 长度
    // 版本 INTEGER 0：02 01 00，紧跟 0x02(模数 INTEGER)=PKCS1 / 0x30(算法 SEQUENCE)=PKCS8
    if (buf[i] === 0x02 && buf[i + 1] === 0x01 && buf[i + 2] === 0x00) {
      return buf[i + 3] === 0x30 ? "PKCS8" : "PKCS1";
    }
  } catch { /* 解析失败按 PKCS8 */ }
  return "PKCS8";
}

/**
 * 单例 SDK。证书模式优先（三证齐全时）；否则回落公钥模式。
 * PAY_MOCK 时调用方应跳过真实下单，但本函数仍可被构造（只要 env 给了 APP_ID）。
 */
export function alipaySdk(): AlipaySdk {
  if (_sdk) return _sdk;

  const appId = process.env.ALIPAY_APP_ID;
  const privateKey = restore(process.env.ALIPAY_PRIVATE_KEY);
  if (!appId || !privateKey) {
    throw new Error("alipay not configured: missing ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY");
  }

  const gateway = process.env.ALIPAY_GATEWAY || "https://openapi.alipay.com";

  const appCertPath = process.env.ALIPAY_APP_CERT_PATH;
  const publicCertPath = process.env.ALIPAY_PUBLIC_CERT_PATH;
  const rootCertPath = process.env.ALIPAY_ROOT_CERT_PATH;
  const useCertMode = Boolean(appCertPath && publicCertPath && rootCertPath);

  const base: AlipaySdkConfig = {
    appId,
    privateKey,
    signType: "RSA2",
    gateway,
    keyType: detectKeyType(privateKey),
    // 沙箱/代理下首次连接可能 >5s，SDK 默认 5000ms 会超时
    timeout: Number(process.env.ALIPAY_TIMEOUT_MS) || 15000,
  };

  if (useCertMode) {
    // 证书模式：传入三个证书内容（SDK 据此自动校验响应/回调签名）
    _sdk = new AlipaySdk({
      ...base,
      appCertContent: readFileSync(appCertPath as string, "utf-8"),
      alipayPublicCertContent: readFileSync(publicCertPath as string, "utf-8"),
      alipayRootCertContent: readFileSync(rootCertPath as string, "utf-8"),
    });
  } else {
    // 公钥模式：传入支付宝公钥串
    const alipayPublicKey = restore(process.env.ALIPAY_PUBLIC_KEY);
    if (!alipayPublicKey) {
      throw new Error(
        "alipay not configured: provide ALIPAY_PUBLIC_KEY (公钥模式) " +
          "or ALIPAY_APP_CERT_PATH/ALIPAY_PUBLIC_CERT_PATH/ALIPAY_ROOT_CERT_PATH (证书模式)",
      );
    }
    _sdk = new AlipaySdk({ ...base, alipayPublicKey });
  }

  return _sdk;
}

/**
 * 当面付预下单 → 返回 qr_code（二维码内容字符串，如 https://qr.alipay.com/...）。
 * @param outTradeNo 商户订单号（≤32 字符）
 * @param amountYuan 金额「元」字符串，如 "9.90"
 * @param subject    订单标题
 */
export async function aliPrecreate(
  outTradeNo: string,
  amountYuan: string,
  subject: string,
): Promise<string> {
  // notify_url 为 undefined 时不要传——SDK 签名会对每个字段 toString，
  // undefined 会抛 "Cannot convert undefined or null to object"
  const notifyUrl = process.env.ALIPAY_NOTIFY_URL;
  const res = await alipaySdk().exec("alipay.trade.precreate", {
    ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    bizContent: {
      out_trade_no: outTradeNo,
      total_amount: amountYuan,
      subject,
    },
  });
  // SDK 把响应字段转驼峰：qr_code → qrCode
  const r = res as Record<string, unknown>;
  const qr = (r.qrCode || r.qr_code) as string | undefined;
  if (!qr) {
    throw new Error("alipay precreate failed: " + JSON.stringify(res));
  }
  return qr;
}

export interface AliQueryResult {
  // 支付宝交易状态：WAIT_BUYER_PAY | TRADE_SUCCESS | TRADE_FINISHED | TRADE_CLOSED
  tradeStatus: string;
  tradeNo: string | null;
  totalAmountYuan: string | null;
}

/**
 * 主动查单（回调丢失时兜底）。alipay.trade.query。
 * 注意：订单未支付时支付宝返回 code 40004 ACQ.TRADE_NOT_EXIST —— 视为「未支付」而非错误。
 */
export async function aliQuery(outTradeNo: string): Promise<AliQueryResult> {
  const res = await alipaySdk().exec("alipay.trade.query", {
    bizContent: { out_trade_no: outTradeNo },
  });
  const r = res as Record<string, unknown>;
  const code = String(r.code ?? "");
  if (code !== "10000") {
    // 交易不存在 = 还没扫码支付；其余非成功码也按未支付处理（由轮询继续）
    return { tradeStatus: "WAIT_BUYER_PAY", tradeNo: null, totalAmountYuan: null };
  }
  return {
    tradeStatus: String(r.tradeStatus ?? ""),
    tradeNo: (r.tradeNo as string) ?? null,
    totalAmountYuan: (r.totalAmount as string) ?? null,
  };
}

/**
 * 回调验签（RSA2）。params 为回调表单字段对象（含 sign / sign_type）。
 * 返回 true 表示签名合法。证书模式与公钥模式 SDK 内部均通过 checkNotifySign 处理。
 */
export function aliVerifyNotify(params: Record<string, string>): boolean {
  try {
    return alipaySdk().checkNotifySign(params);
  } catch {
    return false;
  }
}
