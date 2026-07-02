import { getPool } from "@/lib/pg";
import {
  IMAGE_COST,
  IMAGE_COST_WHITE_BG,
  PROMPT_OPTIMIZE_COST,
  DETAIL_PAGE_PER_SECTION,
  VEO3_COST,
  SEEDANCE_COST,
  AI_TOOL_COST,
} from "@/lib/credit-costs";

// ── 模型配置数据层 (model_configs) ───────────────────────────────────────────
//
// 后台「模型管理」可编辑成本 / 启停。生成路由通过 getModelCost(key) 读表取值，
// 表不可用或该 key 不存在时回退到 credit-costs.ts 常量 —— 永不因配置缺失而 0 扣费。

export interface ModelConfig {
  id: string;
  key: string;
  label: string;
  cost: number;
  enabled: boolean;
  sort: number;
  created_at: string;
}

const SELECT = "id, key, label, cost, enabled, sort, created_at";

// key → 常量兜底成本。与 0006 迁移种子保持一致。
const FALLBACK_COST: Record<string, number> = {
  "expand-prompt": PROMPT_OPTIMIZE_COST,
  "image-generate": IMAGE_COST,
  "image-white-bg": IMAGE_COST_WHITE_BG,
  "detail-page": DETAIL_PAGE_PER_SECTION,
  "veo3-video": VEO3_COST,
  "seeddance-video": SEEDANCE_COST,
  ...AI_TOOL_COST,
};

// 进程内短缓存：避免每次生成都打一次 DB。60s TTL，后台改价最多 1 分钟生效。
let cache: { at: number; rows: ModelConfig[] } | null = null;
const CACHE_TTL_MS = 60 * 1000;

async function loadAll(force = false): Promise<ModelConfig[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;
  const pool = getPool();
  if (!pool) return cache?.rows ?? [];
  try {
    const { rows } = await pool.query(`SELECT ${SELECT} FROM model_configs ORDER BY sort ASC`);
    const list = (rows as ModelConfig[]) ?? [];
    cache = { at: Date.now(), rows: list };
    return list;
  } catch (err) {
    console.error("[model-configs] load failed:", (err as Error).message);
    return cache?.rows ?? [];
  }
}

/** 失效缓存（后台写操作后调用，让改价/启停尽快生效）。 */
export function invalidateModelCache(): void {
  cache = null;
}

/** 列出全部模型配置（后台展示用）。 */
export async function listModelConfigs(): Promise<ModelConfig[]> {
  return loadAll(true);
}

/**
 * 取某模型的单价。表中有该 key 取表值；否则回退常量；都没有按 fallback 参数。
 * 生成路由调用此函数 —— 后台改价后（缓存过期内）即时生效。
 */
export async function getModelCost(key: string, fallback?: number): Promise<number> {
  const rows = await loadAll();
  const row = rows.find((r) => r.key === key);
  if (row && typeof row.cost === "number") return row.cost;
  if (FALLBACK_COST[key] !== undefined) return FALLBACK_COST[key];
  return fallback ?? 0;
}

/** 该模型是否启用（默认 true：表不可用 / key 缺失时不阻断生成）。 */
export async function isModelEnabled(key: string): Promise<boolean> {
  const rows = await loadAll();
  const row = rows.find((r) => r.key === key);
  return row ? row.enabled : true;
}

/** 更新一个模型配置（cost / enabled / label / sort）。后台用。 */
export async function updateModelConfig(
  key: string,
  patch: Partial<Pick<ModelConfig, "cost" | "enabled" | "label" | "sort">>,
): Promise<ModelConfig | null> {
  const pool = getPool();
  if (!pool) return null;
  // 仅更新有效字段；动态拼字段名（白名单）+ 参数化取值。
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (typeof patch.cost === "number" && patch.cost >= 0) push("cost", Math.floor(patch.cost));
  if (typeof patch.enabled === "boolean") push("enabled", patch.enabled);
  if (typeof patch.label === "string" && patch.label.trim()) push("label", patch.label.trim());
  if (typeof patch.sort === "number") push("sort", Math.floor(patch.sort));
  if (sets.length === 0) return null;

  params.push(key);
  try {
    const { rows } = await pool.query(
      `UPDATE model_configs SET ${sets.join(", ")} WHERE key = $${params.length} RETURNING ${SELECT}`,
      params,
    );
    invalidateModelCache();
    return (rows[0] as ModelConfig) ?? null;
  } catch (err) {
    console.error("[model-configs] update failed:", (err as Error).message);
    return null;
  }
}
