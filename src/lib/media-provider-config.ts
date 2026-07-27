import { promises as fs } from "fs";
import path from "path";
import { getPool } from "@/lib/pg";

export const MEDIA_PROVIDER_USE_CASES = [
  "ai-tool-image-edit",
  "media-poster",
  "video-motion-control",
  "digital-human-image",
  "digital-human-lipsync",
  "digital-human-voice",
  "digital-human-background",
  "ai-clipping",
] as const;

export const MEDIA_PROVIDER_VENDORS = ["openai", "fal", "volcengine", "heygen"] as const;

export type MediaProviderUseCase = (typeof MEDIA_PROVIDER_USE_CASES)[number];
export type MediaProviderVendor = (typeof MEDIA_PROVIDER_VENDORS)[number];

export interface MediaProviderRecord {
  id: string;
  label: string;
  useCase: MediaProviderUseCase;
  provider: MediaProviderVendor;
  model: string;
  baseURL: string;
  apiKeyEnv: string;
  enabled: boolean;
  order: number;
}

export type MediaProviderConfig = MediaProviderRecord & { hasKey: boolean };
export type ResolvedMediaProvider = MediaProviderRecord & { apiKey: string };

const STORE_PATH = path.join(process.cwd(), "src/lib/media-providers.json");

const SEED_MEDIA_PROVIDERS: MediaProviderRecord[] = [
  {
    id: "fal-seedream-v5-pro-poster",
    label: "Seedream 5.0 Pro 海报生成（fal）",
    useCase: "media-poster",
    provider: "fal",
    model: "bytedance/seedream/v5/pro/text-to-image",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "fal-seedream-v5-edit",
    label: "火山 Seedream 5.0 Pro 图片编辑（fal）",
    useCase: "ai-tool-image-edit",
    provider: "fal",
    model: "bytedance/seedream/v5/pro/edit",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "openai-gpt-image-edit",
    label: "OpenAI GPT Image 编辑（fallback）",
    useCase: "ai-tool-image-edit",
    provider: "openai",
    model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2",
    baseURL: process.env.OPENAI_IMAGE_BASE_URL || "https://api.openai.com/v1",
    apiKeyEnv: "OPENAI_IMAGE_API_KEY",
    enabled: true,
    order: 90,
  },
  {
    id: "fal-kling-motion-control",
    label: "Kling 3.0 Motion Control（fal）",
    useCase: "video-motion-control",
    provider: "fal",
    model: "fal-ai/kling-video/v3/standard/motion-control",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "heygen-image-video",
    label: "HeyGen 图片数字人",
    useCase: "digital-human-image",
    provider: "heygen",
    model: "heygen-image",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "heygen-lipsync",
    label: "HeyGen 视频对口型",
    useCase: "digital-human-lipsync",
    provider: "heygen",
    model: "heygen-lipsync",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "fal-qwen-voice",
    label: "Fal Qwen 声音克隆 / TTS",
    useCase: "digital-human-voice",
    provider: "fal",
    model: "fal-ai/qwen-3-tts/clone-voice/1.7b",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "fal-seedream-v5-pro-spokesperson-background",
    label: "Seedream 5.0 Pro 数字人静态背景（fal）",
    useCase: "digital-human-background",
    provider: "fal",
    model: "bytedance/seedream/v5/pro/text-to-image",
    baseURL: "",
    apiKeyEnv: "FAL_KEY",
    enabled: true,
    order: 10,
  },
  {
    id: "heygen-ai-clipping",
    label: "HeyGen AI 切片",
    useCase: "ai-clipping",
    provider: "heygen",
    model: "heygen-clip",
    baseURL: "https://api.heygen.com",
    apiKeyEnv: "HEYGEN_API_KEY",
    enabled: true,
    order: 10,
  },
];

let cache: { at: number; rows: MediaProviderRecord[] } | null = null;
const CACHE_TTL_MS = 60 * 1000;

function looksLikeEnvName(s: string): boolean {
  return /^[A-Z][A-Z0-9_]*$/.test(s);
}

function isLiteralKey(s: string): boolean {
  return !!s && !(s in process.env) && !looksLikeEnvName(s);
}

function resolveKey(s: string): string {
  if (!s) return "";
  if (s === "OPENAI_IMAGE_API_KEY") return process.env.OPENAI_IMAGE_API_KEY || process.env.OPENAI_API_KEY || "";
  if (s in process.env) return process.env[s] ?? "";
  if (looksLikeEnvName(s)) return "";
  return s;
}

function maskKey(s: string): string {
  return s.length <= 10 ? "••••" : `${s.slice(0, 5)}…${s.slice(-4)}`;
}

export function isMaskedKey(s: string | undefined): boolean {
  return !!s && (s.includes("…") || s.includes("•"));
}

function normalizeUseCase(value: unknown): MediaProviderUseCase {
  return MEDIA_PROVIDER_USE_CASES.includes(value as MediaProviderUseCase)
    ? (value as MediaProviderUseCase)
    : "ai-tool-image-edit";
}

function normalizeProvider(value: unknown): MediaProviderVendor {
  return MEDIA_PROVIDER_VENDORS.includes(value as MediaProviderVendor) ? (value as MediaProviderVendor) : "fal";
}

function normalize(row: Record<string, unknown>, idx: number): MediaProviderRecord {
  const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `media-provider-${idx}`;
  return {
    id,
    label: typeof row.label === "string" && row.label.trim() ? row.label.trim() : id,
    useCase: normalizeUseCase(row.useCase),
    provider: normalizeProvider(row.provider),
    model: typeof row.model === "string" ? row.model.trim() : "",
    baseURL: typeof row.baseURL === "string" ? row.baseURL.trim() : "",
    apiKeyEnv:
      typeof row.apiKeyEnv === "string" && row.apiKeyEnv.trim()
        ? row.apiKeyEnv.trim()
        : "FAL_KEY",
    enabled: row.enabled !== false,
    order: typeof row.order === "number" ? row.order : idx,
  };
}

function fromDbRow(row: Record<string, unknown>, idx: number): MediaProviderRecord {
  return normalize(
    {
      id: row.id,
      label: row.label,
      useCase: row.use_case,
      provider: row.provider,
      model: row.model,
      baseURL: row.base_url,
      apiKeyEnv: row.api_key_env,
      enabled: row.enabled,
      order: row.sort_order,
    },
    idx,
  );
}

async function readFileStore(): Promise<MediaProviderRecord[] | null> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MediaProviderRecord[]) : null;
  } catch {
    return null;
  }
}

async function writeFileStore(rows: MediaProviderRecord[]): Promise<void> {
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2), "utf-8");
  await fs.rename(tmp, STORE_PATH);
}

function upgradeLegacySeedProviders(rows: MediaProviderRecord[]): MediaProviderRecord[] {
  const qwenVoice = SEED_MEDIA_PROVIDERS.find((row) => row.id === "fal-qwen-voice");
  if (!qwenVoice) return rows;
  return rows.map((row) => {
    const isLegacyVoiceSeed = row.id === "heygen-voice"
      && row.useCase === "digital-human-voice"
      && row.provider === "heygen"
      && row.model === "heygen-voice"
      && row.apiKeyEnv === "HEYGEN_API_KEY";
    return isLegacyVoiceSeed ? { ...qwenVoice } : row;
  });
}

// Older databases predate later capabilities such as the Seedream background
// generator and the Qwen voice migration. Keep custom rows authoritative, then
// upgrade only the known legacy seed and append defaults for missing use cases.
function mergeMissingSeedProviders(rows: MediaProviderRecord[]): MediaProviderRecord[] {
  const upgradedRows = upgradeLegacySeedProviders(rows);
  const configuredUseCases = new Set(upgradedRows.map((row) => row.useCase));
  return [
    ...upgradedRows,
    ...SEED_MEDIA_PROVIDERS.filter((seed) => !configuredUseCases.has(seed.useCase)),
  ];
}

async function loadAll(force = false): Promise<MediaProviderRecord[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;

  const pool = getPool();
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT id, label, use_case, provider, model, base_url, api_key_env, enabled, sort_order
           FROM media_provider_configs ORDER BY use_case ASC, sort_order ASC`,
      );
      const list = (rows as Record<string, unknown>[]).map(fromDbRow);
      const merged = mergeMissingSeedProviders(list);
      cache = { at: Date.now(), rows: merged };
      return merged;
    } catch (err) {
      console.error("[media-provider-config] DB load failed, falling back to file:", (err as Error).message);
    }
  }

  const file = await readFileStore();
  const rows = (file ?? SEED_MEDIA_PROVIDERS).map((row, idx) =>
    normalize(row as unknown as Record<string, unknown>, idx),
  );
  const merged = mergeMissingSeedProviders(rows);
  cache = { at: Date.now(), rows: merged };
  return merged;
}

export function invalidateMediaProviderCache(): void {
  cache = null;
}

export async function listMediaProviders(): Promise<MediaProviderConfig[]> {
  const rows = await loadAll(true);
  return rows
    .slice()
    .sort((a, b) => a.useCase.localeCompare(b.useCase) || a.order - b.order)
    .map((row) => ({
      ...row,
      apiKeyEnv: isLiteralKey(row.apiKeyEnv) ? maskKey(row.apiKeyEnv) : row.apiKeyEnv,
      hasKey: !!resolveKey(row.apiKeyEnv),
    }));
}

export async function resolveMediaProviderForUseCase(
  useCase: MediaProviderUseCase,
): Promise<ResolvedMediaProvider | null> {
  const rows = await loadAll();
  const candidates = rows
    .filter((row) => row.useCase === useCase && row.enabled)
    .sort((a, b) => a.order - b.order);

  for (const row of candidates) {
    const apiKey = resolveKey(row.apiKeyEnv);
    if (!apiKey) continue;
    return { ...row, apiKey };
  }
  return null;
}

export async function replaceMediaProviders(
  input: Array<Partial<MediaProviderRecord>>,
): Promise<MediaProviderConfig[]> {
  const existing = await loadAll(true);
  const rows = input.map((raw, idx) => {
    let apiKeyEnv = typeof raw.apiKeyEnv === "string" ? raw.apiKeyEnv : "";
    if (isMaskedKey(apiKeyEnv)) {
      const prev = existing.find((row) => row.id === raw.id);
      if (prev) apiKeyEnv = prev.apiKeyEnv;
    }
    return normalize(
      { ...raw, apiKeyEnv, order: typeof raw.order === "number" ? raw.order : idx },
      idx,
    );
  });

  const pool = getPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM media_provider_configs");
      for (const row of rows) {
        await client.query(
          `INSERT INTO media_provider_configs
             (id, label, use_case, provider, model, base_url, api_key_env, enabled, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            row.id,
            row.label,
            row.useCase,
            row.provider,
            row.model,
            row.baseURL,
            row.apiKeyEnv,
            row.enabled,
            row.order,
          ],
        );
      }
      await client.query("COMMIT");
      invalidateMediaProviderCache();
      return listMediaProviders();
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("[media-provider-config] DB replace failed:", (err as Error).message);
      throw err;
    } finally {
      client.release();
    }
  }

  await writeFileStore(rows);
  invalidateMediaProviderCache();
  return listMediaProviders();
}
