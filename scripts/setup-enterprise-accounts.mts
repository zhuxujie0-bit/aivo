import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const parsed = new URL(databaseUrl);
const safe =
  ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) ||
  /(?:_dev|test)/i.test(parsed.pathname) ||
  process.env.ALLOW_LOCAL_ENTERPRISE_TEST === "1";
if (!safe) throw new Error("Refusing to migrate a non-test database");

const here = dirname(fileURLToPath(import.meta.url));
const sqlPath = resolve(here, "../supabase/migrations/0021_enterprise_accounts.sql");
const sql = await readFile(sqlPath, "utf8");
const pool = new pg.Pool({ connectionString: databaseUrl });

try {
  await pool.query(sql);
  const { rows } = await pool.query(
    `SELECT to_regclass('enterprise_organizations') AS organizations,
            to_regclass('enterprise_members') AS members,
            to_regclass('enterprise_invites') AS invites,
            to_regclass('enterprise_credit_ledger') AS ledger`,
  );
  console.log("Enterprise schema ready:", rows[0]);
} finally {
  await pool.end();
}
