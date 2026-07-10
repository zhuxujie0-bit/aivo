# Enterprise Parent-Child Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build enterprise organizations where a `¥12,800` owner can bind 20 child accounts and a manually provisioned `¥29,800` owner can bind 40, while every identity keeps its own single-device session and all members share an auditable enterprise credit pool.

**Architecture:** Add normalized organization, membership, invitation, and enterprise-ledger tables. Resolve an authenticated user's effective credit principal centrally in `credit-guard.ts`, so existing generation routes require no per-route rewrite. Online flagship payment activates an organization atomically in the payment RPC; custom enterprise remains admin-provisioned. SMS verification and WeChat phone binding accept matching invitations after identity verification.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, node-postgres, PostgreSQL PL/pgSQL, Node test runner.

## Global Constraints

- `¥12,800/年` is directly purchasable and permits 20 active child accounts, excluding the owner.
- `¥29,800/年起` remains contact-led and permits 40 active child accounts, excluding the owner.
- Owner and distinct child accounts may be online concurrently; each individual user still has one active device session.
- Enterprise members share one organization credit pool; no fallback to personal credits when the enterprise pool is insufficient.
- A user may belong to only one active enterprise.
- Only the owner may invite, cancel invitations, remove members, or inspect all-member usage.
- Existing personal-account charging and payment behavior must remain unchanged.
- All database writes use parameterized SQL and member-limit checks use transactions with row locks.
- Local verification must refuse an unsafe production database unless `ALLOW_LOCAL_ENTERPRISE_TEST=1` is explicitly set.

---

## File Map

- `supabase/migrations/0021_enterprise_accounts.sql`: tables, constraints, indexes, effective-credit RPCs, flagship package metadata, enterprise-aware payment settlement.
- `src/lib/enterprise-schema.ts`: idempotent runtime schema application.
- `src/instrumentation.node.ts`: apply enterprise schema before background work starts.
- `src/lib/enterprise-accounts.ts`: organization, membership, invitation, provisioning, summaries, and permission checks.
- `src/lib/enterprise-credits.ts`: effective balance, charge/refund, and ledger readers.
- `src/lib/credit-guard.ts`: route all generation charges through the effective enterprise-or-personal principal.
- `src/app/api/user/me/route.ts`: expose the effective enterprise balance in the existing sidebar/profile response.
- `src/app/api/credits/ledger/route.ts`: return the viewer's enterprise usage when membership is active.
- `src/lib/credits.ts`: expose enterprise package metadata and enterprise-aware payment result.
- `src/app/api/sms/verify/route.ts`: accept an invitation after verified SMS login.
- `src/app/api/auth/wechat/bind-phone/route.ts`: accept an invitation after verified phone binding.
- `src/app/api/enterprise/**`: owner/member enterprise APIs.
- `src/app/api/admin/enterprises/**`: manual `¥29,800` provisioning APIs.
- `src/components/Pay/WalletPanel.tsx`: correct `20人以内 / 40人以内` copy and preserve contact CTA.
- `src/app/agent/userCenter/page.tsx`: enterprise summary and navigation entry.
- `src/components/enterprise-account/EnterpriseAccountPanel.tsx`: member/invitation management UI.
- `src/app/admin/enterprises/page.tsx`: admin provisioning and status management.
- `src/app/admin/layout.tsx`: add enterprise admin navigation.
- `scripts/setup-enterprise-accounts.mts`: safe idempotent migration runner.
- `scripts/verify-enterprise-accounts-local.mts`: transactional local integration verification and cleanup.
- `tests/enterprise-*.test.mjs`: source, pure-function, API-contract, and local-script regressions.

---

### Task 1: Enterprise Schema and Safe Setup Script

**Files:**
- Create: `supabase/migrations/0021_enterprise_accounts.sql`
- Create: `src/lib/enterprise-schema.ts`
- Modify: `src/instrumentation.node.ts`
- Create: `scripts/setup-enterprise-accounts.mts`
- Create: `tests/enterprise-schema-regression.test.mjs`

**Interfaces:**
- Produces tables `enterprise_organizations`, `enterprise_members`, `enterprise_invites`, `enterprise_credit_ledger`.
- Produces package columns `enterprise_plan_code TEXT` and `enterprise_member_limit INTEGER`.
- Produces `ensureEnterpriseSchema(): Promise<void>`.

- [ ] **Step 1: Write the failing schema test**

```js
test("enterprise schema fixes plan limits and enforces one active membership", async () => {
  const sql = await read("supabase/migrations/0021_enterprise_accounts.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_organizations/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS enterprise_members/i);
  assert.match(sql, /CREATE UNIQUE INDEX[\s\S]*enterprise_members[\s\S]*user_id/i);
  assert.match(sql, /member_limit IN \(20, 40\)/i);
  assert.match(sql, /enterprise_plan_code = 'flagship_12800'/i);
  assert.match(sql, /enterprise_member_limit = 20/i);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/enterprise-schema-regression.test.mjs`

Expected: FAIL because migration and schema loader do not exist.

- [ ] **Step 3: Add normalized tables and package metadata**

The migration must include these constraints and indexes:

```sql
ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS enterprise_plan_code TEXT;
ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS enterprise_member_limit INTEGER;

CREATE TABLE IF NOT EXISTS enterprise_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  name TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('flagship_12800', 'custom_29800')),
  member_limit INTEGER NOT NULL CHECK (member_limit IN (20, 40)),
  shared_credits BIGINT NOT NULL DEFAULT 0 CHECK (shared_credits >= 0),
  subscription_status TEXT NOT NULL CHECK (subscription_status IN ('pending','active','expired','suspended')),
  subscription_order_id UUID UNIQUE REFERENCES orders(id),
  starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (plan_code = 'flagship_12800' AND member_limit = 20) OR
    (plan_code = 'custom_29800' AND member_limit = 40)
  )
);
```

Use a partial unique index on `enterprise_members(user_id)` for `status='active'`, and a partial unique index on `(organization_id, phone)` for pending invitations.

- [ ] **Step 4: Add an idempotent runtime schema loader**

Implement:

```ts
export async function ensureEnterpriseSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await pool.query(ENTERPRISE_SCHEMA_SQL);
}
```

Call it immediately after `ensureSingleDeviceSessionSchema()` and before `started = true` in `src/instrumentation.node.ts`.

- [ ] **Step 5: Add the safe setup script**

The script must parse `DATABASE_URL`, reject non-local/non-test databases, read `0021_enterprise_accounts.sql`, execute it once, and print table/package verification without secrets:

```ts
const safe = ["localhost", "127.0.0.1"].includes(url.hostname) ||
  /(?:_dev|test)/i.test(url.pathname) ||
  process.env.ALLOW_LOCAL_ENTERPRISE_TEST === "1";
if (!safe) throw new Error("Refusing to migrate a non-test database");
```

- [ ] **Step 6: Verify GREEN**

Run: `node --test tests/enterprise-schema-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0021_enterprise_accounts.sql src/lib/enterprise-schema.ts src/instrumentation.node.ts scripts/setup-enterprise-accounts.mts tests/enterprise-schema-regression.test.mjs
git commit -m "feat(enterprise): add organization schema"
```

---

### Task 2: Organization, Membership, and Invitation Domain Layer

**Files:**
- Create: `src/lib/enterprise-accounts.ts`
- Create: `tests/enterprise-accounts-regression.test.mjs`

**Interfaces:**
- Produces `getEnterpriseContext(userId: string): Promise<EnterpriseContext | null>`.
- Produces `inviteEnterpriseMember(ownerId: string, phone: string): Promise<InviteResult>`.
- Produces `acceptEnterpriseInvite(userId: string, phone: string): Promise<AcceptInviteResult>`.
- Produces `removeEnterpriseMember(ownerId: string, memberId: string): Promise<boolean>`.
- Produces `provisionCustomEnterprise(input: ProvisionEnterpriseInput): Promise<EnterpriseContext>`.

- [ ] **Step 1: Write failing pure-policy and source tests**

```js
test("enterprise plan policy excludes owner from child-account limits", async () => {
  const { enterprisePlanPolicy } = await loadTypeScriptModule("src/lib/enterprise-accounts.ts");
  assert.deepEqual(enterprisePlanPolicy("flagship_12800"), { memberLimit: 20, contactOnly: false });
  assert.deepEqual(enterprisePlanPolicy("custom_29800"), { memberLimit: 40, contactOnly: true });
});
```

Also assert the invitation acceptance SQL contains `FOR UPDATE`, counts only active `role='member'`, and returns a `limit_reached` result before insert.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-accounts-regression.test.mjs`

Expected: FAIL because the domain module does not exist.

- [ ] **Step 3: Implement typed policies and reads**

Define:

```ts
export type EnterprisePlanCode = "flagship_12800" | "custom_29800";
export interface EnterpriseContext {
  organizationId: string;
  ownerUserId: string;
  role: "owner" | "member";
  planCode: EnterprisePlanCode;
  memberLimit: 20 | 40;
  sharedCredits: number;
  subscriptionStatus: "pending" | "active" | "expired" | "suspended";
  startsAt: string;
  expiresAt: string;
}
```

Normalize phone input with the same 11-digit rule as SMS auth.

- [ ] **Step 4: Implement transactional invite acceptance**

Use one checked-out client:

```sql
SELECT * FROM enterprise_organizations WHERE id = $1 FOR UPDATE;
SELECT COUNT(*) FROM enterprise_members
 WHERE organization_id = $1 AND role = 'member' AND status = 'active';
```

Reject membership in another enterprise, insert/reactivate the member, mark the invite accepted, and commit. Roll back on every failure.

- [ ] **Step 5: Implement removal and custom provisioning**

Removal must reject `role='owner'`. Custom provisioning must upsert the owner membership, set `plan_code='custom_29800'`, `member_limit=40`, and use admin-supplied contract credits and dates.

- [ ] **Step 6: Verify GREEN**

Run: `node --test tests/enterprise-accounts-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/enterprise-accounts.ts tests/enterprise-accounts-regression.test.mjs
git commit -m "feat(enterprise): add membership and invitation domain"
```

---

### Task 3: Shared Enterprise Credits and Idempotent Refunds

**Files:**
- Modify: `supabase/migrations/0021_enterprise_accounts.sql`
- Create: `src/lib/enterprise-credits.ts`
- Modify: `src/lib/credit-guard.ts`
- Modify: `src/lib/generation-capture.ts`
- Modify: `src/app/api/agent/run/observe/route.ts`
- Modify: `src/app/api/hotel-promo/generate/route.ts`
- Modify: `src/app/api/user/me/route.ts`
- Modify: `src/app/api/credits/ledger/route.ts`
- Create: `tests/enterprise-credit-regression.test.mjs`

**Interfaces:**
- Produces `chargeEffectiveCredits(userId, amount, reason, ref): Promise<EffectiveCreditCharge>`.
- Produces `refundEffectiveCredits(userId, amount, reason, refundRef, chargeRef): Promise<number | null>`.
- `EffectiveCreditCharge` includes `{ source: "enterprise" | "personal"; organizationId: string | null; balance: number }`.

- [ ] **Step 1: Write failing credit-routing tests**

Assert that `credit-guard.ts` calls `chargeEffectiveCredits`, the three async refund sites call `refundEffectiveCredits`, and SQL uses `FOR UPDATE` plus a unique `ref` in `enterprise_credit_ledger`.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-credit-regression.test.mjs`

Expected: FAIL because effective-credit functions do not exist.

- [ ] **Step 3: Add enterprise consume/refund RPCs**

`consume_effective_credits` must:

1. Find active enterprise membership and active, unexpired organization.
2. If found, lock the organization row, enforce balance, decrement shared credits, and insert an enterprise ledger row with `actor_user_id` and unique `ref`.
3. Otherwise delegate to existing `consume_credits`.
4. Return `source`, `organization_id`, and `new_balance`.

`refund_effective_credits` must resolve the original charge by `charge_ref`; this ensures a refund returns to the same enterprise even if the member was removed after charging.

- [ ] **Step 4: Route central generation charging through the new wrapper**

Replace this call in `chargeForGeneration`:

```ts
balance = await chargeCredits(userId, amount, reason, chargeRef);
```

with:

```ts
const charged = await chargeEffectiveCredits(userId, amount, reason, chargeRef);
balance = charged.balance;
```

The returned `refund()` must call `refundEffectiveCredits` with both `refund:<chargeRef>` and the original `chargeRef`.

- [ ] **Step 5: Update delayed/partial refund sites**

Generation capture, agent observe, and hotel partial refunds must use the effective refund function. Referral bonuses and admin personal adjustments must continue using personal `refundCredits`.

- [ ] **Step 6: Return the effective balance and viewer ledger**

`GET /api/user/me` must keep its existing `credits` field but populate it with the active enterprise balance for enterprise members; add `creditSource: "enterprise" | "personal"`. `GET /api/credits/ledger` must return enterprise rows filtered to `actor_user_id = viewer` for members and may return all-member rows only when the viewer is owner and explicitly requests `scope=organization`.

- [ ] **Step 7: Verify GREEN**

Run: `node --test tests/enterprise-credit-regression.test.mjs tests/ffmpeg-core-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0021_enterprise_accounts.sql src/lib/enterprise-credits.ts src/lib/credit-guard.ts src/lib/generation-capture.ts src/app/api/agent/run/observe/route.ts src/app/api/hotel-promo/generate/route.ts src/app/api/user/me/route.ts src/app/api/credits/ledger/route.ts tests/enterprise-credit-regression.test.mjs
git commit -m "feat(enterprise): share credits across members"
```

---

### Task 4: Flagship Payment Activation

**Files:**
- Modify: `supabase/migrations/0021_enterprise_accounts.sql`
- Modify: `src/lib/credits.ts`
- Modify: `src/app/api/payment/create/route.ts`
- Create: `tests/enterprise-payment-regression.test.mjs`

**Interfaces:**
- Extends `CreditPackage` with `enterprise_plan_code: EnterprisePlanCode | null` and `enterprise_member_limit: number | null`.
- Extends `CreditResult` with `creditSource: "enterprise" | "personal"` and `organizationId: string | null`.

- [ ] **Step 1: Write a failing payment test**

Assert the migration sets `旗舰团队` to `flagship_12800` and 20, does not create a purchasable `定制企业` package, and the payment RPC branches on package metadata rather than display title.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-payment-regression.test.mjs`

Expected: FAIL until the payment RPC and interfaces are extended.

- [ ] **Step 3: Make `credit_order()` enterprise-aware atomically**

For `enterprise_plan_code='flagship_12800'`, the paid-order transaction must:

- Create or renew the organization owned by `orders.user_id`.
- Upsert the owner membership.
- Add order credits to `shared_credits`.
- Insert an `enterprise_credit_ledger` row keyed by the order.
- Mark the order paid.
- Never add those credits to `users.credits`.

Repeated callbacks return `credited=false` without extending twice or duplicating credits.

- [ ] **Step 4: Block contact-only packages at order creation**

Even if an administrator accidentally adds a `custom_29800` package row, `/api/payment/create` must return `409 { error: "contact_required" }` when `enterprise_plan_code === "custom_29800"`.

- [ ] **Step 5: Treat active enterprise members as paid-plan users**

Extend `userHasPaidPlan(userId)` so it returns true when the user has an active membership in an active, unexpired enterprise. This prevents child-account exports from incorrectly receiving the free-tier watermark.

- [ ] **Step 6: Verify GREEN**

Run: `node --test tests/enterprise-payment-regression.test.mjs tests/referral-withdrawals-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0021_enterprise_accounts.sql src/lib/credits.ts src/app/api/payment/create/route.ts tests/enterprise-payment-regression.test.mjs
git commit -m "feat(enterprise): activate flagship plan on payment"
```

---

### Task 5: Invitation Acceptance in SMS and WeChat Flows

**Files:**
- Modify: `src/app/api/sms/verify/route.ts`
- Modify: `src/app/api/auth/wechat/bind-phone/route.ts`
- Create: `tests/enterprise-invite-auth-regression.test.mjs`

**Interfaces:**
- Consumes `acceptEnterpriseInvite(userId, phone)` from Task 2.
- Login remains successful if no invitation exists.
- A database failure while accepting an existing invite returns `503` before issuing a session cookie.

- [ ] **Step 1: Write failing auth-flow tests**

Assert both routes call `acceptEnterpriseInvite` after phone verification/account merge and before `setUserSessionCookies`.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-invite-auth-regression.test.mjs`

Expected: FAIL because neither auth route accepts invitations.

- [ ] **Step 3: Insert invitation acceptance at the verified identity boundary**

SMS route sequence:

```ts
const user = await findOrCreateUserByPhone(phone);
const invite = await acceptEnterpriseInvite(user.id, phone);
if (invite.status === "unavailable") return NextResponse.json(..., { status: 503 });
const sessionId = await startUserSession(user.id, req);
```

WeChat binding must run the same call after merge returns the final kept user ID.

- [ ] **Step 4: Verify GREEN**

Run: `node --test tests/enterprise-invite-auth-regression.test.mjs tests/single-device-login-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/sms/verify/route.ts src/app/api/auth/wechat/bind-phone/route.ts tests/enterprise-invite-auth-regression.test.mjs
git commit -m "feat(enterprise): bind invited members after verification"
```

---

### Task 6: Enterprise and Admin APIs

**Files:**
- Create: `src/app/api/enterprise/route.ts`
- Create: `src/app/api/enterprise/members/route.ts`
- Create: `src/app/api/enterprise/members/[id]/route.ts`
- Create: `src/app/api/enterprise/invites/route.ts`
- Create: `src/app/api/enterprise/invites/[id]/route.ts`
- Create: `src/app/api/enterprise/ledger/route.ts`
- Create: `src/app/api/admin/enterprises/route.ts`
- Create: `src/app/api/admin/enterprises/[id]/route.ts`
- Modify: `src/proxy.ts`
- Create: `tests/enterprise-api-regression.test.mjs`

**Interfaces:**
- User endpoints resolve `resolveActiveUserSession(req)` and ignore client-provided owner IDs.
- Admin endpoints reuse the existing admin-cookie gate in `proxy.ts`.

- [ ] **Step 1: Write failing API-contract tests**

Assert routes exist, user routes call `resolveActiveUserSession`, owner mutations call an owner permission function, member-limit conflicts return 409, and admin routes are under the existing admin gate.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-api-regression.test.mjs`

Expected: FAIL because routes do not exist.

- [ ] **Step 3: Implement user routes**

Use response contracts:

```ts
type EnterpriseSummaryResponse = {
  organization: { id: string; name: string; planCode: string; memberLimit: number; activeMembers: number; sharedCredits: number; expiresAt: string };
  viewerRole: "owner" | "member";
};
```

Return `404` when the user has no enterprise, `403` for non-owner mutations, and `409` for capacity/duplicate-enterprise conflicts.

- [ ] **Step 4: Implement admin provisioning routes**

Validate user ID, name, positive integer credits, and ISO date range. Force `planCode='custom_29800'` and `memberLimit=40` server-side.

- [ ] **Step 5: Protect user enterprise prefixes**

Add `/api/enterprise` to `PROTECTED_PREFIXES`. Admin routes remain covered by `isAdminPath`.

- [ ] **Step 6: Verify GREEN**

Run: `node --test tests/enterprise-api-regression.test.mjs tests/single-device-login-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/enterprise src/app/api/admin/enterprises src/proxy.ts tests/enterprise-api-regression.test.mjs
git commit -m "feat(enterprise): expose member management APIs"
```

---

### Task 7: Pricing Copy and Enterprise Member UI

**Files:**
- Modify: `src/components/Pay/WalletPanel.tsx`
- Create: `src/components/enterprise-account/EnterpriseAccountPanel.tsx`
- Modify: `src/app/agent/userCenter/page.tsx`
- Create: `tests/enterprise-ui-regression.test.mjs`

**Interfaces:**
- UI consumes Task 6 routes only.
- Custom enterprise CTA continues to call the existing contact flow and never calls `/api/payment/create`.

- [ ] **Step 1: Write failing UI tests**

```js
assert.match(wallet, /audience: "20人以内"/);
assert.match(wallet, /audience: "40人以内"/);
assert.match(wallet, /name: "定制企业"[\s\S]*contact: true/);
assert.match(panel, /企业成员管理/);
assert.match(panel, /邀请手机号/);
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-ui-regression.test.mjs`

Expected: FAIL on old copy and missing panel.

- [ ] **Step 3: Correct the package copy**

Set exactly:

```ts
audience: "20人以内"
audience: "40人以内"
```

Keep `旗舰团队.contact=false` and `定制企业.contact=true`.

- [ ] **Step 4: Build the member panel**

The owner view shows enterprise name, plan, expiry, shared balance, `activeMembers / memberLimit`, invitation input/list, member list, usage, and removal confirmation. The member view hides all mutation controls and shows only enterprise summary plus own usage.

- [ ] **Step 5: Add the user-center entry**

Fetch `/api/enterprise`; render no enterprise section for `404`, owner controls for owner, and read-only summary for member.

- [ ] **Step 6: Verify GREEN and responsive rendering**

Run: `node --test tests/enterprise-ui-regression.test.mjs && npx tsc --noEmit`

Then run `npm run dev`, verify `/agent/userCenter` at 1440px and 390px, and confirm the pricing modal copy at both widths.

- [ ] **Step 7: Commit**

```bash
git add src/components/Pay/WalletPanel.tsx src/components/enterprise-account/EnterpriseAccountPanel.tsx src/app/agent/userCenter/page.tsx tests/enterprise-ui-regression.test.mjs
git commit -m "feat(enterprise): add member management UI"
```

---

### Task 8: Admin Provisioning UI

**Files:**
- Create: `src/app/admin/enterprises/page.tsx`
- Modify: `src/app/admin/layout.tsx`
- Create: `tests/enterprise-admin-ui-regression.test.mjs`

**Interfaces:**
- Consumes Task 6 admin APIs.
- Creates only `custom_29800` organizations with 40-child limit.

- [ ] **Step 1: Write failing admin UI tests**

Assert the admin layout links to `/admin/enterprises`, the page posts to `/api/admin/enterprises`, and fields include owner, enterprise name, credits, start, and expiry.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-admin-ui-regression.test.mjs`

Expected: FAIL because page/navigation do not exist.

- [ ] **Step 3: Implement provisioning and status editing**

Use the existing dark admin visual system. Require explicit confirmation before suspension or credit replacement. Display active member count and plan limit in the list.

- [ ] **Step 4: Verify GREEN**

Run: `node --test tests/enterprise-admin-ui-regression.test.mjs && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/admin/enterprises/page.tsx src/app/admin/layout.tsx tests/enterprise-admin-ui-regression.test.mjs
git commit -m "feat(admin): provision custom enterprises"
```

---

### Task 9: Local Integration Verification Script and Final Regression

**Files:**
- Create: `scripts/verify-enterprise-accounts-local.mts`
- Modify: `package.json`
- Create: `tests/enterprise-local-script-regression.test.mjs`

**Interfaces:**
- Produces npm scripts `enterprise:setup` and `enterprise:verify`.
- Verification leaves no test rows after success or failure.

- [ ] **Step 1: Write the failing script-contract test**

Assert `package.json` exposes both commands and the verifier contains tests for 20/40 limits, parent-child sessions, duplicate invites, shared charge/refund, and cleanup in `finally`.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/enterprise-local-script-regression.test.mjs`

Expected: FAIL because verifier and npm scripts do not exist.

- [ ] **Step 3: Implement isolated integration fixtures**

Use a random prefix and transaction-safe cleanup. Create one owner, 41 member users, a flagship organization, and a custom organization. Verify:

```ts
assert.equal(await activeChildCount(flagshipId), 20);
await assert.rejects(() => acceptMember(flagshipId, child21), /limit_reached/);
assert.equal(await activeChildCount(customId), 40);
await assert.rejects(() => acceptMember(customId, child41), /limit_reached/);
```

Create independent active sessions for owner and children and assert replacing child A changes only child A's `active_session_id`.

- [ ] **Step 4: Verify shared-credit concurrency**

Start two concurrent charges whose sum exceeds the pool; exactly one succeeds, balance never becomes negative, a refund restores the same enterprise pool, and duplicate refs do not double-charge.

- [ ] **Step 5: Run local database verification**

Run:

```bash
npm run enterprise:setup
npm run enterprise:verify
```

Expected summary:

```text
PASS flagship child limit: 20
PASS custom child limit: 40
PASS independent parent/child sessions
PASS shared credits and idempotent refund
PASS cleanup
```

- [ ] **Step 6: Run all repository checks**

Run:

```bash
npm test
npx tsc --noEmit
npm run build
git diff --check
```

Expected: all tests pass, typecheck exits 0, production build completes, diff check is clean.

- [ ] **Step 7: Perform local browser acceptance**

Verify:

- Pricing modal shows `20人以内` and `40人以内`.
- Flagship button opens payment; custom button opens contact.
- Owner can invite/remove up to the configured limit.
- Member sees a read-only enterprise summary.
- Opening a second session for the same member replaces only that member's first session.

- [ ] **Step 8: Commit**

```bash
git add scripts/verify-enterprise-accounts-local.mts package.json tests/enterprise-local-script-regression.test.mjs
git commit -m "test(enterprise): verify parent-child accounts locally"
```

---

## Deployment Gate

Do not push this implementation directly to `main`.

1. Push the completed implementation to `dev` only after Task 9 passes locally.
2. Run `enterprise:setup` against the dev database.
3. Test real `¥12,800` mock/controlled payment fulfillment, owner invitation, SMS and WeChat acceptance, three concurrent distinct member sessions, same-member device replacement, enterprise charging, and refund.
4. Provision one `¥29,800` test organization through admin and verify the 40-member policy.
5. Push to `main` only after explicit user approval following dev acceptance.
