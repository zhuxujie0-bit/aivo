import EmbeddedPostgres from "embedded-postgres";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";

type SqlClient = ReturnType<EmbeddedPostgres["getPgClient"]>;
type LoadedModules = {
  createOrder: (userId: string, pkg: { id: string; price_fen: number; credits: number }, outTradeNo: string) => Promise<{
    id: string;
    out_trade_no: string;
    amount_fen: number;
    credits: number;
  }>;
  creditOrder: (outTradeNo: string, providerTxn: string, amountFen: number) => Promise<{ credited: boolean; balance: number }>;
  referralCodeFor: (userId: string) => string;
  recordReferral: (inviterId: string, inviteeId: string) => Promise<{ recorded: boolean; rewarded: boolean; reason?: string }>;
  settleReferralForPaidOrder: (outTradeNo: string) => Promise<void>;
  getReferralStats: (inviterId: string) => Promise<{ invitedCount: number; cashTotalFen: number }>;
  referralCashCommissionRate: number;
  referralFriendBonusRate: number;
};

type PackageRow = {
  id: string;
  title: string;
  package_type: "topup" | "plan";
  price_fen: number;
  credits: number;
};

type ScenarioResult = {
  title: string;
  amountFen: number;
  credits: number;
  commissionFen: number;
  friendBonusCredits: number;
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address?.port) resolve(address.port);
        else reject(new Error("failed to allocate a local port"));
      });
    });
  });
}

async function applyMigrations(client: SqlClient): Promise<string[]> {
  const migrationsDir = path.resolve("supabase/migrations");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await client.query(sql);
  }
  return files;
}

async function createUser(client: SqlClient, label: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO users (phone, nickname) VALUES ($1, $2) RETURNING id`,
    [`188${Math.floor(Math.random() * 1_000_000_00).toString().padStart(8, "0")}`, label],
  );
  assert(rows[0]?.id, `failed to create ${label}`);
  return rows[0].id;
}

function fen(n: number): string {
  return `¥${(n / 100).toFixed(2)}`;
}

async function fetchPackage(client: SqlClient, whereSql: string): Promise<PackageRow> {
  const { rows } = await client.query<PackageRow>(
    `SELECT id, title, package_type, price_fen, credits
       FROM credit_packages
      WHERE ${whereSql}
      ORDER BY sort ASC
      LIMIT 1`,
  );
  assert(rows[0], `no package found for ${whereSql}`);
  return rows[0];
}

async function countCommissions(client: SqlClient, inviteeId: string): Promise<number> {
  const { rows } = await client.query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM referral_commissions WHERE invitee_id = $1`,
    [inviteeId],
  );
  return Number(rows[0]?.count ?? 0);
}

async function runPurchaseScenario(
  input: {
    client: SqlClient;
    inviteeId: string;
    pkg: PackageRow;
    expectReward: boolean;
    createOrder: LoadedModules["createOrder"];
    creditOrder: LoadedModules["creditOrder"];
    settleReferralForPaidOrder: LoadedModules["settleReferralForPaidOrder"];
    referralCashCommissionRate: number;
    referralFriendBonusRate: number;
  },
): Promise<ScenarioResult> {
  const outTradeNo = `RF${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const commissionRowsBefore = await countCommissions(input.client, input.inviteeId);
  const order = await input.createOrder(input.inviteeId, input.pkg, outTradeNo);
  assert(order.amount_fen === Number(input.pkg.price_fen), `${input.pkg.title} order amount should snapshot package price`);
  assert(order.credits === Number(input.pkg.credits), `${input.pkg.title} order credits should snapshot package credits`);
  console.log(`[flow] created order ${order.out_trade_no}: ${input.pkg.title} ${fen(order.amount_fen)} / ${order.credits} credits`);

  const credited = await input.creditOrder(order.out_trade_no, `MOCK-${order.out_trade_no}`, order.amount_fen);
  assert(credited.credited, `${input.pkg.title} should credit the first paid callback`);

  await input.settleReferralForPaidOrder(order.out_trade_no);
  await input.settleReferralForPaidOrder(order.out_trade_no);
  const creditedAgain = await input.creditOrder(order.out_trade_no, `MOCK-${order.out_trade_no}`, order.amount_fen);
  await input.settleReferralForPaidOrder(order.out_trade_no);
  assert(!creditedAgain.credited, `${input.pkg.title} payment callback should be idempotent`);

  const commissionRows = await countCommissions(input.client, input.inviteeId);
  assert(
    commissionRows - commissionRowsBefore === (input.expectReward ? 1 : 0),
    `${input.pkg.title} commission eligibility mismatch`,
  );

  const expectedCommissionFen = input.expectReward
    ? Math.floor(order.amount_fen * input.referralCashCommissionRate)
    : 0;
  const expectedFriendBonusCredits = input.expectReward
    ? Math.floor(order.credits * input.referralFriendBonusRate)
    : 0;
  const expectedInviteeBalance = order.credits + expectedFriendBonusCredits;

  const { rows: balanceRows } = await input.client.query<{ credits: string }>(
    `SELECT credits FROM users WHERE id = $1`,
    [input.inviteeId],
  );
  const { rows: creditedOrderRows } = await input.client.query<{ credited_credits: string }>(
    `SELECT COALESCE(SUM(delta), 0) AS credited_credits
       FROM credit_ledger
      WHERE user_id = $1 AND reason IN ('topup', 'referral-friend-bonus')`,
    [input.inviteeId],
  );
  assert(
    Number(balanceRows[0]?.credits ?? 0) === Number(creditedOrderRows[0]?.credited_credits ?? 0),
    `${input.pkg.title} invitee balance should equal all credited orders and bonuses`,
  );

  const { rows: ledgerRows } = await input.client.query<{
    topup_count: string;
    bonus_count: string;
    bonus_total: string;
  }>(
    `SELECT
        COUNT(*) FILTER (WHERE reason = 'topup') AS topup_count,
        COUNT(*) FILTER (WHERE reason = 'referral-friend-bonus') AS bonus_count,
        COALESCE(SUM(delta) FILTER (WHERE reason = 'referral-friend-bonus'), 0) AS bonus_total
       FROM credit_ledger
      WHERE user_id = $1`,
    [input.inviteeId],
  );
  const ledgerSummary = ledgerRows[0];
  assert(Number(ledgerSummary.topup_count) >= 1, `${input.pkg.title} should create at least one topup ledger row`);
  const totalExpectedBonusCredits = await input.client.query<{ expected_bonus_credits: string }>(
    `SELECT COALESCE(SUM(friend_bonus_credits), 0) AS expected_bonus_credits
       FROM referral_commissions
      WHERE invitee_id = $1`,
    [input.inviteeId],
  );
  assert(
    Number(ledgerSummary.bonus_count) === commissionRows,
    `${input.pkg.title} bonus ledger count should match commission records`,
  );
  assert(
    Number(ledgerSummary.bonus_total) === Number(totalExpectedBonusCredits.rows[0]?.expected_bonus_credits ?? 0),
    `${input.pkg.title} friend bonus total mismatch`,
  );

  return {
    title: input.pkg.title,
    amountFen: order.amount_fen,
    credits: order.credits,
    commissionFen: expectedCommissionFen,
    friendBonusCredits: expectedFriendBonusCredits,
  };
}

async function loadProjectModules(): Promise<LoadedModules> {
  const creditsModule = await import("../src/lib/credits");
  const referralsModule = await import("../src/lib/referrals");
  const credits = (creditsModule.default ?? creditsModule) as Record<string, unknown>;
  const referrals = (referralsModule.default ?? referralsModule) as Record<string, unknown>;

  return {
    createOrder: credits.createOrder as LoadedModules["createOrder"],
    creditOrder: credits.creditOrder as LoadedModules["creditOrder"],
    referralCodeFor: referrals.referralCodeFor as LoadedModules["referralCodeFor"],
    recordReferral: referrals.recordReferral as LoadedModules["recordReferral"],
    settleReferralForPaidOrder: referrals.settleReferralForPaidOrder as LoadedModules["settleReferralForPaidOrder"],
    getReferralStats: referrals.getReferralStats as LoadedModules["getReferralStats"],
    referralCashCommissionRate: Number(referrals.REFERRAL_CASH_COMMISSION_RATE ?? 0.2),
    referralFriendBonusRate: Number(referrals.REFERRAL_FRIEND_BONUS_RATE ?? 0.1),
  };
}

async function main(): Promise<void> {
  const port = await getFreePort();
  const databaseDir = await mkdtemp(path.join(tmpdir(), "engintel-referral-pg-"));
  const databaseUrl = `postgres://postgres:password@127.0.0.1:${port}/postgres`;
  process.env.DATABASE_URL = databaseUrl;

  const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password: "password",
    persistent: false,
    onLog: () => undefined,
    onError: (message) => {
      if (process.env.VERBOSE_REFERRAL_VERIFY) console.error(message);
    },
  });

  let client: SqlClient | null = null;
  try {
    console.log(`[setup] starting embedded PostgreSQL on 127.0.0.1:${port}`);
    await pg.initialise();
    await pg.start();

    client = pg.getPgClient("postgres", "127.0.0.1");
    await client.connect();

    await client.query(`CREATE ROLE engintel`);
    const migrations = await applyMigrations(client);
    console.log(`[setup] applied ${migrations.length} migrations`);

    const {
      createOrder,
      creditOrder,
      referralCodeFor,
      recordReferral,
      settleReferralForPaidOrder,
      getReferralStats,
      referralCashCommissionRate,
      referralFriendBonusRate,
    } = await loadProjectModules();

    const inviterId = await createUser(client, "referral-inviter");
    const inviteCode = referralCodeFor(inviterId);
    console.log(`[flow] inviter=${inviterId} inviteCode=${inviteCode}`);

    const duplicateCheckInviteeId = await createUser(client, "referral-duplicate-check");
    const referralResult = await recordReferral(inviterId, duplicateCheckInviteeId);
    assert(referralResult.recorded, `recordReferral should record once, got ${JSON.stringify(referralResult)}`);
    const duplicateReferralResult = await recordReferral(inviterId, duplicateCheckInviteeId);
    assert(!duplicateReferralResult.recorded && duplicateReferralResult.reason === "duplicate", "recordReferral must be idempotent for the same invitee");

    const personalPlan = await fetchPackage(client, `package_type = 'plan' AND title NOT LIKE '%团队%' AND title NOT LIKE '%企业%' AND title NOT LIKE '%定制%' AND active = TRUE`);
    const enterprisePlan = await fetchPackage(client, `package_type = 'plan' AND title IN ('团队版', '旗舰团队') AND active = TRUE`);
    const topupPackage = await fetchPackage(client, `package_type = 'topup' AND active = TRUE`);
    const { rows: customRows } = await client.query<PackageRow>(
      `INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
       VALUES ('定制企业', 'plan', 999999, 1, 999, TRUE)
       RETURNING id, title, package_type, price_fen, credits`,
    );
    const customEnterprise = customRows[0];
    const createInvitedUser = async (label: string): Promise<string> => {
      const inviteeId = await createUser(client!, label);
      const res = await recordReferral(inviterId, inviteeId);
      assert(res.recorded, `${label} referral should be recorded, got ${JSON.stringify(res)}`);
      return inviteeId;
    };

    const scenarios = [
      await runPurchaseScenario({
        client,
        inviteeId: await createInvitedUser("referral-personal-plan"),
        pkg: personalPlan,
        expectReward: true,
        createOrder,
        creditOrder,
        settleReferralForPaidOrder,
        referralCashCommissionRate,
        referralFriendBonusRate,
      }),
      await runPurchaseScenario({
        client,
        inviteeId: await createInvitedUser("referral-enterprise-plan"),
        pkg: enterprisePlan,
        expectReward: true,
        createOrder,
        creditOrder,
        settleReferralForPaidOrder,
        referralCashCommissionRate,
        referralFriendBonusRate,
      }),
      await runPurchaseScenario({
        client,
        inviteeId: await createInvitedUser("referral-topup-package"),
        pkg: topupPackage,
        expectReward: false,
        createOrder,
        creditOrder,
        settleReferralForPaidOrder,
        referralCashCommissionRate,
        referralFriendBonusRate,
      }),
      await runPurchaseScenario({
        client,
        inviteeId: await createInvitedUser("referral-custom-enterprise"),
        pkg: customEnterprise,
        expectReward: false,
        createOrder,
        creditOrder,
        settleReferralForPaidOrder,
        referralCashCommissionRate,
        referralFriendBonusRate,
      }),
    ];

    const expectedCommissionFen = scenarios.reduce((sum, item) => sum + item.commissionFen, 0);
    const expectedFriendBonusCredits = scenarios.reduce((sum, item) => sum + item.friendBonusCredits, 0);

    const { rows: commissionRows } = await client.query<{
      count: string;
      total_commission_fen: string;
      total_friend_bonus_credits: string;
    }>(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(commission_fen), 0) AS total_commission_fen,
              COALESCE(SUM(friend_bonus_credits), 0) AS total_friend_bonus_credits
         FROM referral_commissions
        WHERE inviter_id = $1`,
      [inviterId],
    );
    const commissionSummary = commissionRows[0];
    assert(Number(commissionSummary.count) === 2, "only personal and enterprise plan purchases should create commission records");
    assert(Number(commissionSummary.total_commission_fen) === expectedCommissionFen, "total commission should equal eligible paid orders only");
    assert(Number(commissionSummary.total_friend_bonus_credits) === expectedFriendBonusCredits, "friend bonus should equal eligible paid orders only");

    const stats = await getReferralStats(inviterId);
    assert(stats.invitedCount === 5, "inviter stats should count every invited user");
    assert(stats.cashTotalFen === expectedCommissionFen, "inviter stats should include 20% cash commission");

    console.log("[result] referral verification passed");
    console.log(
      JSON.stringify(
        {
          scenarios,
          eligibleCommissionRows: Number(commissionSummary.count),
          inviterCommissionFen: expectedCommissionFen,
          inviteeFriendBonusCredits: expectedFriendBonusCredits,
        },
        null,
        2,
      ),
    );
  } finally {
    if (client) await client.end().catch(() => undefined);
    const pgModule = await import("../src/lib/pg").catch(() => null);
    const projectPg = (pgModule ? ((pgModule.default ?? pgModule) as { getPool?: () => { end: () => Promise<void> } | null }) : null);
    await projectPg?.getPool?.()?.end().catch(() => undefined);
    await pg.stop().catch(() => undefined);
    await rm(databaseDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error("[result] referral verification failed");
  console.error(err);
  process.exit(1);
});
