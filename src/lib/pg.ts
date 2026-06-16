// ── Shared node-postgres pool ────────────────────────────────────────────────
//
// Single source of truth for the self-hosted PostgreSQL connection (the Aliyun
// ECS local PG). Replaces the Supabase JS client across the data layer.
//
// Contract (mirrors the old getSupabase()): returns `null` when DATABASE_URL is
// unset, so every data helper can keep its graceful-degrade behaviour
// (`return null/false/[]` + log) instead of 500-looping when the DB is
// unconfigured. Callers must keep handling a null pool.
//
// All queries MUST be parameterised (`$1, $2, …`) — never string-concat values.
// `pg` returns BIGINT columns as strings; wrap numeric reads in Number(...).
import { Pool } from "pg";

let _pool: Pool | null = null;

/**
 * The process-wide pooled connection, or `null` when DATABASE_URL is not set.
 * Reuses a single Pool (idle connections recycled) across all lib helpers and
 * route handlers. Short queries only — never check out a client for the lifetime
 * of an SSE stream.
 */
export function getPool(): Pool | null {
  if (!process.env.DATABASE_URL) return null; // mirror getSupabase()'s "unconfigured → null" contract
  if (!_pool) {
    _pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      // localhost → no TLS needed; if ever remote-RDS, add ssl: { rejectUnauthorized: false }
    });
    // A pool-level error listener prevents an idle-client socket error from
    // crashing the process (e.g. PG restart). Individual query errors are still
    // thrown to the caller's try/catch as usual.
    _pool.on("error", (err) => {
      console.error("[pg] idle client error:", err.message);
    });
  }
  return _pool;
}
