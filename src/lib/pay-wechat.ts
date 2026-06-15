// 微信支付 v3 — Native 扫码下单 + 主动查单封装（零依赖，用 Node crypto 手签）。
//
// 与支付宝当面付（pay-alipay.ts）并列：下单拿 code_url → 前端渲染二维码 →
// 轮询时主动查单到账（回调 notify 在本机收不到，靠 wxQuery 兜底，和支付宝一致）。
//
// 鉴权用「商户 API 证书」私钥对请求做 RSA-SHA256 签名（v3 规范）：
//   message = METHOD\nURL\ntimestamp\nnonce\nbody\n
//   Authorization: WECHATPAY2-SHA256-RSA2048 mchid=..,nonce_str=..,signature=..,timestamp=..,serial_no=..
//
// 响应走 TLS 信任（与支付宝 query 同），到账金额由 credit_order RPC 二次核对，
// 故 MVP 不做平台证书验签；notify-webhook 的完整验签/解密留作后续（见 .env 清单）。
import { createSign, randomBytes } from "crypto";
import { readFileSync } from "fs";

const WX_API_BASE = "https://api.mch.weixin.qq.com";

export function isPayMock(): boolean {
  return process.env.PAY_MOCK === "true";
}

// env 里私钥用 \n 转义存储，还原成真实换行（同支付宝做法）
function restore(pem: string | undefined): string {
  return (pem || "").replace(/\\n/g, "\n");
}

interface WxConfig {
  appid: string;
  mchid: string;
  privateKey: string;
  serialNo: string;
  notifyUrl: string;
}

// 私钥来源：优先 WECHAT_PAY_PRIVATE_KEY_PATH（本机指向 apiclient_key.pem 文件，
// 私钥不落 .env），否则用内联 WECHAT_PAY_PRIVATE_KEY（\n 转义，供 Vercel 等无文件系统环境）。
function loadPrivateKey(): string {
  const path = process.env.WECHAT_PAY_PRIVATE_KEY_PATH;
  if (path) {
    try {
      return readFileSync(path, "utf8");
    } catch (e) {
      throw new Error(`failed to read WECHAT_PAY_PRIVATE_KEY_PATH (${path}): ${String(e)}`);
    }
  }
  return restore(process.env.WECHAT_PAY_PRIVATE_KEY);
}

function getConfig(): WxConfig {
  const appid = process.env.WECHAT_PAY_APPID;
  const mchid = process.env.WECHAT_PAY_MCHID;
  const privateKey = loadPrivateKey();
  const serialNo = process.env.WECHAT_PAY_SERIAL_NO;
  // 微信 Native 下单强制要求 notify_url（即使本机收不到，也必须是合法 https）。
  const notifyUrl = process.env.WECHAT_PAY_NOTIFY_URL;
  if (!appid || !mchid || !privateKey || !serialNo || !notifyUrl) {
    throw new Error(
      "wechat pay not configured: missing WECHAT_PAY_APPID / WECHAT_PAY_MCHID / " +
        "WECHAT_PAY_PRIVATE_KEY / WECHAT_PAY_SERIAL_NO / WECHAT_PAY_NOTIFY_URL",
    );
  }
  return { appid, mchid, privateKey, serialNo, notifyUrl };
}

// v3 请求签名 → Authorization 头
function buildAuth(
  cfg: WxConfig,
  method: "GET" | "POST",
  urlPath: string,
  body: string,
): string {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomBytes(16).toString("hex").toUpperCase();
  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`;
  const signature = createSign("RSA-SHA256").update(message).sign(cfg.privateKey, "base64");
  return (
    `WECHATPAY2-SHA256-RSA2048 ` +
    `mchid="${cfg.mchid}",nonce_str="${nonce}",signature="${signature}",` +
    `timestamp="${timestamp}",serial_no="${cfg.serialNo}"`
  );
}

async function wxRequest(
  method: "GET" | "POST",
  urlPath: string,
  bodyObj?: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const cfg = getConfig();
  const body = bodyObj ? JSON.stringify(bodyObj) : "";
  const auth = buildAuth(cfg, method, urlPath, body);
  const res = await fetch(WX_API_BASE + urlPath, {
    method,
    headers: {
      Authorization: auth,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "engintel-wxpay/1.0",
    },
    ...(method === "POST" ? { body } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

/**
 * Native 下单 → 返回 code_url（二维码内容串，weixin://wxpay/bizpayurl?pr=...）。
 * @param outTradeNo 商户订单号
 * @param amountFen  金额（分）— 微信 amount.total 直接用分
 * @param description 商品描述
 */
export async function wxNativeCreate(
  outTradeNo: string,
  amountFen: number,
  description: string,
): Promise<string> {
  const cfg = getConfig();
  const { status, json } = await wxRequest("POST", "/v3/pay/transactions/native", {
    appid: cfg.appid,
    mchid: cfg.mchid,
    description,
    out_trade_no: outTradeNo,
    notify_url: cfg.notifyUrl,
    amount: { total: amountFen, currency: "CNY" },
  });
  const codeUrl = json.code_url as string | undefined;
  if (status !== 200 || !codeUrl) {
    throw new Error("wechat native create failed: " + JSON.stringify(json));
  }
  return codeUrl;
}

export interface WxQueryResult {
  // 微信交易状态：SUCCESS | NOTPAY | CLOSED | REFUND | ... （映射成支付宝同名口径供轮询统一处理）
  tradeStatus: string;
  tradeNo: string | null;
  totalFen: number | null;
}

/**
 * 主动查单（回调丢失时兜底）。GET /v3/pay/transactions/out-trade-no/{no}?mchid=..
 * tradeStatus 统一映射：微信 SUCCESS → TRADE_SUCCESS（与 aliQuery 口径一致，
 * 让 payment/status 的判定逻辑无需区分渠道）。
 */
export async function wxQuery(outTradeNo: string): Promise<WxQueryResult> {
  const cfg = getConfig();
  const urlPath = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}?mchid=${encodeURIComponent(cfg.mchid)}`;
  const { status, json } = await wxRequest("GET", urlPath);
  if (status !== 200) {
    // 订单不存在 / 未支付 → 视为未支付，由轮询继续
    return { tradeStatus: "WAIT_BUYER_PAY", tradeNo: null, totalFen: null };
  }
  const tradeState = String(json.trade_state ?? "");
  const amount = (json.amount as { total?: number } | undefined)?.total ?? null;
  const mapped =
    tradeState === "SUCCESS"
      ? "TRADE_SUCCESS"
      : tradeState === "CLOSED"
        ? "TRADE_CLOSED"
        : "WAIT_BUYER_PAY";
  return {
    tradeStatus: mapped,
    tradeNo: (json.transaction_id as string) ?? null,
    totalFen: amount,
  };
}
