# Referral Withdrawal Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the referral withdrawal workflow so repo source, dev deployment, user-center UI, admin payout queue, and database state transitions all match the approved design.

**Architecture:** Reconcile the local source with the newer dev bundle, then make `referral_commissions` the real source of truth for cash state transitions: `pending -> available -> withdrawn`, with admin rejection restoring rows to `available`. Keep the user-facing wallet summary derived from commission rows plus withdrawal requests, and make the user center drive request creation through a saved payout profile plus double-confirmation UI.

**Tech Stack:** Next.js App Router, TypeScript, PostgreSQL, Node test runner, pm2 deploy on dev VPS

---

### Task 1: Lock the Broken Areas With Failing Regression Coverage

**Files:**
- Modify: `tests/referral-withdrawals-regression.test.mjs`
- Test: `tests/referral-withdrawals-regression.test.mjs`

- [ ] **Step 1: Tighten the failing route regression around the intended backend contract**

```js
test("withdrawal request API delegates to availability validation and row locking", async () => {
  const src = await read("src/app/api/referrals/withdrawals/route.ts");
  const libSrc = await read("src/lib/referral-withdrawals.ts");

  assert.match(src, /createWithdrawalRequest/, "route must delegate to withdrawal service");
  assert.match(src, /minWithdrawalFen/, "route must return threshold metadata");
  assert.match(libSrc, /当前没有可提现余额/, "service must reject empty available balance");
  assert.match(libSrc, /满 ¥100\\.00 才可提现/, "service must enforce the ¥100 threshold");
  assert.match(libSrc, /INSERT INTO referral_withdrawal_requests/, "service must create a request row");
  assert.match(libSrc, /UPDATE referral_commissions/, "service must move commission rows into locked state");
});
```

- [ ] **Step 2: Tighten the failing user-center regression to the real UX requirements**

```js
test("user center source contains withdrawal wallet, amount entry, and negligence confirmation", async () => {
  const src = await read("src/app/agent/userCenter/page.tsx");

  assert.match(src, /cashAvailableFen/, "user center must read withdrawable cash");
  assert.match(src, /10000|¥100/, "user center must reflect the ¥100 withdrawal threshold");
  assert.match(src, /amountFen|amount|金额|提现金额/, "user center must let users enter a withdrawal amount");
  assert.match(src, /损失|责任|double-check|核对/, "user center must show the negligence disclaimer confirmation");
  assert.match(src, /referrals\\/withdrawals/, "user center must submit through the withdrawal API");
});
```

- [ ] **Step 3: Run the regression file and confirm it fails for the expected reasons**

Run:

```bash
node --test tests/referral-withdrawals-regression.test.mjs
```

Expected:

```text
not ok ... withdrawal request API delegates to availability validation and row locking
not ok ... user center source contains withdrawal wallet, amount entry, and negligence confirmation
```

- [ ] **Step 4: Commit the tightened tests**

```bash
git add tests/referral-withdrawals-regression.test.mjs
git commit -m "test: lock referral withdrawal workflow expectations"
```

### Task 2: Reconcile User Center Source With the Deployed Dev UI

**Files:**
- Modify: `src/app/agent/userCenter/page.tsx`
- Test: `tests/referral-withdrawals-regression.test.mjs`

- [ ] **Step 1: Replace the outdated local user-center model with the withdrawal-aware profile shape**

```ts
interface PayoutProfile {
  payoutMethod: "alipay" | "bank";
  accountName: string;
  alipayAccount: string;
  bankName: string;
  bankCardNo: string;
}

interface UserProfile {
  id: string;
  phone: string;
  nickname: string;
  avatarUrl: string;
  credits: number;
  createdAt: string;
  cashPendingFen: number;
  cashAvailableFen: number;
  cashTotalFen: number;
  payoutProfile: PayoutProfile | null;
}
```

- [ ] **Step 2: Add the withdrawal wallet card, amount field, and saved payout profile form**

```tsx
const [withdrawAmount, setWithdrawAmount] = useState("");
const [payoutMethod, setPayoutMethod] = useState<"alipay" | "bank">("alipay");
const [accountName, setAccountName] = useState("");
const [alipayAccount, setAlipayAccount] = useState("");
const [bankName, setBankName] = useState("");
const [bankCardNo, setBankCardNo] = useState("");

const canRequestWithdrawal =
  (profile?.cashAvailableFen ?? 0) >= 10_000 && !withdrawing;
```

```tsx
<div>
  <div>当前可提现：{fenToYuan(profile?.cashAvailableFen ?? 0)}</div>
  <input
    value={withdrawAmount}
    onChange={(e) => setWithdrawAmount(e.target.value)}
    placeholder="提现金额"
    inputMode="decimal"
  />
</div>
```

- [ ] **Step 3: Add the double-confirmation popup with negligence disclaimer**

```tsx
{confirmOpen && (
  <div>
    <h3>确认提现信息</h3>
    <p>请再次核对收款账户信息。因账户信息填写错误导致的损失，平台不承担责任。</p>
    <button onClick={() => setConfirmOpen(false)}>返回核对</button>
    <button onClick={submitWithdrawal}>确认提交</button>
  </div>
)}
```

- [ ] **Step 4: Wire save-profile and withdrawal-submit actions to the existing APIs**

```ts
await fetch("/api/user/me", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    nickname: nickname.trim(),
    avatarUrl: selectedAvatar,
    payoutProfile: {
      payoutMethod,
      accountName,
      alipayAccount,
      bankName,
      bankCardNo,
    },
  }),
});
```

```ts
await fetch("/api/referrals/withdrawals", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    amountFen: Math.round(Number(withdrawAmount || "0") * 100),
    payoutMethod,
    accountName,
    alipayAccount,
    bankName,
    bankCardNo,
  }),
});
```

- [ ] **Step 5: Re-run the regression file and confirm the user-center test passes**

Run:

```bash
node --test tests/referral-withdrawals-regression.test.mjs
```

Expected:

```text
ok ... user center source contains withdrawal wallet, amount entry, and negligence confirmation
```

- [ ] **Step 6: Commit the reconciled user-center source**

```bash
git add src/app/agent/userCenter/page.tsx
git commit -m "feat: reconcile user center withdrawal workflow"
```

### Task 3: Make Commission Rows Transition to Locked State Properly

**Files:**
- Modify: `src/lib/referral-withdrawals.ts`
- Modify: `src/app/api/referrals/withdrawals/route.ts`
- Test: `tests/referral-withdrawals-regression.test.mjs`

- [ ] **Step 1: Change withdrawal creation to atomically move selected commission rows to `withdrawn`**

```ts
const { rows: commissionRows } = await client.query(
  `SELECT id, commission_fen
     FROM referral_commissions
    WHERE inviter_id = $1
      AND status = 'available'
    ORDER BY created_at ASC
    FOR UPDATE`,
  [args.userId],
);

let remaining = amountFen;
const picked: string[] = [];
for (const row of commissionRows as Array<{ id: string; commission_fen: number }>) {
  if (remaining <= 0) break;
  picked.push(row.id);
  remaining -= Number(row.commission_fen);
}
if (remaining > 0) {
  await client.query("ROLLBACK");
  return { ok: false, error: "提现金额不能超过可提现余额" };
}
```

```ts
await client.query(
  `UPDATE referral_commissions
      SET status = 'withdrawn',
          withdrawn_at = now(),
          updated_at = now()
    WHERE id = ANY($1::uuid[])`,
  [picked],
);
```

- [ ] **Step 2: Stop subtracting `paid` requests from available balance once commission rows carry the lock**

```ts
const { rows } = await pool.query(
  `SELECT
     COALESCE(SUM(CASE WHEN status = 'pending' AND available_at > now() THEN commission_fen ELSE 0 END), 0)::bigint AS pending_fen,
     COALESCE(SUM(CASE WHEN status = 'available' THEN commission_fen ELSE 0 END), 0)::bigint AS available_fen,
     COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN commission_fen ELSE 0 END), 0)::bigint AS total_fen
   FROM referral_commissions
   WHERE inviter_id = $1`,
  [userId],
);
```

```ts
return {
  cashPendingFen: pendingFen,
  cashAvailableFen: availableFen,
  cashTotalFen: totalFen,
  lockedFen: withdrawnFen,
};
```

- [ ] **Step 3: Keep route-level error handling simple but explicit**

```ts
if (!result.ok) {
  return NextResponse.json(
    { error: result.error, minWithdrawalFen: MIN_WITHDRAWAL_FEN },
    { status: /¥100|100|超过|没有可提现余额/.test(result.error) ? 400 : 500 },
  );
}
```

- [ ] **Step 4: Re-run the regression file and confirm the backend regression passes**

Run:

```bash
node --test tests/referral-withdrawals-regression.test.mjs
```

Expected:

```text
ok ... withdrawal request API delegates to availability validation and row locking
```

- [ ] **Step 5: Commit the commission-locking fix**

```bash
git add src/lib/referral-withdrawals.ts src/app/api/referrals/withdrawals/route.ts
git commit -m "fix: lock referral commission rows on withdrawal request"
```

### Task 4: Restore Funds on Admin Rejection and Finalize Admin Queue Semantics

**Files:**
- Modify: `src/lib/referral-withdrawals.ts`
- Modify: `src/app/api/admin/withdrawals/[id]/route.ts`
- Test: `tests/referral-withdrawals-regression.test.mjs`

- [ ] **Step 1: Make rejection restore commission rows to `available`**

```ts
if (args.status === "rejected") {
  await client.query(
    `UPDATE referral_commissions
        SET status = 'available',
            withdrawn_at = null,
            updated_at = now()
      WHERE inviter_id = $1
        AND status = 'withdrawn'
        AND withdrawn_at IS NOT NULL
        AND created_at <= $2`,
    [current.user_id, current.created_at],
  );
}
```

- [ ] **Step 2: Leave paid requests final and idempotent**

```ts
if (current.status !== "pending") {
  await client.query("ROLLBACK");
  return { ok: true, request: current };
}
```

- [ ] **Step 3: Preserve audit-writing behavior on the admin action route**

```ts
await writeAudit(
  status === "paid" ? "withdrawal-paid" : "withdrawal-rejected",
  "withdrawal",
  id,
  {
    userId: before.user_id,
    amountFen: before.amount_fen,
    payoutMethod: before.payout_method,
    status,
  },
);
```

- [ ] **Step 4: Run the regression file again and confirm all tests pass**

Run:

```bash
node --test tests/referral-withdrawals-regression.test.mjs
```

Expected:

```text
# pass 6
# fail 0
```

- [ ] **Step 5: Commit the admin status-transition fix**

```bash
git add src/lib/referral-withdrawals.ts 'src/app/api/admin/withdrawals/[id]/route.ts'
git commit -m "fix: restore referral cash on withdrawal rejection"
```

### Task 5: Run Local Build, Deploy to Dev, and Verify the Real Screens

**Files:**
- Modify: `src/app/agent/userCenter/page.tsx` (if build fixes required)
- Modify: `.next` build artifacts through normal build output only
- Test: dev deployment at `dev.szyqai.com`

- [ ] **Step 1: Run the relevant local verification commands**

Run:

```bash
node --test tests/referral-withdrawals-regression.test.mjs
npm run build
```

Expected:

```text
all referral-withdrawal regression tests pass
Next build completes successfully
```

- [ ] **Step 2: Build a clean deploy bundle that excludes `.next/cache` and `.next/dev`**

Run:

```bash
rm -rf deploy-bundle
mkdir -p deploy-bundle
rsync -a --delete --exclude 'cache/' --exclude 'dev/' .next/ deploy-bundle/.next/
rsync -a public/ deploy-bundle/public/
cp package.json package-lock.json next.config.ts deploy-bundle/
```

- [ ] **Step 3: Deploy to the dev VPS and reload `engintel-dev`**

Run:

```bash
sshpass -p 'Z~lDhif8hkmhq0D1' rsync -az --delete -e 'ssh -o StrictHostKeyChecking=no' deploy-bundle/ root@217.15.164.253:/opt/engintel-dev/app/
sshpass -p 'Z~lDhif8hkmhq0D1' ssh -o StrictHostKeyChecking=no root@217.15.164.253 "cd /opt/engintel-dev/app && npm ci --omit=dev && pm2 reload engintel-dev --update-env"
```

- [ ] **Step 4: Verify the live endpoints on the VPS**

Run:

```bash
sshpass -p 'Z~lDhif8hkmhq0D1' ssh -o StrictHostKeyChecking=no root@217.15.164.253 "curl -s http://127.0.0.1:3001/api/user/me"
sshpass -p 'Z~lDhif8hkmhq0D1' ssh -o StrictHostKeyChecking=no root@217.15.164.253 "curl -s http://127.0.0.1:3001/api/credits/ledger"
sshpass -p 'Z~lDhif8hkmhq0D1' ssh -o StrictHostKeyChecking=no root@217.15.164.253 "pm2 logs engintel-dev --lines 60 --nostream"
```

Expected:

```text
no internal server errors
wallet fields present in /api/user/me
cash and withdrawal entries present in /api/credits/ledger
```

- [ ] **Step 5: Manual browser QA on dev**

Checklist:

```text
1. Open /agent/userCenter while logged in.
2. Confirm < ¥100 disables withdrawal.
3. Confirm saved payout profile prefills on reload.
4. Confirm amount field appears for both Alipay and bank tabs.
5. Confirm the disclaimer modal appears before final submit.
6. Submit a request and confirm /admin/withdrawals shows it.
7. Reject the request and confirm 可提现余额 returns.
8. Submit another request and mark it 已打款.
```

- [ ] **Step 6: Commit any final reconciliation changes**

```bash
git add src/app/agent/userCenter/page.tsx src/lib/referral-withdrawals.ts src/app/api/referrals/withdrawals/route.ts src/app/api/admin/withdrawals src/app/api/user/me/route.ts src/app/api/credits/ledger/route.ts supabase/migrations/0015_referral_withdrawals.sql tests/referral-withdrawals-regression.test.mjs
git commit -m "feat: finish referral withdrawal admin workflow"
```
