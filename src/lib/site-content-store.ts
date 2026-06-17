// ── 官网内容 server-only 数据访问 (site_content) ──────────────────────────────
//
// pg-backed read/write for the /official marketing-site config. Kept apart from
// `site-content.ts` (types + defaults) on purpose: importing `pg` from a module
// that the "use client" admin editor also touches would drag Node built-ins
// (fs/dns/net/tls) into the browser bundle and fail the webpack build. Only
// server code imports this — the /official server component and the API routes.
//
// All queries parameterised. site_content is a single row
// (id='official', content jsonb) on the Aliyun ECS local PG.
import { getPool } from "@/lib/pg";
import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/site-content";

const ROW_ID = "official";
const SELECT = "id, content, updated_at";

/**
 * 读取官网配置。表/行缺失或任何错误 → 返回种子默认（never throws）。
 * 公开站点 (/official) 与公开 GET /api/site-content 都走这里。
 */
export async function getSiteContent(): Promise<SiteContent> {
  const pool = getPool();
  if (!pool) return DEFAULT_SITE_CONTENT;
  try {
    const { rows } = await pool.query(
      `SELECT ${SELECT} FROM site_content WHERE id = $1`,
      [ROW_ID],
    );
    // node-postgres parses jsonb → already a JS object (no JSON.parse needed).
    const raw = (rows[0] as { content?: unknown } | undefined)?.content;
    if (!raw || typeof raw !== "object") return DEFAULT_SITE_CONTENT;
    // 与默认浅合并，保证后台旧配置缺新字段时不报错（新增 section 自动用默认）。
    return mergeWithDefaults(raw as Partial<SiteContent>);
  } catch (err) {
    console.error("[site-content] read threw, using defaults:", String(err));
    return DEFAULT_SITE_CONTENT;
  }
}

/**
 * 覆盖式保存整份配置（后台 PUT 用）。upsert 单行。返回是否成功。
 * 不做深度校验（编辑器只发结构化对象），但保证 content 是普通对象。
 */
export async function saveSiteContent(content: SiteContent): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    // jsonb param: stringify so PG casts text → jsonb (node-postgres would
    // otherwise mis-serialize a top-level object). updated_at = now() server-side.
    await pool.query(
      `INSERT INTO site_content (id, content, updated_at)
         VALUES ($1, $2::jsonb, now())
       ON CONFLICT (id) DO UPDATE
         SET content = EXCLUDED.content, updated_at = now()`,
      [ROW_ID, JSON.stringify(content)],
    );
    return true;
  } catch (err) {
    console.error("[site-content] save failed:", String(err));
    return false;
  }
}

/**
 * 顶层逐 section 合并默认值：保存的配置缺哪个 section / 顶层 key，就用默认补上。
 * 仅做一层（section 级）合并 —— 足够覆盖「代码新增了 section、DB 里还是旧配置」。
 */
function mergeWithDefaults(saved: Partial<SiteContent>): SiteContent {
  const out = { ...DEFAULT_SITE_CONTENT } as SiteContent;
  const sink = out as unknown as Record<string, unknown>;
  (Object.keys(DEFAULT_SITE_CONTENT) as (keyof SiteContent)[]).forEach((k) => {
    const v = saved[k];
    if (v !== undefined && v !== null) {
      // 直接采用保存值（已是完整 section 对象 / 数组）。
      sink[k as string] = v;
    }
  });
  return out;
}
