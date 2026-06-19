"use client";

import { motion } from "framer-motion";
import { SectionContainer, FadeUp } from "./shared/SectionContainer";
import { PLATFORMS, TESTIMONIALS, PlatformLogo, Testimonial, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";

export function TrustSection() {
  return (
    <SectionContainer id="trust" theme="dark" style={{ background: tokens.bgDeeper }}>
      <FadeUp>
        <div style={{ textAlign: "center", marginBottom: 64 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: 3,
              color: tokens.purpleSoft,
              marginBottom: 14,
            }}
          >
            {COPY.trust.eyebrowPlatforms}
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: "-0.02em",
              margin: 0,
              color: tokens.text,
            }}
          >
            {COPY.trust.titlePlatforms}
          </h2>
          <p
            style={{
              fontSize: "clamp(15px, 1.4vw, 18px)",
              color: tokens.textMuted,
              margin: "16px auto 0",
              maxWidth: 720,
              lineHeight: 1.7,
            }}
          >
            {COPY.trust.subPlatforms}
          </p>
        </div>
      </FadeUp>

      <style>{`
        @media (max-width: 560px) {
          .platform-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
      `}</style>
      <FadeUp delay={0.1}>
        <div
          className="platform-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 14,
            maxWidth: 720,
            margin: "0 auto 96px",
          }}
        >
          {PLATFORMS.map((p) => (
            <PlatformTile key={p.name} platform={p} />
          ))}
        </div>
      </FadeUp>

      <FadeUp delay={0.2}>
        <div style={{ marginBottom: 36, textAlign: "center" }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 2,
              color: tokens.purpleSoft,
              marginBottom: 10,
            }}
          >
            {COPY.trust.eyebrowVoices}
          </div>
          <h3
            style={{
              fontSize: "clamp(24px, 3vw, 34px)",
              fontWeight: 800,
              color: tokens.text,
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            {COPY.trust.titleVoices}
          </h3>
        </div>
      </FadeUp>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 18,
        }}
      >
        {TESTIMONIALS.map((tm, i) => (
          <FadeUp key={tm.attribution} delay={i * 0.08}>
            <TestimonialCard testimonial={tm} gradient={TESTIMONIAL_GRADIENTS[i % TESTIMONIAL_GRADIENTS.length]} />
          </FadeUp>
        ))}
      </div>
    </SectionContainer>
  );
}

function PlatformTile({ platform }: { platform: PlatformLogo }) {
  return (
    <motion.div
      whileHover={{ y: -3, borderColor: "rgba(107,78,255,0.4)" }}
      transition={{ duration: 0.25, ease: tokens.easeOut }}
      style={{
        aspectRatio: "1.4 / 1",
        borderRadius: 14,
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.07)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 14,
      }}
      title={platform.name}
    >
      {platform.iconSrc ? (
        <img
          src={platform.iconSrc}
          width={40}
          height={40}
          style={{ borderRadius: 8, display: "block", objectFit: "cover" }}
          alt={platform.name}
        />
      ) : (
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 8,
            background: `${platform.brandColor}26`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {platform.path ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill={platform.brandColor === "#0a0a0a" ? "#fff" : platform.brandColor}>
              <path d={platform.path} />
            </svg>
          ) : (
            <span style={{ fontSize: 13, fontWeight: 700, color: platform.brandColor, letterSpacing: 0.5 }}>
              {platform.mark}
            </span>
          )}
        </div>
      )}
      <div style={{ fontSize: 12, fontWeight: 500, color: tokens.textMuted, textAlign: "center" }}>{platform.name}</div>
    </motion.div>
  );
}

// On-brand glowing gradients for the testimonial cards (purple / blue / cyan family).
const TESTIMONIAL_GRADIENTS = [
  "linear-gradient(137deg, #6B4EFF 0%, #9B6BFF 45%, #5FDFDF 100%)",
  "linear-gradient(137deg, #3B82F6 0%, #9B6BFF 45%, #E0AEFF 100%)",
  "linear-gradient(137deg, #5FDFDF 0%, #3B82F6 45%, #6B4EFF 100%)",
] as const;

function TestimonialCard({ testimonial, gradient }: { testimonial: Testimonial; gradient: string }) {
  return (
    <div className="group" style={{ position: "relative", height: "100%" }}>
      {/* Soft glow behind the card */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 28,
          background: gradient,
          filter: "blur(45px)",
          opacity: 0.45,
          pointerEvents: "none",
        }}
      />

      {/* Foreground card with gradient border via background-clip */}
      <motion.div
        initial="rest"
        animate="rest"
        whileHover="hover"
        variants={{ rest: { y: 0 }, hover: { y: -3 } }}
        transition={{ duration: 0.25, ease: tokens.easeOut }}
        style={{
          position: "relative",
          zIndex: 1,
          height: "100%",
          borderRadius: 28,
          border: "1.5px solid transparent",
          background: `linear-gradient(#12121e, #0d0d18) padding-box, ${gradient} border-box`,
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: 28,
            height: "100%",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill={tokens.purpleSoft}
            opacity={0.42}
            style={{ marginBottom: 16 }}
            aria-hidden
          >
            <path d="M6 7h4v4H8c0 2 1 3 3 3v3c-3 0-5-2-5-5V7zm10 0h4v4h-2c0 2 1 3 3 3v3c-3 0-5-2-5-5V7z" />
          </svg>

          <p
            style={{
              fontSize: 15,
              lineHeight: 1.75,
              color: tokens.text,
              fontWeight: 400,
              margin: 0,
              marginBottom: 20,
              flex: 1,
            }}
          >
            {testimonial.quote}
          </p>

          <div
            style={{
              borderTop: "1px solid rgba(255,255,255,0.06)",
              paddingTop: 16,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            {testimonial.avatar && (
              <motion.div
                variants={{
                  rest: { scale: 1, rotate: 0, boxShadow: "0 4px 12px rgba(107,78,255,0.22)" },
                  hover: { scale: 1.12, rotate: -4, boxShadow: "0 8px 22px rgba(107,78,255,0.45)" },
                }}
                transition={{ type: "spring", stiffness: 300, damping: 16 }}
                style={{
                  position: "relative",
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  overflow: "hidden",
                  border: "1px solid rgba(107,78,255,0.32)",
                  flexShrink: 0,
                }}
              >
                <img
                  src={testimonial.avatar}
                  alt={testimonial.attribution}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                {/* Shimmer sweep on hover */}
                <motion.div
                  aria-hidden
                  variants={{
                    rest: { x: "-160%", skewX: -18, opacity: 0 },
                    hover: { x: "200%", skewX: -18, opacity: 1 },
                  }}
                  transition={{ duration: 0.8, ease: "easeInOut" }}
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: "70%",
                    background:
                      "linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.6) 50%, transparent 100%)",
                    pointerEvents: "none",
                  }}
                />
              </motion.div>
            )}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: tokens.text }}>{testimonial.attribution}</div>
              <div style={{ fontSize: 12, color: tokens.textFaint, marginTop: 2 }}>来自真实卖家反馈</div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
