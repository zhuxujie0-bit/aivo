"use client";

import { motion } from "framer-motion";
import { SectionContainer, FadeUp } from "./shared/SectionContainer";
import { PLATFORMS, TESTIMONIALS, PlatformLogo, Testimonial, COPY } from "./shared/data";
import { tokens } from "./shared/tokens";
import { GlowCard, GLOW_GRADIENTS } from "./shared/GlowCard";

export function TrustSection() {
  return (
    <SectionContainer id="trust" theme="dark" style={{ background: tokens.bgDeeper }}>
      <FadeUp>
        <div style={{ textAlign: "center", marginBottom: 80 }}>
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              letterSpacing: 3,
              textTransform: "uppercase",
              color: tokens.textSubtle,
              marginBottom: 18,
            }}
          >
            {COPY.trust.eyebrowPlatforms}
          </div>
          <h2
            style={{
              fontSize: "clamp(38px, 5.4vw, 60px)",
              fontWeight: 600,
              lineHeight: 1.1,
              letterSpacing: "-0.035em",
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
        @keyframes platformMarqueeLeft {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        @keyframes platformMarqueeRight {
          from { transform: translateX(-50%); }
          to { transform: translateX(0); }
        }
        .platform-marquee {
          --platform-fade: 96px;
          -webkit-mask-image: linear-gradient(to right, transparent 0, #000 var(--platform-fade), #000 calc(100% - var(--platform-fade)), transparent 100%);
          mask-image: linear-gradient(to right, transparent 0, #000 var(--platform-fade), #000 calc(100% - var(--platform-fade)), transparent 100%);
        }
        .platform-marquee-track {
          display: flex;
          width: max-content;
          gap: 14px;
          will-change: transform;
        }
        .platform-marquee-track.row-left {
          animation: platformMarqueeLeft 34s linear infinite;
        }
        .platform-marquee-track.row-right {
          animation: platformMarqueeRight 34s linear infinite;
        }
        .platform-marquee:hover .platform-marquee-track {
          animation-play-state: paused;
        }
        .platform-marquee-item {
          flex: 0 0 auto;
          width: 168px;
        }
        @media (max-width: 560px) {
          .platform-marquee { --platform-fade: 40px; }
          .platform-marquee-track.row-left,
          .platform-marquee-track.row-right { animation-duration: 26s; }
          .platform-marquee-item { width: 140px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .platform-marquee-track.row-left,
          .platform-marquee-track.row-right { animation: none; }
        }
      `}</style>
      <FadeUp delay={0.1}>
        <div className="platform-marquee" style={{ overflow: "hidden", margin: "0 auto 96px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="platform-marquee-track row-left">
            {[...PLATFORMS, ...PLATFORMS].map((p, i) => (
              <div className="platform-marquee-item" key={`pl-${p.name}-${i}`} aria-hidden={i >= PLATFORMS.length}>
                <PlatformTile platform={p} gradient={GLOW_GRADIENTS[i % GLOW_GRADIENTS.length]} />
              </div>
            ))}
          </div>
          <div className="platform-marquee-track row-right">
            {[...PLATFORMS, ...PLATFORMS].map((p, i) => (
              <div className="platform-marquee-item" key={`pr-${p.name}-${i}`} aria-hidden={i >= PLATFORMS.length}>
                <PlatformTile platform={p} gradient={GLOW_GRADIENTS[(i + 1) % GLOW_GRADIENTS.length]} />
              </div>
            ))}
          </div>
        </div>
      </FadeUp>

      <FadeUp delay={0.2}>
        <div style={{ marginBottom: 36, textAlign: "center" }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 2,
              textTransform: "uppercase",
              color: tokens.textSubtle,
              marginBottom: 10,
            }}
          >
            {COPY.trust.eyebrowVoices}
          </div>
          <h3
            style={{
              fontSize: "clamp(24px, 3vw, 34px)",
              fontWeight: 600,
              color: tokens.text,
              margin: 0,
              letterSpacing: "-0.035em",
            }}
          >
            {COPY.trust.titleVoices}
          </h3>
        </div>
      </FadeUp>

      <style>{`
        @keyframes trustMarquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .trust-marquee {
          --trust-fade: 96px;
          -webkit-mask-image: linear-gradient(to right, transparent 0, #000 var(--trust-fade), #000 calc(100% - var(--trust-fade)), transparent 100%);
          mask-image: linear-gradient(to right, transparent 0, #000 var(--trust-fade), #000 calc(100% - var(--trust-fade)), transparent 100%);
        }
        .trust-marquee-track {
          display: flex;
          width: max-content;
          gap: 18px;
          animation: trustMarquee 38s linear infinite;
          will-change: transform;
        }
        .trust-marquee:hover .trust-marquee-track {
          animation-play-state: paused;
        }
        .trust-marquee-item {
          flex: 0 0 auto;
          width: 360px;
          max-width: 82vw;
        }
        @media (max-width: 560px) {
          .trust-marquee { --trust-fade: 40px; }
          .trust-marquee-track { animation-duration: 30s; }
          .trust-marquee-item { width: 300px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .trust-marquee-track { animation: none; }
        }
      `}</style>
      <FadeUp delay={0.1}>
        <div className="trust-marquee" style={{ overflow: "hidden" }}>
          <div className="trust-marquee-track">
            {[...TESTIMONIALS, ...TESTIMONIALS].map((tm, i) => (
              <div className="trust-marquee-item" key={`${tm.attribution}-${i}`} aria-hidden={i >= TESTIMONIALS.length}>
                <TestimonialCard testimonial={tm} gradient={GLOW_GRADIENTS[i % GLOW_GRADIENTS.length]} />
              </div>
            ))}
          </div>
        </div>
      </FadeUp>
    </SectionContainer>
  );
}

function PlatformTile({ platform, gradient }: { platform: PlatformLogo; gradient: string }) {
  return (
    <GlowCard
      gradient={gradient}
      radius={14}
      glowBlur={22}
      glowOpacity={0.28}
      hoverLift={-3}
      cardBg={tokens.card}
      style={{
        aspectRatio: "1.4 / 1",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 14,
      }}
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
    </GlowCard>
  );
}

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
          background: `linear-gradient(var(--et-surface), var(--et-surface)) padding-box, ${gradient} border-box`,
          boxShadow: "0 16px 40px -24px rgba(38,49,107,0.28)",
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
              borderTop: `1px solid ${tokens.border}`,
              paddingTop: 16,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            {testimonial.avatar && (
              <motion.div
                variants={{
                  rest: { scale: 1, rotate: 0, boxShadow: "0 4px 12px rgba(var(--et-accent-rgb),0.22)" },
                  hover: { scale: 1.12, rotate: -4, boxShadow: "0 8px 22px rgba(var(--et-accent-rgb),0.45)" },
                }}
                transition={{ type: "spring", stiffness: 300, damping: 16 }}
                style={{
                  position: "relative",
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  overflow: "hidden",
                  border: "1px solid rgba(var(--et-accent-rgb),0.32)",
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
                      "linear-gradient(105deg, transparent 0%, rgba(var(--et-ink-rgb),0.6) 50%, transparent 100%)",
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
