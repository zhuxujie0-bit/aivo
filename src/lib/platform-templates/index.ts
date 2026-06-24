// ── 平台模板引擎 · 注册表入口 ─────────────────────────────────────────────────────
// 平台名/别名 → 配置。路由按 platform 取配置,跑主图套图 / 详情页模块。
// 加平台 = 在 configs.ts 加一份配置并加进 DOMESTIC_PLATFORMS(国外平台后续同理)。

import { DOMESTIC_PLATFORMS } from "./configs";
import { INTERNATIONAL_PLATFORMS } from "./configs-intl";
import type { PlatformConfig } from "./_shared";

export * from "./_shared";
export { DOMESTIC_PLATFORMS, INTERNATIONAL_PLATFORMS };

// 国内在前、国际在后:同名别名(若有)以国际为准。当前唯一历史重叠 "TikTok" 已从国内
// 抖音别名移除(抖音=domestic 抖店;"TikTok"=国际内容平台),两边别名互不冲突。
const REGISTRY = new Map<string, PlatformConfig>();
for (const cfg of [...DOMESTIC_PLATFORMS, ...INTERNATIONAL_PLATFORMS]) {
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
