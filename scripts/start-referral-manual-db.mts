import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const PORT = Number(process.env.REFERRAL_MANUAL_DB_PORT || 55432);
const DATABASE_DIR = path.resolve(".codex/referral-manual-db");
const DATABASE_URL = `postgres://postgres:password@127.0.0.1:${PORT}/postgres`;

const INVITER_ID = "11111111-1111-4111-8111-111111111111";
const INVITER_PHONE = "18800000001";
const INVITEE_PHONE = "18800000002";
const INVITER_CODE = "111111";
const INVITEE_CODE = "222222";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidToBytes(uuid: string): Uint8Array | null {
  if (!UUID_RE.test(uuid)) return null;
  const hex = uuid.replace(/-/g, "");
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function referralCodeFor(userId: string): string {
  const bytes = uuidToBytes(userId);
  if (!bytes) return userId.toUpperCase();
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

function hashCode(phone: string, code: string): string {
  const pepper = process.env.SMS_CODE_PEPPER || "";
  return createHash("sha256").update(`${phone}:${code}:${pepper}`).digest("hex");
}

async function applyMigrations(client: ReturnType<EmbeddedPostgres["getPgClient"]>) {
  const migrationsDir = path.resolve("supabase/migrations");
  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  await client.query(`CREATE ROLE engintel`).catch(() => undefined);
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await client.query(sql);
  }

  // Local schema compatibility for the current OTP data layer.
  await client.query(`ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS code_hash TEXT`);
  await client.query(`ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0`);
}

async function seedManualAccounts(client: ReturnType<EmbeddedPostgres["getPgClient"]>) {
  await client.query(
    `DELETE FROM users WHERE phone IN ($1, $2) OR id = $3`,
    [INVITER_PHONE, INVITEE_PHONE, INVITER_ID],
  );

  await client.query(
    `INSERT INTO users (id, phone, nickname, credits)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (id) DO UPDATE
       SET phone = EXCLUDED.phone,
           nickname = EXCLUDED.nickname`,
    [INVITER_ID, INVITER_PHONE, "分销测试-邀请人A"],
  );

  await client.query(`DELETE FROM sms_codes WHERE phone IN ($1, $2)`, [INVITER_PHONE, INVITEE_PHONE]);
  await client.query(
    `INSERT INTO sms_codes (phone, code, code_hash, expires_at, attempts)
     VALUES
       ($1, $2, $3, now() + interval '24 hours', 0),
       ($4, $5, $6, now() + interval '24 hours', 0)`,
    [
      INVITER_PHONE,
      INVITER_CODE,
      hashCode(INVITER_PHONE, INVITER_CODE),
      INVITEE_PHONE,
      INVITEE_CODE,
      hashCode(INVITEE_PHONE, INVITEE_CODE),
    ],
  );

  const inviteCode = referralCodeFor(INVITER_ID);
  const inviteLink = `http://localhost:3000/login?inviteCode=${inviteCode}`;

  console.log("");
  console.log("Referral manual-test DB is ready.");
  console.log(`DATABASE_URL=${DATABASE_URL}`);
  console.log("");
  console.log("Account A / 邀请人");
  console.log(`  phone: ${INVITER_PHONE}`);
  console.log(`  code : ${INVITER_CODE}`);
  console.log(`  inviteCode: ${inviteCode}`);
  console.log(`  inviteLink: ${inviteLink}`);
  console.log("");
  console.log("Account B / 被邀请人（首次用邀请链接登录时创建）");
  console.log(`  phone: ${INVITEE_PHONE}`);
  console.log(`  code : ${INVITEE_CODE}`);
  console.log("");
  console.log("Keep this process running while you test in the browser.");
  console.log("");
}

async function main() {
  process.env.DATABASE_URL = DATABASE_URL;
  await mkdir(path.dirname(DATABASE_DIR), { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: DATABASE_DIR,
    port: PORT,
    user: "postgres",
    password: "password",
    persistent: true,
    onLog: () => undefined,
    onError: (message) => {
      if (process.env.VERBOSE_REFERRAL_DB) console.error(message);
    },
  });

  if (!existsSync(DATABASE_DIR)) {
    await pg.initialise();
  }
  await pg.start();

  const client = pg.getPgClient("postgres", "127.0.0.1");
  await client.connect();
  await applyMigrations(client);
  await seedManualAccounts(client);

  const stop = async () => {
    await client.end().catch(() => undefined);
    await pg.stop().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error("Failed to start referral manual-test DB");
  console.error(err);
  process.exit(1);
});
