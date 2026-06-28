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
      // TCP keep-alive: probe idle sockets so a connection killed by the server
      // (PG restart / "terminating connection due to administrator command",
      // NAT/idle reaping) is detected and recycled instead of being handed out
      // dead — which otherwise fails the FIRST query after an idle gap.
      keepAlive: true,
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

// node-postgres can hand out a pooled connection whose socket was already closed
// by the server (PG restart, NAT/idle reaping) before it notices. The first query
// on that dead socket throws a connection-level error; the pool then evicts it so
// the NEXT query gets a fresh connection — the classic "fails first, works second"
// symptom (e.g. the 主图 generation route's pre-stream credit charge). Wrap such
// critical short DB calls so a connection-level error transparently retries ONCE
// on a fresh connection. Safe for idempotent calls (credit charge uses an
// idempotency ref) and for read-only lookups.
const CONN_ERR =
  /ECONNRESET|EPIPE|Connection terminated|connection terminated|server closed the connection|terminating connection|socket hang up|read ECONN|Client has encountered a connection error/i;
export async function withDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (CONN_ERR.test(msg)) return await fn(); // dead socket already evicted → retry hits a fresh one
    throw err;
  }
}
