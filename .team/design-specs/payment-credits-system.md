# 支付 + 算力充值系统 — 详细设计（微信支付 Native + 支付宝当面付）

> 状态：设计稿（实现就绪 / implementation-ready）
> 作者：api-dev（research + spec）
> 日期：2026-06-12
> 适用：Next.js App Router · React 19 · TypeScript · Supabase

## 0. 一句话目标

> 接入微信支付和支付宝支付。**用户发起订单请求 → 即时生成对应的付款二维码 → 用户扫码完成支付 → 算力（compute credits）实时到账。**

把现在只是 UI 标签的「算力」(5算力/10算力/30算力) 升级成**真实可扣减、可充值的余额**。本系统只负责「充值（top-up）」——把人民币换成算力余额；扣减由后续 AI 工具消费时实现（本文末尾给出 ledger 设计，使扣减可直接复用）。

---

## 0.5 ⚠️ 与现有代码的对账（实现前必读 — 2026-06-12 核实）

本设计要**扩展现有骨架，不要另起 `/api/pay/*`**。仓库里已有未跟踪的 WIP：

- **中间件是 `src/proxy.ts`（不是 `middleware.ts`）** — Next.js 16 改名。导出 `proxy(req)` + `config.matcher`，用 **allow-list 制**：只有命中 `PROTECTED_PREFIXES` 的路径才校验 `szyqai_auth`，其余一律放行。当前数组已含 **`/api/payment/create`**。
  - 推论：**回调路由天然公开** —— 不在 `PROTECTED_PREFIXES` 里的路径默认 public，所以 `/api/payment/notify/*` 无需任何白名单改动即公开（靠验签保护）。本文 §6 的 `PUBLIC_PATHS` 机制**不适用**，删掉即可。
  - 需补：把 **`/api/payment/status`** 加进 `PROTECTED_PREFIXES`（登录用户轮询自己的订单）。`create` 已在内。
- **路由前缀统一用 `/api/payment/*`（不是 `/api/pay/*`）**。已存在骨架（mock，未跟踪）：
  - `src/app/api/payment/create/route.ts` — 现在校验 `planId∈{basic,pro,enterprise}` + `PLAN_PRICES{1980,4980,9980}`，调 `@/lib/orders` 的 `createOrder`，返回 `qrCodeUrl: null`（**未接真实渠道**）。
  - `src/app/api/payment/status/route.ts` — 调 `getOrder`。
  - `src/app/api/payment/fulfill/route.ts` — webhook 占位，`PAYMENT_WEBHOOK_SECRET` 简单校验 → `markOrderPaid`（**非真实验签**）。
  - 数据访问在 **`src/lib/orders.ts`**（不是本文新建的 `src/lib/credits.ts`）—— 复用/扩展它，新增 `credit_packages`/`credit_ledger`/幂等到账 RPC 与算力余额。
- **落地映射**：本文 `/api/pay/create→/api/payment/create`（改写其 body 为 `{packageId, provider}`，渠道下单返回真实 `qrContent`）；`/api/pay/status→/api/payment/status`（加主动查单兜底到账）；`/api/pay/notify/{wechat,alipay}→/api/payment/notify/{wechat,alipay}`（**新建**，真实验签 + 幂等 RPC）；现有 `fulfill` 保留为「手动/测试到账」或被 notify 取代。
- **算力 vs 套餐**：现有 `basic/pro/enterprise` 价格需补 `credits` 数量映射（本文 §3.2 的 `credit_packages` 即此表；与现有 `PLAN_PRICES` 二选一统一为 DB 表）。

---

## 1. 前置条件 / 阻塞性问题（先读，决定能不能真跑起来）

这套代码可以现在就写好，但**真实收款必须先拿到下面这些资质**。请 Winston 确认并提供：

### 1.1 微信支付（Native 扫码支付）

- **微信支付商户号（mch_id）** — 必须有**企业营业执照**，个人无法开通 Native 支付。
- 商户号需**绑定一个已认证的服务号/公众号 APPID**（或已备案的移动应用 APPID）。Native 支付的 `appid` 用的就是这个绑定的 APPID。
- 网站需要 **ICP 备案**（域名 engintel.ai 若主体在境内收款，备案是硬要求）。
- 在商户平台「API 安全」里：
  - 下载**商户 API 证书**（`apiclient_cert.pem` + `apiclient_key.pem`），拿到**商户证书序列号 serial_no**。
  - 设置 **APIv3 密钥**（32 字节，回调解密用）。
- **需提供给我们的凭据**：`WECHATPAY_APPID`、`WECHATPAY_MCHID`、`WECHATPAY_SERIAL_NO`、商户私钥内容（`apiclient_key.pem`）、`WECHATPAY_APIV3_KEY`。

### 1.2 支付宝（当面付 / 扫码支付，`alipay.trade.precreate`）

- **支付宝商户账号**并**签约「当面付」**产品（需企业资质 + 经营场景说明）。
- 在开放平台创建**网页/移动应用**，拿到 `APP_ID`。
- 配置**应用私钥 / 应用公钥**，并在开放平台换取**支付宝公钥**（普通公钥模式）——或走**证书模式**（appCertPublicKey + alipayCertPublicKey + alipayRootCert）。推荐普通公钥模式起步，足够当面付使用。
- **需提供给我们的凭据**：`ALIPAY_APP_ID`、应用私钥（`ALIPAY_PRIVATE_KEY`）、支付宝公钥（`ALIPAY_PUBLIC_KEY`）。

### 1.3 部署 / 回调可达性（最容易踩的坑）

- **异步回调 `notify_url` 必须是公网 HTTPS 地址。** 微信/支付宝服务器要能主动 POST 到我们。
  - `localhost` / 内网**收不到回调**。本地联调必须用公网部署（Vercel preview / 生产域名）或内网穿透（ngrok / cloudflared tunnel）。
  - 回调路由必须是**公开的**（不能被 `szyqai_auth` cookie 拦），靠**签名验证**来保证安全（见 §6 中间件改动）。
- **Vercel Hobby 函数超时 60s**：支付创建/查询都是轻量调用，无压力；但回调里**禁止做慢操作**（写库 + 一次余额事务即可，5s 内返回 ACK，否则会被重试）。
- **时间同步**：微信 v3 签名校验对时间戳敏感（默认 ±5min），服务器时钟需准确（Vercel 无问题）。

> **决策点**：如果暂时拿不到商户号，可以先用 **`PAY_MOCK=true` 模拟模式**（见 §8）把全链路 UI + 数据库 + 到账逻辑跑通，等资质到位再切真实渠道。强烈建议先做 mock 跑通幂等到账，再接真渠道。

---

## 2. 整体流程

```
┌─────────┐   1. POST /api/pay/create        ┌──────────────────┐
│ 前端     │  { packageId, provider }   ───▶  │ /api/pay/create  │
│ 充值面板 │                                   │  - 校验登录(userId)│
│          │                                   │  - 读 credit_pkg │
│          │                                   │  - 建 order(pending)
│          │                                   │  - 调渠道下单     │
│          │  ◀───  { orderId, qrContent } ─── │   微信:native     │
│          │                                   │   支付宝:precreate │
│          │                                   └──────────────────┘
│  渲染QR  │
│  轮询    │   2. GET /api/pay/status?orderId  ┌──────────────────┐
│  ───────▶│                            ───▶   │ /api/pay/status  │
│          │  ◀── {status:'pending'} ───       │  - 查本地order    │
│          │  ◀── {status:'paid', balance} ──  │  - 若pending,主动 │
│          │                                   │    查渠道(兜底)   │
│  成功页  │                                   │  - 命中则到账     │
└─────────┘                                   └──────────────────┘

         3. 渠道异步回调（与轮询并行，谁先到谁到账，幂等保证只到账一次）
   微信  ──POST──▶ /api/pay/notify/wechat   (验签 → 解密 → 到账 → ACK)
  支付宝 ──POST──▶ /api/pay/notify/alipay   (验签 → 到账 → 回 "success")
```

**到账的「真相来源」有两条腿**：① 渠道异步回调（主路径，最快）；② 前端轮询触发的主动查单（兜底，回调丢失时仍能到账）。两条腿都走同一个**幂等到账函数**，靠唯一约束保证**算力只加一次**。

---

## 3. 数据库设计（Supabase / Postgres）

在 Supabase SQL Editor 手动执行。所有写操作走服务端 `SUPABASE_SERVICE_ROLE_KEY`（已在 `src/lib/supabase.ts` 使用），RLS 不影响。

### 3.1 `users` 增加算力余额列

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS credits BIGINT NOT NULL DEFAULT 0;
-- credits = 当前算力余额（与 credit_ledger 的最新 balance_after 保持一致）
```

> 设计：余额**既存在 `users.credits`（读快）又由 `credit_ledger` 累计（可审计/对账）**。两者在同一事务里更新；ledger 是真相，`users.credits` 是物化缓存。

### 3.2 `credit_packages` 充值套餐（价格 → 算力）

```sql
CREATE TABLE IF NOT EXISTS credit_packages (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name        VARCHAR(50) NOT NULL,         -- 例: "入门包"
  price_fen   INTEGER NOT NULL CHECK (price_fen > 0),  -- 价格，单位「分」
  credits     BIGINT  NOT NULL CHECK (credits > 0),    -- 到账算力
  bonus       BIGINT  NOT NULL DEFAULT 0,   -- 赠送算力（可选活动）
  sort        INTEGER NOT NULL DEFAULT 0,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- 种子数据（示例，按业务定价调整）
INSERT INTO credit_packages (name, price_fen, credits, bonus, sort) VALUES
  ('体验包', 990,   100,  0,  1),    -- ¥9.9  → 100 算力
  ('标准包', 4900,  600,  50, 2),    -- ¥49   → 600 + 50 算力
  ('专业包', 9900,  1300, 200, 3);   -- ¥99   → 1300 + 200 算力
```

> **关键安全点**：到账算力**永远以 `credit_packages.credits + bonus` 为准**，绝不信任前端传来的 credits/金额（见 §7）。

### 3.3 `orders` 订单

```sql
CREATE TABLE IF NOT EXISTS orders (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  package_id      UUID NOT NULL REFERENCES credit_packages(id),
  provider        VARCHAR(10) NOT NULL CHECK (provider IN ('wechat','alipay')),
  out_trade_no    VARCHAR(64) UNIQUE NOT NULL,   -- 我们生成的商户订单号（全局唯一）
  amount_fen      INTEGER NOT NULL CHECK (amount_fen > 0), -- 快照下单时金额（分）
  credits         BIGINT  NOT NULL CHECK (credits > 0),    -- 快照应到账算力(含bonus)
  status          VARCHAR(10) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','paid','failed','expired')),
  provider_txn_id VARCHAR(64),                   -- 微信 transaction_id / 支付宝 trade_no
  qr_content      TEXT,                           -- code_url / qr_code（便于重渲染）
  expires_at      TIMESTAMPTZ NOT NULL,           -- 二维码/订单过期时间
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  paid_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
-- 渠道交易号唯一：同一笔渠道支付只能对应一个订单到账一次
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_provider_txn
  ON orders(provider, provider_txn_id) WHERE provider_txn_id IS NOT NULL;
```

`out_trade_no` 生成规则（≤32 字符，仅数字/字母/`_-|*`，满足两个渠道）：
`EG` + yyyyMMddHHmmss + 6位随机 base36 → 例 `EG20260612153012A1B2C3`（22 字符）。

### 3.4 `credit_ledger` 算力流水（不可变，审计 + 幂等）

```sql
CREATE TABLE IF NOT EXISTS credit_ledger (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta          BIGINT NOT NULL,              -- 充值为正；后续消费为负
  balance_after  BIGINT NOT NULL,              -- 本次操作后的余额
  reason         VARCHAR(30) NOT NULL,         -- 'topup' | 'consume' | 'refund' | 'admin'
  order_id       UUID REFERENCES orders(id),   -- 充值时关联订单
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- 幂等核心：同一订单只能产生一条 topup 流水
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_order_topup
  ON credit_ledger(order_id) WHERE reason = 'topup';
```

### 3.5 幂等到账：Postgres 函数（原子事务）

把「校验 → 扣减/加算力 → 写流水 → 改订单」放进一个 RPC，保证原子性，且即便回调与轮询**并发**也只到账一次（靠 ledger 唯一索引）。

```sql
CREATE OR REPLACE FUNCTION credit_order(
  p_order_id      UUID,
  p_provider_txn  TEXT
) RETURNS TABLE (credited BOOLEAN, new_balance BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_order   orders%ROWTYPE;
  v_balance BIGINT;
BEGIN
  -- 行锁，防并发双花
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  -- 已到账（幂等短路）
  IF v_order.status = 'paid' THEN
    SELECT credits INTO v_balance FROM users WHERE id = v_order.user_id;
    RETURN QUERY SELECT FALSE, v_balance;  -- credited=false 表示「本次未重复加」
    RETURN;
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'order_not_payable';   -- failed/expired 不可到账
  END IF;

  -- 加算力（users.credits 物化 + ledger 真相，同一事务）
  UPDATE users SET credits = credits + v_order.credits
    WHERE id = v_order.user_id
    RETURNING credits INTO v_balance;

  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, order_id)
    VALUES (v_order.user_id, v_order.credits, v_balance, 'topup', v_order.id);
    -- 若并发已插入，唯一索引会抛错 → 整个事务回滚，不会重复加

  UPDATE orders
    SET status = 'paid', paid_at = NOW(), provider_txn_id = p_provider_txn
    WHERE id = v_order.id;

  RETURN QUERY SELECT TRUE, v_balance;
END;
$$;
```

> 到账逻辑只调用 `supabase.rpc('credit_order', { p_order_id, p_provider_txn })`。回调和轮询都调它；唯一索引 + 行锁 = 严格只到账一次。

---

## 4. 渠道 SDK 与封装（`src/lib`）

### 4.1 推荐库

| 渠道 | 库 | 版本 | 说明 |
|------|----|------|------|
| 微信支付 v3 | `wechatpay-node-v3` | 2.2.1 | 社区主流 TS 库（repo: klover2/wechatpay-node-v3-ts）。内置 v3 签名、`transactions_native`、`verifySign`、`decipher_gcm` |
| 支付宝 | `alipay-sdk`（官方 `alipay/alipay-sdk-nodejs-all`）| v4 | 官方 SDK。v4 支持 `curl('POST','/v3/...')` 走新版 OpenAPI，也支持 `exec('alipay.trade.precreate')` 走经典网关；含 `checkNotifySign` 验签 |
| 二维码渲染 | `qrcode`（前端）或直接用 code_url/qr_code | — | 渠道返回的是「内容字符串」，需前端生成二维码图片 |

> 安装：`npm i wechatpay-node-v3 alipay-sdk qrcode`

### 4.2 `src/lib/pay-wechat.ts`（微信封装）

```ts
import WxPay from 'wechatpay-node-v3';

let _client: WxPay | null = null;
export function wxPay(): WxPay {
  if (_client) return _client;
  _client = new WxPay({
    appid: process.env.WECHATPAY_APPID!,
    mchid: process.env.WECHATPAY_MCHID!,
    // 商户私钥（apiclient_key.pem 内容，env 里用 \n 转义后还原）
    privateKey: Buffer.from(process.env.WECHATPAY_PRIVATE_KEY!.replace(/\\n/g, '\n')),
    // publicKey: 证书模式需要 apiclient_cert.pem；公钥模式可传商户证书内容
    publicKey: Buffer.from((process.env.WECHATPAY_PUBLIC_KEY || '').replace(/\\n/g, '\n')),
    key: process.env.WECHATPAY_APIV3_KEY!,   // APIv3 密钥，回调解密用
    serial_no: process.env.WECHATPAY_SERIAL_NO!,
  });
  return _client;
}

// 下单 → 返回 code_url
export async function wxNative(params: {
  description: string; out_trade_no: string; amount_fen: number;
}): Promise<string> {
  const res = await wxPay().transactions_native({
    appid: process.env.WECHATPAY_APPID!,
    mchid: process.env.WECHATPAY_MCHID!,
    description: params.description,
    out_trade_no: params.out_trade_no,
    notify_url: process.env.WECHATPAY_NOTIFY_URL!,
    amount: { total: params.amount_fen, currency: 'CNY' },
  });
  // res.code_url 形如 weixin://wxpay/bizpayurl?pr=xxxxx
  if (!('code_url' in res) || !res.code_url) throw new Error('wx native failed: ' + JSON.stringify(res));
  return res.code_url as string;
}
```

**官方接口事实（2026 已核实）**
- 端点：`POST https://api.mch.weixin.qq.com/v3/pay/transactions/native`
- 必填：`appid` / `mchid` / `description` / `out_trade_no`（6–32 字符，商户号下唯一）/ `notify_url` / `amount.total`（**单位「分」整型，>0**）/ `amount.currency`（固定 `CNY`）
- 响应：`code_url`（用于生成支付二维码，**有效期 2 小时**）
- 鉴权：请求头 `Authorization: WECHATPAY2-SHA256-RSA2048 mchid="..",nonce_str="..",timestamp="..",serial_no="..",signature=".."`，签名串 = `HTTP方法\nURL路径\n时间戳\n随机串\n请求体\n` 用商户私钥 RSA2048-SHA256 签名（库已封装）。

### 4.3 `src/lib/pay-alipay.ts`（支付宝封装）

```ts
import { AlipaySdk } from 'alipay-sdk';

let _sdk: AlipaySdk | null = null;
export function alipay(): AlipaySdk {
  if (_sdk) return _sdk;
  _sdk = new AlipaySdk({
    appId: process.env.ALIPAY_APP_ID!,
    privateKey: process.env.ALIPAY_PRIVATE_KEY!.replace(/\\n/g, '\n'),
    alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY!.replace(/\\n/g, '\n'),
    signType: 'RSA2',
    gateway: process.env.ALIPAY_GATEWAY || 'https://openapi.alipay.com',
    keyType: 'PKCS8', // 视密钥格式而定，常见 PKCS8
  });
  return _sdk;
}

// 当面付预下单 → 返回 qr_code（字符串，前端转二维码）
export async function aliPrecreate(params: {
  subject: string; out_trade_no: string; amount_yuan: string;
}): Promise<string> {
  // v4 推荐 curl 走新版 OpenAPI（也可用 exec('alipay.trade.precreate',{bizContent}) 走经典网关）
  const res = await alipay().exec('alipay.trade.precreate', {
    notify_url: process.env.ALIPAY_NOTIFY_URL!,
    bizContent: {
      out_trade_no: params.out_trade_no,
      total_amount: params.amount_yuan,  // 单位「元」字符串，如 "9.90"
      subject: params.subject,
    },
  });
  // res.qr_code 形如 https://qr.alipay.com/xxxxx
  if (!res || !res.qrCode && !res.qr_code) throw new Error('alipay precreate failed: ' + JSON.stringify(res));
  return (res.qrCode || res.qr_code) as string;
}
```

**官方接口事实（2026 已核实）**
- 接口：`alipay.trade.precreate`（当面付/扫码支付，无需买家身份预创建）
- 请求：`out_trade_no` / `total_amount`（**单位「元」字符串**，注意与微信的「分」不同）/ `subject` / `notify_url`
- 响应：`qr_code`（二维码内容串，如 `https://qr.alipay.com/...`）
- 签名：RSA2（SHA256withRSA），SDK `signType:'RSA2'` 自动处理
- v4 提示：`exec()` 走经典网关 v2；`curl('POST','/v3/alipay/trade/precreate',{body})` 走新版 v3 OpenAPI，两者均可拿 `qr_code`。本设计用 `exec` 经典网关（当面付文档与 SDK 示例最齐全）。

### 4.4 金额换算辅助

```ts
// 微信用「分」，支付宝用「元」字符串。统一以 amount_fen 存库。
export const fenToYuan = (fen: number) => (fen / 100).toFixed(2); // 990 -> "9.90"
```

---

## 5. API 路由（`src/app/api/pay/**`）

### 5.1 `POST /api/pay/create` — 发起订单 + 即时生成二维码

**鉴权**：需登录，从 `szyqai_user_id` cookie 取 `userId`（未登录 401）。

**请求**
```json
{ "packageId": "<credit_packages.id>", "provider": "wechat" }   // provider: "wechat" | "alipay"
```

**逻辑**
1. 取 `userId`（cookie）；校验 `provider ∈ {wechat,alipay}`。
2. 服务端查 `credit_packages`（**金额与算力以库为准，忽略前端任何金额**）。`active=false` → 400。
3. 生成 `out_trade_no`；`amount_fen = pkg.price_fen`；`credits = pkg.credits + pkg.bonus`；`expires_at = now + 10min`（短于微信 2h，给用户明确过期）。
4. `INSERT orders(... status='pending')`。
5. 调渠道下单：
   - wechat → `wxNative({ description: pkg.name, out_trade_no, amount_fen })` → `code_url`
   - alipay → `aliPrecreate({ subject: pkg.name, out_trade_no, amount_yuan: fenToYuan(amount_fen) })` → `qr_code`
6. 把渠道返回串写回 `orders.qr_content`。
7. 返回：

```json
{
  "ok": true,
  "orderId": "<orders.id>",
  "provider": "wechat",
  "qrContent": "weixin://wxpay/bizpayurl?pr=xxxx",   // 或 https://qr.alipay.com/xxx
  "amountFen": 990,
  "credits": 100,
  "expiresAt": "2026-06-12T07:40:12Z"
}
```

> 若渠道下单失败：把订单标 `failed` 并返回 502，前端提示重试。

### 5.2 `GET /api/pay/status?orderId=...` — 前端轮询 + 主动查单兜底

**鉴权**：需登录；校验该 order 属于当前 `userId`（防止越权查别人订单）。

**逻辑**
1. 读本地 order。若已 `paid` → 直接返回 `paid` + 当前余额。
2. 若 `pending` 且未过期：**主动向渠道查单**（兜底回调丢失）：
   - wechat：`GET /v3/pay/transactions/out-trade-no/{out_trade_no}?mchid=...`（库方法），`trade_state === 'SUCCESS'` 即已支付，取 `transaction_id`。
   - alipay：`exec('alipay.trade.query',{ bizContent:{ out_trade_no }})`，`trade_status === 'TRADE_SUCCESS'` 即已支付，取 `trade_no`。
   - 命中 → 调 `rpc('credit_order', { p_order_id, p_provider_txn })` 到账（幂等，回调若已到账则短路）。
3. 若 `pending` 且已过期 → 标 `expired`，返回 `expired`。
4. 返回：

```json
{ "status": "paid", "balance": 1300 }   // status: pending | paid | failed | expired
```

> 前端每 ~2s 轮询一次，最多 ~5min（与 expires_at 一致）。

### 5.3 `POST /api/pay/notify/wechat` — 微信异步回调（公开 + 验签 + 幂等）

> ⚠️ 必须在 `middleware.ts` 设为**公开**（不经 `szyqai_auth`），靠**验签**保护。

**逻辑**
1. 读**原始 body 字符串**（验签必须用原文，不能先 JSON.parse 再 stringify）和头部：
   `Wechatpay-Signature` / `Wechatpay-Timestamp` / `Wechatpay-Nonce` / `Wechatpay-Serial`。
2. `pay.verifySign({ signature, body, serial, nonce, timestamp, apiv3_public_key })`（用微信平台证书/公钥验签）。失败 → 返回 401 + `{code:'FAIL'}`。
3. 解析 body → `resource.{ciphertext, associated_data, nonce, algorithm}`（`algorithm` 应为 `AEAD_AES_256_GCM`）。
4. 解密：`const data = pay.decipher_gcm(ciphertext, associated_data, nonce, APIV3_KEY)`。
5. 校验 `data.trade_state === 'SUCCESS'`；按 `data.out_trade_no` 取本地 order。
6. **金额核对**：`data.amount.total === order.amount_fen`，不符 → 记录告警，不到账，返回 200 防重试风暴（人工对账）。
7. `rpc('credit_order', { p_order_id: order.id, p_provider_txn: data.transaction_id })`。
8. 返回 **HTTP 200**，body `{ "code": "SUCCESS" }`（或 204 空体）。失败返回 5XX + `{code:'FAIL'}`，微信会重试。

**回调结构（已核实）**
```json
{
  "id": "...", "create_time": "2026-06-12T15:30:12+08:00",
  "event_type": "TRANSACTION.SUCCESS",
  "resource_type": "encrypt-resource",
  "resource": {
    "original_type": "transaction",
    "algorithm": "AEAD_AES_256_GCM",
    "ciphertext": "....", "associated_data": "transaction", "nonce": "...."
  }
}
```
解密后含：`out_trade_no` / `transaction_id` / `trade_state`(=SUCCESS) / `amount.total` / `amount.payer_total` / `payer.openid` / `success_time`。
AEAD_AES_256_GCM 参数：key=APIv3 密钥(32B)，nonce=12B，associated_data<16B（库已封装，5s 内必须 ACK）。

### 5.4 `POST /api/pay/notify/alipay` — 支付宝异步回调（公开 + 验签 + 幂等）

> ⚠️ 同样必须在 `middleware.ts` 设为**公开**，靠**验签**保护。

**逻辑**
1. 解析 `application/x-www-form-urlencoded` body 为对象 `params`（支付宝回调是表单字段，**不是 JSON**）。
2. **验签**：`alipay().checkNotifySign(params)`（用支付宝公钥 RSA2 验签）。失败 → 返回非 `success` 文本（如 `fail`）。
3. 校验 `params.app_id === ALIPAY_APP_ID` 且 `params.trade_status === 'TRADE_SUCCESS'`（或 `TRADE_FINISHED`）。
4. 按 `params.out_trade_no` 取本地 order；**金额核对**：`params.total_amount === fenToYuan(order.amount_fen)`，不符 → 不到账、告警，但仍回 `success` 防重试。
5. `rpc('credit_order', { p_order_id: order.id, p_provider_txn: params.trade_no })`。
6. **必须返回纯文本字符串 `success`**（小写，无引号、无 JSON）。否则支付宝判定失败并持续重试（最多约 25 小时、多次）。

```ts
// 关键：返回字面量 success，不是 JSON
return new Response('success', { status: 200, headers: { 'Content-Type': 'text/plain' } });
```

### 5.5 `GET /api/user/credits`（可选，便于前端读余额）

返回 `{ credits: users.credits }`，需登录。也可直接在 `/api/user/me` 里附带 credits 字段（推荐复用既有路由，减少重复）。

---

## 6. 中间件改动（`src/middleware.ts`）

回调路由必须**公开**（微信/支付宝服务器无 cookie）。在 middleware 的公开白名单里放行：

```ts
const PUBLIC_PATHS = [
  '/api/pay/notify/wechat',
  '/api/pay/notify/alipay',
];
// 命中白名单 → NextResponse.next()（跳过 szyqai_auth 校验）
```

- `/api/pay/create`、`/api/pay/status` 仍是**受保护**路由（需登录）。
- 安全靠**签名验证**，不靠 cookie——这是渠道回调的标准做法。

> 注：`auth-user-system.md` 倾向「middleware 无需修改」，但**本系统必须新增这两个公开白名单**，这是硬性的（否则回调被重定向到 /login，渠道收不到 ACK）。

---

## 7. 安全与正确性清单

| 项 | 措施 |
|----|------|
| **回调验签** | 每个回调先验签再处理：微信 `verifySign`（平台证书/公钥）、支付宝 `checkNotifySign`（支付宝公钥 RSA2）。验签失败直接拒绝。 |
| **幂等到账** | `credit_ledger` 对 `order_id`(reason=topup) 唯一索引 + `orders` 行锁 + `provider_txn` 唯一索引。回调与轮询并发也只加一次算力。 |
| **金额核对** | 回调里 `amount.total`(微信分) / `total_amount`(支付宝元) 必须等于订单快照金额，不符不到账并告警。 |
| **out_trade_no 唯一** | DB 唯一约束；生成规则含时间戳+随机，且 ≤32 字符满足两渠道。 |
| **不信任前端** | 金额、算力数量**只从 `credit_packages` 服务端读取**；前端只传 `packageId` + `provider`。 |
| **订单过期** | `expires_at`（10min）；轮询查到过期标 `expired`；过期订单 RPC 拒绝到账。 |
| **对账兜底** | 回调可能丢失 → `/api/pay/status` 主动查单到账；可另加定时任务（Vercel Cron）扫 `pending` 且临近过期的订单做最终查单/关单。 |
| **越权防护** | `/api/pay/status` 校验 order.user_id === 当前登录用户。 |
| **私钥安全** | 商户私钥/APIv3 密钥/支付宝私钥只在服务端 env，绝不下发前端；env 里换行用 `\n` 转义。 |
| **回调快速 ACK** | 回调内只做验签+解密+一次 RPC，5s 内返回；慢操作（发邮件等）异步化或省略。 |
| **原始 body** | 微信验签需原始请求体字符串、支付宝需原始表单——路由里读 `await req.text()`，不要被框架提前解析破坏。 |

---

## 8. 环境变量（`.env.local`）

```bash
# ── 微信支付 v3 (Native) ──────────────────────────────
WECHATPAY_APPID=wx_xxxxxxxxxxxx          # 绑定的服务号/应用 APPID
WECHATPAY_MCHID=1900000001               # 商户号
WECHATPAY_SERIAL_NO=xxxxxxxxxxxxxxxx     # 商户证书序列号
WECHATPAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"  # apiclient_key.pem
WECHATPAY_PUBLIC_KEY="-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----"   # apiclient_cert.pem（证书模式）
WECHATPAY_APIV3_KEY=xxxxxxxx32位密钥xxxxxxxx                                          # 回调解密
WECHATPAY_NOTIFY_URL=https://engintel.ai/api/pay/notify/wechat                       # 公网 HTTPS

# ── 支付宝（当面付 precreate） ─────────────────────────
ALIPAY_APP_ID=2021xxxxxxxxxxxx
ALIPAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"     # 应用私钥
ALIPAY_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"        # 支付宝公钥（普通公钥模式）
ALIPAY_GATEWAY=https://openapi.alipay.com                                            # 生产；沙箱用 openapi-sandbox
ALIPAY_NOTIFY_URL=https://engintel.ai/api/pay/notify/alipay                          # 公网 HTTPS

# ── 模拟模式（无商户号时跑通全链路） ───────────────────
PAY_MOCK=false   # =true 时：create 返回假二维码内容；status 第二次轮询即「paid」并走真实到账 RPC
```

> 证书模式下支付宝还需 `ALIPAY_APP_CERT`/`ALIPAY_PUBLIC_CERT`/`ALIPAY_ROOT_CERT`——起步用普通公钥模式即可。

**`PAY_MOCK=true` 行为**：`/api/pay/create` 跳过真实下单，`qr_content` 写一个占位串；`/api/pay/status` 在订单创建 ~5s 后直接调 `credit_order` 到账。这样能在**没有商户号**时验证数据库、幂等、前端 UI、到账动画全链路，再无缝切真实渠道。

---

## 9. 前端流程（充值 / 充值面板）

### 9.1 文件
- `src/components/Pay/TopUpModal.tsx` — 充值弹窗（选套餐 → 选渠道 → 展示二维码 → 轮询 → 成功）
- 在 `UserAvatar` 下拉菜单 / Sidebar 加「充值」入口；在 AI 工具的「算力不足」处也可弹出。
- 算力余额展示：复用 `/api/user/me`（附带 `credits`）。

### 9.2 状态机
```
选套餐(packages) ──选中──▶ 选渠道(微信/支付宝)
        │
        └─点击「立即支付」─▶ POST /api/pay/create
                              ├─ 成功 → 渲染二维码(qrContent) + 开始轮询
                              │         （qrcode 库把 code_url/qr_code 画成二维码图）
                              │   每2s GET /api/pay/status?orderId
                              │      ├─ pending → 继续轮询
                              │      ├─ paid    → 显示「支付成功」+ 新算力余额(balance)，关闭
                              │      └─ expired → 显示「二维码已过期，重新发起」
                              └─ 失败 → 提示重试
```

### 9.3 二维码渲染要点
- 渠道返回的是**内容字符串**（微信 `weixin://...`，支付宝 `https://qr.alipay.com/...`），**不是图片**。
- 用 `qrcode` 在前端把字符串渲染成 `<canvas>`/`<img>`。微信扫码需**微信 App** 扫，支付宝扫码需**支付宝 App** 扫（UI 上分别标注「请用微信/支付宝扫码」）。
- 品牌锁定：弹窗沿用 `#0d0d1a / #111118 / #1a1a2e / #6B4EFF`，Noto Sans SC，无新色。

---

## 10. 实现步骤（按文件顺序）

### Step 1 — 数据库
1. Supabase SQL Editor 执行 §3 全部 SQL：`ALTER users`、`credit_packages`(+种子)、`orders`、`credit_ledger`、`credit_order()` 函数。

### Step 2 — Lib（服务端封装）
2. `src/lib/pay-wechat.ts` — 微信封装（`wxPay()` / `wxNative()` / 查单）。
3. `src/lib/pay-alipay.ts` — 支付宝封装（`alipay()` / `aliPrecreate()` / 查单）。
4. `src/lib/credits.ts` — 订单+到账数据访问：`getPackage()`、`createOrder()`、`getOrder()`、`creditOrder()`(调 `rpc`)、`genOutTradeNo()`、`fenToYuan()`。（优先在既有 `src/lib/supabase.ts` 复用 `getSupabase()`，不重复建 client。）
5. `npm i wechatpay-node-v3 alipay-sdk qrcode`。

### Step 3 — API 路由
6. `src/app/api/pay/create/route.ts` — POST 下单 + 出二维码。
7. `src/app/api/pay/status/route.ts` — GET 轮询 + 主动查单兜底到账。
8. `src/app/api/pay/notify/wechat/route.ts` — POST 微信回调（验签+解密+RPC+`code:SUCCESS`）。
9. `src/app/api/pay/notify/alipay/route.ts` — POST 支付宝回调（验签+RPC+纯文本 `success`）。
10. （可选）在 `/api/user/me` 增加 `credits` 字段，或新建 `src/app/api/user/credits/route.ts`。

### Step 4 — 中间件
11. `src/middleware.ts` — 把两个 notify 路由加入公开白名单（§6）。

### Step 5 — 前端
12. `src/components/Pay/TopUpModal.tsx` — 充值弹窗（套餐→渠道→二维码→轮询→成功）。
13. 在 `UserAvatar` / Sidebar 接入「充值」入口 + 算力余额展示。

### Step 6 — 验证
14. `npx tsc --noEmit` 必须通过。
15. `PAY_MOCK=true` 跑通：下单→二维码→轮询到账→余额+1，且**重复轮询/重复回调余额不再增加**（幂等验证）。
16. 拿到真实商户号后，公网部署（或 tunnel）配好 `notify_url`，用 1 分钱小额做真实闭环 + 退款回归。

---

## 11. 已核实的关键事实速查（2026）

- 微信 Native 下单：`POST https://api.mch.weixin.qq.com/v3/pay/transactions/native` → 返回 `code_url`（有效期 2h），`amount.total` 单位**分**。
- 微信查单：`GET /v3/pay/transactions/out-trade-no/{out_trade_no}?mchid=...`，`trade_state=SUCCESS`。
- 微信回调：`resource{algorithm:AEAD_AES_256_GCM, ciphertext, associated_data, nonce}`，APIv3 密钥解密；ACK 回 `{code:"SUCCESS"}` / HTTP 200~204。
- 微信库：`wechatpay-node-v3@2.2.1`，方法 `transactions_native`、`verifySign`、`decipher_gcm`。
- 支付宝：`alipay.trade.precreate` → `qr_code`（`https://qr.alipay.com/...`），`total_amount` 单位**元**字符串。
- 支付宝查单：`alipay.trade.query`，`trade_status=TRADE_SUCCESS`。
- 支付宝回调：表单字段，RSA2 验签（`checkNotifySign`），**必须回纯文本 `success`**。
- 支付宝库：官方 `alipay-sdk`(v4)，`exec('alipay.trade.precreate',{bizContent})` 或 `curl('POST','/v3/...')`，`checkNotifySign` 验签。

### 来源
- WeChat Pay 商户文档 — Native 下单：https://pay.weixin.qq.com/doc/v3/merchant/4012791877
- WeChat Pay 商户文档 — 支付通知：https://pay.weixin.qq.com/doc/v3/merchant/4012791861
- WeChat Pay 商户文档 — 商户订单号查询：https://pay.weixin.qq.com/doc/v3/merchant/4012791900
- wechatpay-node-v3 (npm 2.2.1 / repo klover2/wechatpay-node-v3-ts)：https://www.npmjs.com/package/wechatpay-node-v3
- Alipay SDK for Node.js（官方）：https://github.com/alipay/alipay-sdk-nodejs-all ・ https://www.npmjs.com/package/alipay-sdk
- Alipay 当面付 precreate（参考）：https://global.alipay.com/docs/ac/3rdpartryqrcode/standard_5
