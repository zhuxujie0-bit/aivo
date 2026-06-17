// 生成历史（gallery）数据层 —— 改用共享的 self-hosted PG 连接池（getPool），
// 不再自建 anon-key Supabase client。表：generations。
//
// SERVER-ONLY: imports `pg`. Client components must NOT import this module —
// they use the type from "@/lib/generations" and call /api/generations instead.
import { getPool } from "@/lib/pg";
import type { Generation, SaveGenerationInput } from "@/lib/generations";

// Re-export so existing server-side imports of `Generation` from this module
// keep working unchanged.
export type { Generation } from "@/lib/generations";

export async function saveGeneration(p: SaveGenerationInput) {
  const pool = getPool();
  if (!pool) return;
  try {
    // images 是 JSONB 列；显式 JSON.stringify 后用 $4::jsonb 入库。
    await pool.query(
      `INSERT INTO generations (thumbnail_url, media_type, prompt_preview, images, video_url, context)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [
        p.thumbnailUrl,
        p.mediaType,
        p.promptPreview,
        JSON.stringify(p.images ?? []),
        p.videoUrl ?? null,
        p.context,
      ],
    );
  } catch (err) {
    console.error("[generations] saveGeneration failed:", (err as Error).message);
  }
}

export async function loadGenerations(): Promise<Generation[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    // pg 把 images(jsonb) 直接解析成 JS 数组，无需再 JSON.parse。
    const { rows } = await pool.query(
      `SELECT id, thumbnail_url, media_type, prompt_preview, images, video_url, context, created_at
       FROM generations ORDER BY created_at DESC LIMIT 50`,
    );
    return (rows as Generation[]) ?? [];
  } catch (err) {
    console.error("[generations] loadGenerations failed:", (err as Error).message);
    return [];
  }
}
