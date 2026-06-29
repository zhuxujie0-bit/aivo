"use client";
import Link from "next/link";
import { useTheme, useI18n } from "@/components/uiPrefs";

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = "#6B4EFF";

const IMG_COSTS: [string, string, string, string][] = [
  ["商品主图 / 场景图", "Product image / scene", "12 / 张", "12 / img"],
  ["自底主图", "BG removal image", "10 / 张", "10 / img"],
  ["商品详情图（国内一套8张）", "Detail page CN (8 imgs)", "12 / 张（一套 = 96）", "12/img (set=96)"],
  ["重新生成", "Regenerate", "12 / 张", "12 / img"],
];

const VIDEO_COSTS = [
  { res: "480P",  perSec: 9,   per5s: 45  },
  { res: "720P",  perSec: 20,  per5s: 100 },
  { res: "1080P", perSec: 45,  per5s: 225 },
  { res: "2K",    perSec: 80,  per5s: 400 },
  { res: "4K",    perSec: 180, per5s: 900 },
];

const OTHER_COSTS: [string, string, string, string][] = [
  ["数字人口播", "Avatar video", "330 / 分钟", "330 / min"],
  ["声音克隆（建库）", "Voice cloning", "+200 / 次", "+200 / build"],
  ["AI抠图 / 图片翻译", "BG removal / img translation", "5", "5"],
  ["AI帮写", "AI copywriting", "2（每日10次免费）", "2 (10 free/day)"],
  ["无损放大 / 图层分离 / 局部重绘 / 扩图 / 改色 / 文字消除", "Upscale/layer/inpaint/expand/recolor/remove", "10", "10"],
  ["场景替换 / 商品替换", "Scene/product replace", "10–20", "10–20"],
  ["字幕擦除", "Subtitle removal", "6 / 秒", "6 / sec"],
  ["裁剪", "Crop", "免费", "Free"],
];

const RULES = [
  ["基准：¥1 = 10 算力（1 算力 = ¥0.10）", "Baseline: ¥1 = 10 credits"],
  ["充值越多 / 会员越高，实际单价越低", "More credits / higher tier = lower per-credit price"],
  ["生成前实时显示「本次消耗 N 算力」，余额不足提示充值", "Real-time cost shown before generation"],
  ["算力包自购买起 1 年有效，到期清零；会员算力当期有效", "Credit packs valid 1 year from purchase"],
  ["连续订阅 / 升级会员，剩余算力可叠加", "Active subscribers may stack remaining credits"],
  ["数字人按标准算力计费，不参与会员折扣", "Avatar billed at standard rate, no member discount"],
  ["实际消耗以生成时系统提示为准", "Actual cost shown at generation time is authoritative"],
];

export default function PricingCostsPage() {
  const { tokens } = useTheme();
  const { t } = useI18n();

  const thStyle: React.CSSProperties = {
    padding: "8px 12px", fontSize: 12, fontWeight: 600,
    color: tokens.textAlpha(0.45), textAlign: "left",
    borderBottom: `1px solid rgba(255,255,255,0.08)`,
  };
  const tdStyle: React.CSSProperties = {
    padding: "10px 12px", fontSize: 13,
    color: tokens.textAlpha(0.7),
    borderBottom: `1px solid rgba(255,255,255,0.04)`,
  };
  const tdRight: React.CSSProperties = { ...tdStyle, textAlign: "right", color: PURPLE, fontWeight: 700, whiteSpace: "nowrap" };

  return (
    <div style={{ minHeight: "100vh", background: "var(--et-bg)", fontFamily: FONT, color: tokens.text }}>
      <div style={{ maxWidth: 860, margin: "0 auto", padding: "40px 24px 60px" }}>

        <Link href="/agent/pricing" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: tokens.textAlpha(0.4), textDecoration: "none", marginBottom: 28 }}>
          {t("← 返回定价", "← Back to pricing")}
        </Link>

        <h1 style={{ fontSize: 28, fontWeight: 900, margin: "0 0 6px" }}>{t("各功能算力消耗", "Feature Credit Costs")}</h1>
        <p style={{ fontSize: 14, color: tokens.textAlpha(0.45), margin: "0 0 40px" }}>
          {t("生成前实时显示「本次消耗 N 算力」", "Real-time cost shown before each generation")}
        </p>

        {/* 图片生成 */}
        <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.45), margin: "0 0 10px", letterSpacing: 0.5 }}>
          {t("🖼 图片生成", "🖼 Image Generation")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 36, borderRadius: 12, border: `1px solid rgba(255,255,255,0.06)` }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={thStyle}>{t("功能", "Feature")}</th>
                <th style={{ ...thStyle, textAlign: "right" }}>{t("算力消耗", "Credits")}</th>
              </tr>
            </thead>
            <tbody>
              {IMG_COSTS.map(([zh, en, costZh, costEn], i) => (
                <tr key={i}>
                  <td style={tdStyle}>{t(zh, en)}</td>
                  <td style={tdRight}>{t(costZh, costEn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 视频生成 */}
        <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.45), margin: "0 0 10px", letterSpacing: 0.5 }}>
          {t("🎬 视频生成（按秒 × 清晰度）", "🎬 Video Generation (per sec × resolution)")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 36, borderRadius: 12, border: `1px solid rgba(255,255,255,0.06)` }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={thStyle}>{t("清晰度", "Resolution")}</th>
                <th style={{ ...thStyle, textAlign: "right" }}>{t("算力/秒", "Credits/sec")}</th>
                <th style={{ ...thStyle, textAlign: "right" }}>{t("5秒示例", "5s example")}</th>
              </tr>
            </thead>
            <tbody>
              {VIDEO_COSTS.map((row, i) => (
                <tr key={i}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>{row.res}</td>
                  <td style={tdRight}>{row.perSec}</td>
                  <td style={{ ...tdStyle, textAlign: "right", color: tokens.textAlpha(0.45) }}>{row.per5s}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 数字人 / AI工具 */}
        <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.45), margin: "0 0 10px", letterSpacing: 0.5 }}>
          {t("🤖 数字人 / AI工具", "🤖 Avatar & AI Tools")}
        </p>
        <div style={{ overflowX: "auto", marginBottom: 40, borderRadius: 12, border: `1px solid rgba(255,255,255,0.06)` }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={thStyle}>{t("功能", "Feature")}</th>
                <th style={{ ...thStyle, textAlign: "right" }}>{t("算力消耗", "Credits")}</th>
              </tr>
            </thead>
            <tbody>
              {OTHER_COSTS.map(([zh, en, costZh, costEn], i) => (
                <tr key={i}>
                  <td style={tdStyle}>{t(zh, en)}</td>
                  <td style={{ ...tdRight, color: costZh === "免费" ? "#4ade80" : PURPLE }}>
                    {t(costZh, costEn)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 规则说明 */}
        <div style={{ borderRadius: 14, border: `1px solid rgba(255,255,255,0.06)`, background: "rgba(255,255,255,0.02)", padding: "20px 24px" }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: tokens.textAlpha(0.45), margin: "0 0 14px", letterSpacing: 0.5 }}>
            {t("规则说明", "Pricing Rules")}
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {RULES.map(([zh, en], i) => (
              <li key={i} style={{ display: "flex", gap: 8, fontSize: 13, color: tokens.textAlpha(0.6) }}>
                <span style={{ color: tokens.textAlpha(0.3), flexShrink: 0 }}>·</span>
                {t(zh, en)}
              </li>
            ))}
          </ul>
        </div>

      </div>
    </div>
  );
}
