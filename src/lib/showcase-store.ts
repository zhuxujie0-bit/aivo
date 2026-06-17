// ── 展示画廊 server-only 数据访问 (showcase_content) ──────────────────────────
//
// pg-backed read/write for the 创意页 MasonryShowcase gallery config. Kept apart
// from `showcase-content.ts` (types + defaults) on purpose: importing `pg` from a
// module that the "use client" admin editor / the client showcase component also
// touch would drag Node built-ins (fs/dns/net/tls) into the browser bundle and
// fail the webpack build. Only server code imports this — the public GET and the
// admin API routes.
//
// All queries parameterised. showcase_content is a single row
// (id='default', content jsonb {cards: ShowcaseCard[]}) on the Aliyun ECS local PG.
import { getPool } from "@/lib/pg";
import { DEFAULT_SHOWCASE, type ShowcaseCard } from "@/lib/showcase-content";

const ROW_ID = "default";
const SELECT = "id, content, updated_at";

/**
 * 读取画廊卡片。表/行缺失、content 缺/空/损坏或任何错误 → 返回种子默认（never throws）。
 * 公开 GET /api/showcase 与后台编辑器都走这里。
 */
export async function getShowcase(): Promise<ShowcaseCard[]> {
  const pool = getPool();
  if (!pool) return DEFAULT_SHOWCASE;
  try {
    const { rows } = await pool.query(
      `SELECT ${SELECT} FROM showcase_content WHERE id = $1`,
      [ROW_ID],
    );
    // node-postgres parses jsonb → already a JS object (no JSON.parse needed).
    const raw = (rows[0] as { content?: unknown } | undefined)?.content;
    const cards = (raw as { cards?: unknown } | undefined)?.cards;
    // 行/字段缺失或空数组 → 用种子默认，画廊永不空白。
    if (!Array.isArray(cards) || cards.length === 0) return DEFAULT_SHOWCASE;
    return cards as ShowcaseCard[];
  } catch (err) {
    console.error("[showcase] read threw, using defaults:", String(err));
    return DEFAULT_SHOWCASE;
  }
}

/**
 * 覆盖式保存整组卡片（后台 PUT 用）。upsert 单行。返回是否成功。
 * 不做深度校验（路由层已 sanitize），但保证 content 是 {cards:[...]} 普通对象。
 */
export async function saveShowcase(cards: ShowcaseCard[]): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    // jsonb param: stringify so PG casts text → jsonb. updated_at = now() server-side.
    await pool.query(
      `INSERT INTO showcase_content (id, content, updated_at)
         VALUES ($1, $2::jsonb, now())
       ON CONFLICT (id) DO UPDATE
         SET content = EXCLUDED.content, updated_at = now()`,
      [ROW_ID, JSON.stringify({ cards })],
    );
    return true;
  } catch (err) {
    console.error("[showcase] save failed:", String(err));
    return false;
  }
}
