// 邀请好友 (referrals) 数据访问层 + 确定性邀请码编解码。
//
// 复用 src/lib/pg.ts 的 getPool()（self-hosted PG），与 credits.ts 同款 fail-soft 约定：
// 库未配置 / 查询失败 → 返回中性值（null / 空 stats / 不抛），调用方据此降级，不 500。
//
// 邀请码不入库 —— 直接把用户 UUID（16 字节）做 Crockford base32 编码得到稳定、可逆的码：
//   · 确定性：同一 user_id 永远得到同一码（referralCodeFor）。
//   · 可逆：resolveInviter 直接把码解回 UUID，无需扫表（O(1) 定位 inviter）。
//   · 友好：Crockford 字母表去掉易混字符（I L O U），统一大写。
//
// 发放 +100 算力复用 0005 的 refund_credits()（+amount 入账 RPC，按 ref 幂等）—— 不另造发放逻辑。
import { getPool } from "@/lib/pg";
import { refundCredits } from "@/lib/credits";

// 每位用户 / 每位被邀请人发放的算力（产品默认值，可调）。
export const REFERRAL_REWARD = 100;

// Crockford base32 字母表（去掉 I L O U，避免人眼/手输歧义）。
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CROCKFORD_INDEX: Record<string, number> = {};
for (let i = 0; i < CROCKFORD.length; i++) CROCKFORD_INDEX[CROCKFORD[i]] = i;
// 解码归一：Crockford 把 I/L→1、O→0、去连字符；统一大写。
const NORMALIZE: Record<string, string> = { I: "1", L: "1", O: "0" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UUID（16 字节）→ 32 字节序列的字节数组。非法 UUID 返回 null。 */
function uuidToBytes(uuid: string): Uint8Array | null {
  if (!UUID_RE.test(uuid)) return null;
  const hex = uuid.replace(/-/g, "");
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** 16 字节 → 标准带连字符的小写 UUID 字符串。 */
function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * 用户 ID → 稳定邀请码（Crockford base32，大写，无连字符）。
 * 16 字节 → 26 个 base32 字符。非 UUID 形态（理论上不应出现）回退为原值大写。
 */
export function referralCodeFor(userId: string): string {
  const bytes = uuidToBytes(userId);
  if (!bytes) return userId.toUpperCase();
  // 大端逐位累积：把 128 位整数按 5 bit 一组转成 base32。
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(value >>> bits) & 0x1f];
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 0x1f];
  return out;
}

/**
 * 邀请码 → user_id（UUID 小写）。解析失败（空 / 字符非法 / 长度不对）返回 null。
 * 纯解码，不查库 —— 调用方拿到 id 后再 findUserById 确认 inviter 存在。
 */
export function decodeReferralCode(code: string): string | null {
  if (!code) return null;
  const clean = code.trim().toUpperCase().replace(/-/g, "");
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const norm = NORMALIZE[ch] ?? ch;
    const idx = CROCKFORD_INDEX[norm];
    if (idx === undefined) return null; // 非法字符 → 不是本系统的码
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  if (bytes.length !== 16) return null; // 必须正好解出 16 字节（128 位 UUID）
  return bytesToUuid(Uint8Array.from(bytes));
}

export interface ReferralStats {
  invitedCount: number;   // 我成功邀请的好友数
  creditsEarned: number;  // 我从邀请累计获得的算力
}

/**
 * invite 页统计：我邀请的好友数 + 我已得的邀请算力。
 * creditsEarned = 已发放(rewarded=true)的 referral 数 × REFERRAL_REWARD（邀请人侧每单 +100）。
 * fail-soft：库未配置 / 出错 → 全 0（页面显示真实 0，而非崩溃）。
 */
export async function getReferralStats(inviterId: string): Promise<ReferralStats> {
  const pool = getPool();
  if (!pool) return { invitedCount: 0, creditsEarned: 0 };
  try {
    const { rows } = await pool.query(
      `SELECT
         COUNT(*)::int AS invited,
         COUNT(*) FILTER (WHERE rewarded)::int AS rewarded
       FROM referrals WHERE inviter_id = $1`,
      [inviterId],
    );
    const invited = Number((rows[0] as { invited?: unknown })?.invited ?? 0);
    const rewarded = Number((rows[0] as { rewarded?: unknown })?.rewarded ?? 0);
    return { invitedCount: invited, creditsEarned: rewarded * REFERRAL_REWARD };
  } catch (err) {
    console.error("[referrals] getReferralStats failed:", (err as Error).message);
    return { invitedCount: 0, creditsEarned: 0 };
  }
}

export interface RecordReferralResult {
  recorded: boolean;          // 本次是否新建了 referral（false = 早已存在 / 自邀 / 出错）
  rewarded: boolean;          // 本次是否完成了双方发放
  reason?: "self" | "duplicate" | "inviter_missing" | "db" | "ok";
}

/**
 * 记录一次邀请并发放双方各 REFERRAL_REWARD 算力（一次性，强幂等）。
 * 仅应在「被邀请人是本次新注册」时调用（见 /api/sms/verify 接入点）。
 *
 * 幂等 / 防滥用三道闸：
 *   1. inviterId === inviteeId → 自邀，拒绝。
 *   2. referrals.UNIQUE(invitee_id)：同一被邀请人第二次 INSERT 冲突 → recorded=false，不发放。
 *   3. 发放走 refund_credits(..., ref='referral:in:<inviteeId>' / ':out:<inviteeId>')，
 *      ref 唯一 → 即便上层重试也只入账一次。
 *
 * 发放失败不回滚 referral 记录（refundCredits 自身 fail-soft 返回 null）；rewarded 仅在
 * 两侧都成功时置 true，便于人工补发对账。整体 fail-soft：任何异常都不向注册流程抛错。
 */
export async function recordReferralAndReward(
  inviterId: string,
  inviteeId: string,
): Promise<RecordReferralResult> {
  if (!inviterId || !inviteeId || inviterId === inviteeId) {
    return { recorded: false, rewarded: false, reason: "self" };
  }
  const pool = getPool();
  if (!pool) return { recorded: false, rewarded: false, reason: "db" };

  // 1) 记录关系 —— UNIQUE(invitee_id) 保证只成一次。ON CONFLICT DO NOTHING：
  //    被邀请人若已被记过（重复登录 / 并发），rowCount=0 → 不发放。
  let inserted = false;
  try {
    const { rowCount } = await pool.query(
      `INSERT INTO referrals (inviter_id, invitee_id)
       VALUES ($1, $2)
       ON CONFLICT (invitee_id) DO NOTHING`,
      [inviterId, inviteeId],
    );
    inserted = (rowCount ?? 0) > 0;
  } catch (err) {
    console.error("[referrals] insert failed:", (err as Error).message);
    return { recorded: false, rewarded: false, reason: "db" };
  }
  if (!inserted) {
    return { recorded: false, rewarded: false, reason: "duplicate" };
  }

  // 2) 双方各 +100（复用 refund_credits 入账 RPC；ref 唯一 → 幂等）。
  const inviteeBal = await refundCredits(
    inviteeId,
    REFERRAL_REWARD,
    "referral",
    `referral:in:${inviteeId}`,
  );
  const inviterBal = await refundCredits(
    inviterId,
    REFERRAL_REWARD,
    "referral",
    `referral:out:${inviteeId}`,
  );
  const rewarded = inviteeBal !== null && inviterBal !== null;

  // 3) 标记发放完成（仅两侧都成功时）。失败仅记日志，不抛。
  if (rewarded) {
    try {
      await pool.query(`UPDATE referrals SET rewarded = TRUE WHERE invitee_id = $1`, [inviteeId]);
    } catch (err) {
      console.error("[referrals] mark rewarded failed:", (err as Error).message);
    }
  }
  return { recorded: true, rewarded, reason: "ok" };
}
