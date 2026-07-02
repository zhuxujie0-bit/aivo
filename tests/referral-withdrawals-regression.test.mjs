import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("migration defines payout profile and withdrawal request tables", async () => {
  const src = await read("supabase/migrations/0015_referral_withdrawals.sql");
  assert.match(src, /CREATE TABLE IF NOT EXISTS user_payout_profiles/i, "must create payout profile table");
  assert.match(src, /CREATE TABLE IF NOT EXISTS referral_withdrawal_requests/i, "must create withdrawal request table");
  assert.match(src, /CREATE TABLE IF NOT EXISTS referral_withdrawal_request_items/i, "must create exact allocation records for custom withdrawals");
  assert.match(src, /amount_fen INTEGER NOT NULL/i, "withdrawal requests must store amount_fen");
  assert.match(src, /withdrawal_request_id UUID/i, "commissions must be linkable to the withdrawal request that locked them");
  assert.match(src, /ADD COLUMN IF NOT EXISTS admin_note/i, "migration must backfill admin_note onto existing withdrawal tables");
  assert.match(src, /ADD COLUMN IF NOT EXISTS processed_at/i, "migration must backfill processed_at onto existing withdrawal tables");
});

test("user profile API exposes cash wallet summary and payout profile", async () => {
  const src = await read("src/app/api/user/me/route.ts");
  assert.match(src, /cashPendingFen/, "user profile must include pending cash");
  assert.match(src, /cashAvailableFen/, "user profile must include withdrawable cash");
  assert.match(src, /cashTotalFen/, "user profile must include total cash");
  assert.match(src, /payoutProfile/, "user profile must expose saved payout profile");
});

test("credits ledger API includes referral cash and withdrawal request entries", async () => {
  const src = await read("src/app/api/credits/ledger/route.ts");
  assert.match(src, /referral_commissions/, "ledger must read referral commissions");
  assert.match(src, /referral_withdrawal_requests/, "ledger must read withdrawal requests");
  assert.match(src, /referral-cash-pending/, "ledger must surface pending cash entries");
  assert.match(src, /withdrawal-request/, "ledger must surface withdrawal request entries");
});

test("withdrawal backend allocates exact amounts and derives availability from commissions", async () => {
  const src = await read("src/lib/referral-withdrawals.ts");
  assert.match(src, /cashAvailableFen\s*=\s*Math\.max\(0,\s*availableBaseFen\s*-\s*Math\.max\(0,\s*encumberedFen\s*-\s*withdrawnFen\)\)/, "available cash must subtract pending\/paid withdrawals without double-subtracting legacy withdrawn rows");
  assert.match(src, /buildCommissionAllocations/, "withdrawals must build exact per-commission allocations");
  assert.match(src, /INSERT INTO referral_withdrawal_request_items/, "withdrawal creation must persist exact allocation rows");
  assert.match(src, /args\.status === "paid"[\s\S]*SET status = 'withdrawn'[\s\S]*withdrawal_request_id = \$1/, "paying a request must mark linked commissions withdrawn");
  assert.match(src, /status = 'available'[\s\S]*withdrawal_request_id = null/, "rejecting a request must restore the locked commission rows");
});

test("withdrawal request route enforces threshold and availability validation", async () => {
  const src = await read("src/app/api/referrals/withdrawals/route.ts");
  assert.match(src, /createWithdrawalRequest/, "withdraw route must delegate availability validation to the shared service");
  assert.match(src, /MIN_WITHDRAWAL_FEN|10000/, "withdraw route must enforce the ¥100 threshold");
  assert.match(src, /minWithdrawalFen/, "withdraw route must keep the page contract for threshold messaging");
});

test("admin exposes withdrawal queue and actions", async () => {
  const layoutSrc = await read("src/app/admin/layout.tsx");
  assert.match(layoutSrc, /\/admin\/withdrawals/, "admin nav must include withdrawal queue");

  const pageSrc = await read("src/app/admin/withdrawals/page.tsx");
  assert.match(pageSrc, /提现申请|Withdrawal/, "admin withdrawals page must render queue title");
  assert.match(pageSrc, /已打款|mark paid|paid/i, "admin withdrawals page must expose paid action");
  assert.match(pageSrc, /拒绝|rejected|reject/i, "admin withdrawals page must expose reject action");
  assert.match(pageSrc, /待处理金额|待处理总额|待处理笔数/, "admin page should surface accounting summaries");
  assert.match(pageSrc, /复制|copy/i, "admin page should make payout/account fields easy to copy");
  assert.match(pageSrc, /备注|admin note|审核备注/i, "admin page should let accounting leave an action note");
  assert.match(pageSrc, /导出 CSV|CSV 导出|export csv/i, "admin page should expose csv export");
  assert.match(pageSrc, /开始时间|结束时间|最小金额|最大金额/, "admin page should expose accountant filters for time and amount");

  const routeSrc = await read("src/app/api/admin/withdrawals/route.ts");
  assert.match(routeSrc, /listWithdrawalRequests/, "admin withdrawals API must list requests");
  assert.match(routeSrc, /format\s*===\s*["']csv["']|text\/csv|Content-Disposition/i, "admin withdrawals API must support csv export");
  assert.match(routeSrc, /createdFrom|createdTo|minAmountFen|maxAmountFen/, "admin withdrawals API must accept time and amount filters");

  const actionSrc = await read("src/app/api/admin/withdrawals\/\\[id\\]\/route.ts".replace(/\\\[/g, "[").replace(/\\\]/g, "]"));
  assert.match(actionSrc, /paid/, "admin withdrawal action API must handle paid");
  assert.match(actionSrc, /rejected/, "admin withdrawal action API must handle rejected");
  assert.match(actionSrc, /adminNote/, "admin withdrawal action API must accept action notes");
});

test("user center uses popup withdrawal flow with amount field and negligence confirmation", async () => {
  const src = await read("src/app/agent/userCenter/page.tsx");
  assert.match(src, /10000|¥100/, "user center must reflect the ¥100 withdrawal threshold");
  assert.match(src, /amount|金额|提现金额/, "user center must let users enter a withdrawal amount");
  assert.match(src, /损失|责任|double-check|核对/, "user center must show the negligence disclaimer confirmation");
  assert.match(src, /role="dialog"|aria-modal/, "user center should open the withdrawal form in a modal popup");
  assert.match(src, /返佣钱包/, "user center should keep a compact wallet surface before opening the popup");
  assert.match(src, /setInterval|visibilitychange|focus/, "user center should refresh withdrawal status while the page is open");
  assert.match(src, /支付宝 · 待处理|已打款|已拒绝|提现申请/, "user center should surface withdrawal status in the bottom history area");
});
