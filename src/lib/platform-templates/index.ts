// ── 平台模板引擎 · 注册表入口 ─────────────────────────────────────────────────────
// 平台名/别名 → 配置。路由按 platform 取配置,跑主图套图 / 详情页模块。
// 加平台 = 在 configs.ts 加一份配置并加进 DOMESTIC_PLATFORMS(国外平台后续同理)。

import { DOMESTIC_PLATFORMS } from "./configs";
import type { PlatformConfig } from "./_shared";

export * from "./_shared";
export { DOMESTIC_PLATFORMS };

const REGISTRY = new Map<string, PlatformConfig>();
for (const cfg of DOMESTIC_PLATFORMS) {
  for (const alias of cfg.aliases) REGISTRY.set(alias.trim(), cfg);
}

/** 取平台配置;不支持的平台返回 null(路由据此回退到通用流程)。 */
export function getPlatformConfig(platform?: string | null): PlatformConfig | null {
  if (!platform) return null;
  return REGISTRY.get(platform.trim()) ?? null;
}

export function isSupportedPlatform(platform?: string | null): boolean {
  return !!getPlatformConfig(platform);
}
