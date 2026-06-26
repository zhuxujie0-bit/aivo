// ── Shared e-commerce platform pills ─────────────────────────────────────────
// Single source of truth for the platform chips shown by BOTH the inspiration
// console (src/app/agent/inspiration/page.tsx) and the create composer
// (src/components/create/CreateComposer.tsx), so the two surfaces always present
// the same platforms + brand icons. `iconSrc` points at /public/platform-icons;
// platforms without one fall back to the colored single-letter `icon`.

export type PlatformPill = { name: string; icon: string; color: string; iconSrc?: string };

export const INTL_PLATFORMS: PlatformPill[] = [
  { name: "Amazon",     icon: "a",  color: "#FF9900", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/amazon.svg" },
  { name: "Temu",       icon: "T",  color: "#FF6600", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/temu.svg" },
  { name: "Shopee",     icon: "S",  color: "#EE4D2D", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopee.svg" },
  { name: "TikTok",     icon: "♪",  color: "#010101", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/tiktok.svg" },
  { name: "AliExpress", icon: "A",  color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/aliexpress.svg" },
  { name: "阿里巴巴",    icon: "阿", color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/alibaba.svg" },
  { name: "OZON",       icon: "O",  color: "#005BFF", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ozon.svg" },
  { name: "Lazada",     icon: "L",  color: "#6B2D8B", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/lazada.svg" },
  { name: "DHgate",     icon: "D",  color: "#E60026", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/dhgate.svg" },
  { name: "Coupang",    icon: "C",  color: "#E31837", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/coupang.svg" },
  { name: "11Street",   icon: "11", color: "#E60028" },
  { name: "Wayfair",    icon: "W",  color: "#7B189F", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/wayfair.svg" },
  { name: "Etsy",       icon: "E",  color: "#F1641E", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/etsy.svg" },
  { name: "Noon",       icon: "N",  color: "#FEEE00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/noon.svg" },
  { name: "eBay",       icon: "e",  color: "#E53238", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ebay.svg" },
];

export const DOMESTIC_PLATFORMS: PlatformPill[] = [
  { name: "淘宝",   icon: "淘", color: "#FF5000", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/taobao.svg" },
  { name: "京东",   icon: "J",  color: "#CC0000", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/jd.svg" },
  { name: "拼多多", icon: "拼", color: "#E02E24", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/pinduoduo.svg" },
  { name: "1688",   icon: "1",  color: "#FF6A00", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/1688.svg" },
  { name: "小红书", icon: "小", color: "#FF2442", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/xiaohongshu.svg" },
  { name: "抖音",   icon: "♪",  color: "#010101", iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/douyin.svg" },
];

/** International market when true (跨境设计 / 国际电商); domestic (中文电商 / 国内电商) otherwise. */
export function isIntlMarket(ecomType: string): boolean {
  return ecomType === "跨境设计" || ecomType === "国际电商" || ecomType === "international";
}

/** Platform list for a given ecomType label. */
export function platformsFor(ecomType: string): PlatformPill[] {
  return isIntlMarket(ecomType) ? INTL_PLATFORMS : DOMESTIC_PLATFORMS;
}
