import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const { Client } = pg;

function parseDatabaseUrl(envText) {
  for (const rawLine of envText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const normalized = line.startsWith("export ") ? line.slice(7).trim() : line;
    const separator = normalized.indexOf("=");
    if (separator < 0) continue;

    const key = normalized.slice(0, separator).trim();
    if (key !== "DATABASE_URL") continue;

    let value = normalized.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  }

  return "";
}

async function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) {
    return process.env.DATABASE_URL.trim();
  }

  const envFile = process.env.AIVO_ENV_FILE;
  if (!envFile) {
    throw new Error("DATABASE_URL and AIVO_ENV_FILE are both missing");
  }

  const envText = await readFile(envFile, "utf8");
  const databaseUrl = parseDatabaseUrl(envText);
  if (!databaseUrl) {
    throw new Error(`DATABASE_URL is missing from ${envFile}`);
  }

  return databaseUrl;
}

const databaseUrl = await resolveDatabaseUrl();
const migrationPath = path.join(
  process.cwd(),
  "supabase",
  "migrations",
  "0026_public_media_api.sql",
);
const migrationSql = await readFile(migrationPath, "utf8");
const client = new Client({ connectionString: databaseUrl });

try {
  await client.connect();
  await client.query(migrationSql);
  console.log("[migration] public media API schema is ready");
} finally {
  await client.end();
}
