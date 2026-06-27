"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n, useTheme } from "@/components/uiPrefs";
import FeedbackModal from "@/components/FeedbackModal";
import Toast from "@/components/Toast";

// 帮助与支持 / Support — customer-service QR, contact email, a short FAQ stub,
// and a button that opens the Feedback modal. Centered ~760px column,
// theme-aware (dark/light), mobile-safe (no horizontal scroll at 375px).
const FAQ: Array<{ qZh: string; qEn: string; aZh: string; aEn: string }> = [
  {
    qZh: "生成一张图需要多久？",
    qEn: "How long does it take to generate an image?",
    aZh: "通常在十几秒到一分钟之间，具体取决于所选的模型、清晰度和当前排队情况。",
    aEn: "Usually between ten seconds and a minute, depending on the model, resolution and current queue.",
  },
  {
    qZh: "算力是怎么计算的？",
    qEn: "How are credits calculated?",
    aZh: "不同的生成类型消耗不同的算力，视频通常高于图片。算力体系正在完善中，敬请期待。",
    aEn: "Different generation types consume different amounts of credits; video generally costs more than images. The credits system is being finalized — stay tuned.",
  },
  {
    qZh: "生成的图片可以商用吗？",
    qEn: "Can I use the generated images commercially?",
    aZh: "本平台面向电商场景设计，生成结果可用于您的商品展示。请确保上传的素材本身拥有合法授权。",
    aEn: "The platform is built for e-commerce, and results can be used for your product listings. Please make sure any material you upload is properly licensed.",
  },
  {
    qZh: "如何修改账户或退出登录？",
    qEn: "How do I manage my account or log out?",
    aZh: "点击左侧（手机端为「我的」）头像打开个人资料弹窗，即可查看账户信息并退出登录。",
    aEn: "Open the account popup from the avatar in the sidebar (or the “More” tab on mobile) to view account info and log out.",
  },
];

export default function SupportPage(): React.JSX.Element {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();
  const pathname = usePathname();

  const [showFeedback, setShowFeedback] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  const cardStyle: React.CSSProperties = {
    background: tokens.card,
    border: `1px solid ${tokens.borderAlpha(0.1)}`,
    borderRadius: 16,
    padding: 20,
    boxShadow:
      mode === "light"
        ? "0 4px 16px rgba(26,26,46,0.06)"
        : "0 4px 16px rgba(0,0,0,0.25)",
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: 13,
    fontWeight: 700,
    color: tokens.textAlpha(0.62),
    letterSpacing: 0.3,
    marginBottom: 12,
  };

  return (
    <div style={{ minHeight: "100vh", background: tokens.bg, padding: "32px 20px 96px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: tokens.text, marginBottom: 8 }}>
          {t("帮助与支持", "Help & Support")}
        </h1>
        <p style={{ fontSize: 14, color: tokens.textAlpha(0.55), marginBottom: 28, lineHeight: 1.6 }}>
          {t(
            "遇到问题或有任何建议？通过下面的方式联系我们。",
            "Run into a problem or have a suggestion? Reach us through any of the options below."
          )}
        </p>

        {/* Contact — QR + email */}
        <div style={{ marginBottom: 28 }}>
          <div style={sectionTitleStyle}>{t("联系客服", "Contact us")}</div>
          <div
            style={{
              ...cardStyle,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 24,
            }}
          >
            {/* QR — same visual as the Sidebar customer-service popup */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 130,
                  height: 130,
                  background: "#fff",
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <img
                  src="https://engintel-assets.oss-cn-beijing.aliyuncs.com/wechat-qr.png"
                  alt={t("引擎数智公众号二维码", "Engintel WeChat Official Account QR")}
                  width={110}
                  height={110}
                  style={{ width: 110, height: 110, borderRadius: 4, display: "block" }}
                />
              </div>
              <span style={{ fontSize: 12, color: tokens.textAlpha(0.55), textAlign: "center" }}>
                {t("扫码关注公众号", "Scan to follow our Official Account")}
              </span>
            </div>

            {/* Email + intro */}
            <div style={{ flex: 1, minWidth: 200 }}>
              <p style={{ fontSize: 14, color: tokens.textAlpha(0.7), lineHeight: 1.6, marginBottom: 14 }}>
                {t(
                  "添加企业微信客服，新用户即可领取算力，也可获得 1 对 1 的使用指导。",
                  "Add our support on WeCom — new users can claim credits and get 1-on-1 onboarding."
                )}
              </p>
              <div style={{ fontSize: 12, color: tokens.textAlpha(0.5), marginBottom: 4 }}>
                {t("邮箱", "Email")}
              </div>
              <a
                href="mailto:support@szyqai.com"
                style={{ fontSize: 15, fontWeight: 600, color: tokens.accent, textDecoration: "none" }}
              >
                support@szyqai.com
              </a>
            </div>
          </div>
        </div>

        {/* FAQ */}
        <div style={{ marginBottom: 28 }}>
          <div style={sectionTitleStyle}>{t("常见问题", "FAQ")}</div>
          <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
            {FAQ.map((item, i) => (
              <div
                key={i}
                style={{
                  padding: "18px 20px",
                  borderTop: i === 0 ? "none" : `1px solid ${tokens.borderAlpha(0.06)}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 14,
                    fontWeight: 600,
                    color: tokens.text,
                    marginBottom: 8,
                    lineHeight: 1.5,
                  }}
                >
                  <span style={{ color: tokens.accent, flexShrink: 0 }}>Q</span>
                  <span>{t(item.qZh, item.qEn)}</span>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 13,
                    color: tokens.textAlpha(0.62),
                    lineHeight: 1.6,
                  }}
                >
                  <span style={{ color: tokens.textAlpha(0.35), flexShrink: 0 }}>A</span>
                  <span>{t(item.aZh, item.aEn)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Feedback CTA */}
        <div style={cardStyle}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: tokens.text, marginBottom: 4 }}>
                {t("还有其他建议？", "Have other suggestions?")}
              </div>
              <div style={{ fontSize: 13, color: tokens.textAlpha(0.55) }}>
                {t("把您的想法告诉我们。", "Tell us what's on your mind.")}
              </div>
            </div>
            <button
              onClick={() => setShowFeedback(true)}
              style={{
                flexShrink: 0,
                borderRadius: 999,
                background: tokens.accent,
                color: "#fff",
                fontSize: 14,
                fontWeight: 600,
                padding: "12px 24px",
                minHeight: 44,
                border: "none",
                cursor: "pointer",
                fontFamily: "'Noto Sans SC', sans-serif",
              }}
            >
              {t("意见反馈", "Send Feedback")}
            </button>
          </div>
        </div>
      </div>

      {showFeedback && (
        <FeedbackModal
          onClose={() => setShowFeedback(false)}
          onToast={showToast}
          page={pathname}
        />
      )}
      {toast && <Toast message={toast} placement="center" />}
    </div>
  );
}
