"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { NAV_ITEMS } from "./shared/data";
import { tokens, containerMax } from "./shared/tokens";
import { useI18n } from "@/components/uiPrefs";

// 真正的滚动容器：globals.css 的 `html,body{height:100%}` 让 <body> 成为滚动容器，
// window.scrollTo / window.scrollY 在此布局下无效（与 /official 同源问题）。优先取真正
// 可滚动的 scrollingElement，否则回退到 body。
function getScroller(): HTMLElement {
  const se = document.scrollingElement;
  if (se instanceof HTMLElement && se.scrollHeight > se.clientHeight) return se;
  return document.body;
}

// 平滑滚动到站内锚点（与 /official 一致）。用容器无关的 scrollIntoView，顶部固定导航栏
// 的偏移由各 section 的 scroll-margin-top 处理。命中锚点才拦截默认跳转；未命中则保留
// 原生行为（不做处理），避免点击无目标的菜单项时把页面跳到顶部。
function scrollToHash(e: React.MouseEvent, href: string | undefined) {
  if (!href || !href.startsWith("#")) return;
  const el = document.getElementById(href.slice(1));
  if (el) {
    e.preventDefault();
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

export function Nav({ onCTAClick }: { onCTAClick: () => void }) {
  const { t } = useI18n();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    // 滚动发生在 body（见 getScroller 注释），window 的 scroll 事件不触发，故监听真正的
    // 滚动容器；保留 window 兜底，以防未来布局改为 window 滚动。
    const scroller = getScroller();
    const h = () => setScrolled((scroller.scrollTop || window.scrollY) > 40);
    h();
    scroller.addEventListener("scroll", h, { passive: true });
    window.addEventListener("scroll", h, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", h);
      window.removeEventListener("scroll", h);
    };
  }, []);

  return (
    <motion.nav
      className="enterprise-nav-mobile"
      initial={{ y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: tokens.easeOut }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        background: scrolled ? "rgba(var(--et-ink-rgb),0.04)" : "transparent",
        backdropFilter: scrolled ? "blur(18px) saturate(140%)" : "none",
        borderBottom: scrolled ? "1px solid var(--et-border)" : "1px solid transparent",
        transition: "background 0.3s, border-color 0.3s, backdrop-filter 0.3s",
      }}
    >
      <div
        style={{
          maxWidth: containerMax,
          margin: "0 auto",
          padding: "16px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        <a
          href="#hero"
          onClick={(e) => {
            e.preventDefault();
            getScroller().scrollTo({ top: 0, behavior: "smooth" });
          }}
          style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: tokens.purpleGradient,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: `0 6px 18px ${tokens.purpleGlow}`,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff">
              <path d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.5 8 12 11.82 4.5 8 12 4.18zM4 9.84l7 3.62v8.04l-7-3.62V9.84zm9 11.66v-8.04l7-3.62v8.04l-7 3.62z" />
            </svg>
          </div>
          <span
            style={{
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              color: tokens.text,
            }}
          >
            AIVO
          </span>
        </a>

        <div
          style={{
            display: "flex",
            gap: 32,
            alignItems: "center",
            position: "absolute",
            left: "50%",
            transform: "translateX(-50%)",
          }}
          className="enterprise-nav-center"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => scrollToHash(e, item.href)}
              style={{
                fontSize: 14,
                color: tokens.textMuted,
                textDecoration: "none",
                fontWeight: 500,
                transition: "color 0.2s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = tokens.text)}
              onMouseLeave={(e) => (e.currentTarget.style.color = tokens.textMuted)}
            >
              {item.label}
            </a>
          ))}
        </div>

        <motion.button
          className="nav-cta"
          onClick={onCTAClick}
          initial={false}
          // DEFAULT: white button + soft blue-purple glow halo
          // HOVER: lift + glow a touch stronger
          // PRESSED: near-black button, white text, glow softens
          whileHover={{
            y: -1,
            boxShadow:
              "0 0 0 1px var(--et-border-strong), 0 8px 26px rgba(var(--et-accent-rgb),0.32)",
          }}
          whileTap={{
            scale: 0.97,
            backgroundColor: "#0c0c0f",
            color: "#ffffff",
            boxShadow:
              "0 0 0 1px var(--et-border-strong), 0 4px 16px rgba(var(--et-accent-rgb),0.16)",
          }}
          transition={{ duration: 0.22, ease: tokens.easeOut }}
          style={{
            padding: "10px 20px",
            borderRadius: 999,
            background: "var(--et-surface)",
            border: "none",
            color: "var(--et-text)",
            fontSize: 14,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "inherit",
            boxShadow:
              "0 0 0 1px var(--et-border-strong), 0 6px 22px rgba(var(--et-accent-rgb),0.22)",
          }}
        >
          {t("登录", "Login")}
        </motion.button>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .enterprise-nav-center { display: none !important; }
        }
        @media (max-width: 640px) {
          /* Always show blurred backdrop on mobile so content underneath stays legible */
          .enterprise-nav-mobile {
            background: rgba(var(--et-ink-rgb),0.04) !important;
            backdrop-filter: blur(18px) saturate(140%) !important;
            -webkit-backdrop-filter: blur(18px) saturate(140%) !important;
            border-bottom: 1px solid var(--et-border) !important;
          }
          .enterprise-nav-mobile > div { padding: 12px 16px !important; }
          .enterprise-nav-mobile .nav-cta { padding: 8px 16px !important; font-size: 13px !important; }
        }
      `}</style>
    </motion.nav>
  );
}
