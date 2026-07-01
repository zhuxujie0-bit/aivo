'use client';

import { useState } from 'react';
import { useI18n } from '@/components/uiPrefs';

interface CreateHeroProps {
  mode: 'image' | 'video' | 'agent';
  onModeChange: (m: 'image' | 'video' | 'agent') => void;
}

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = 'var(--et-accent)';
const GRADIENT = 'linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))';

const KEYFRAMES = `
@keyframes heroRainbowDrift {
  0%   { transform: translateX(-50%) translateY(0)    scale(1);   opacity: .85; }
  50%  { transform: translateX(-50%) translateY(-6px) scale(1.04); opacity: 1;  }
  100% { transform: translateX(-50%) translateY(0)    scale(1);   opacity: .85; }
}
@keyframes heroStarTwinkle {
  0%, 100% { opacity: .3; transform: scale(.7); }
  50%      { opacity: 1;  transform: scale(1.1); }
}
@keyframes heroTabGlow {
  0%, 100% { box-shadow: 0 0 24px rgba(var(--et-accent-rgb),.55), 0 0 8px rgba(var(--et-accent-rgb),.4); }
  50%      { box-shadow: 0 0 34px rgba(var(--et-accent-rgb),.75), 0 0 14px rgba(var(--et-accent-rgb),.55); }
}
@keyframes heroPromoSheen {
  0%   { transform: translateX(-120%); }
  100% { transform: translateX(220%); }
}
@keyframes heroBeamPulse {
  0%, 100% { opacity: .7; transform: translateX(-50%) scaleX(.96); }
  50%      { opacity: 1;  transform: translateX(-50%) scaleX(1); }
}
@keyframes heroBrandFlow { to { background-position: 300% 50%; } }
.hero-brand {
  background: linear-gradient(90deg,#7b5aff 0%,#22d3ee 22%,#a855f7 45%,#ff6bd6 65%,#7b5aff 100%);
  background-size: 300% 100%;
  -webkit-background-clip: text; background-clip: text;
  -webkit-text-fill-color: transparent; color: transparent;
  animation: heroBrandFlow 6s linear infinite;
}
`;

// A few star/particle dots scattered across the rainbow band.
const STARS = [
  { left: '18%', top: '38%', size: 3, delay: '0s' },
  { left: '34%', top: '64%', size: 2, delay: '.6s' },
  { left: '47%', top: '30%', size: 4, delay: '1.1s' },
  { left: '58%', top: '70%', size: 2, delay: '.3s' },
  { left: '69%', top: '42%', size: 3, delay: '1.4s' },
  { left: '80%', top: '58%', size: 2, delay: '.9s' },
];

export default function CreateHero({ mode, onModeChange }: CreateHeroProps) {
  const [promoOpen, setPromoOpen] = useState(true);
  const { t } = useI18n();

  return (
    <div style={{ position: 'relative', width: '100%', fontFamily: FONT }}>
      <style>{KEYFRAMES}</style>

      {/* 1. Dismissable promo bar
          Full-bleed: the page wraps this in a maxWidth:1280 + padding:0 24px
          container (agent/create/page.tsx), which would leave white gutters on
          both sides. Break out to fill the whole content area (viewport minus the
          85px sidebar). The scroll container has overflowX:hidden, so no h-scroll. */}
      {promoOpen && (
        <div
          style={{
            /* Anchor to the content area (85px sidebar → left edge at viewport 85px).
               marginLeft pulls back from the centered maxWidth:1280 wrapper to that
               edge; width fills the rest of the viewport. */
            position: 'relative',
            width: 'calc(100vw - 85px)',
            maxWidth: 'calc(100vw - 85px)',
            marginLeft: 'min(-24px, calc(658.5px - 50vw))',
            minHeight: 38,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '8px 44px',
            background: 'linear-gradient(90deg,#ff5e8a 0%,#ff7a59 50%,#ffb347 100%)',
            color: '#fff',
            fontSize: 13,
            fontWeight: 500,
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          {/* sheen sweep */}
          <span
            aria-hidden
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '40%',
              height: '100%',
              background:
                'linear-gradient(90deg,transparent,rgba(var(--et-ink-rgb),.35),transparent)',
              animation: 'heroPromoSheen 4s cubic-bezier(.4,0,.2,1) infinite',
              pointerEvents: 'none',
            }}
          />
          <span style={{ position: 'relative', textAlign: 'center', lineHeight: 1.4 }}>
            {t("重磅上新 AIVO AI 视频公测 · 主图 ✦ 种草视频零门槛一键生成", "New: AIVO AI Video Beta · Hero + Viral Videos generated in one click")}
          </span>
          <button
            type="button"
            aria-label={t("关闭公告", "Dismiss")}
            onClick={() => setPromoOpen(false)}
            style={{
              position: 'absolute',
              right: 14,
              top: '50%',
              transform: 'translateY(-50%)',
              width: 22,
              height: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 999,
              border: 'none',
              background: 'rgba(var(--et-ink-rgb),.18)',
              color: '#fff',
              fontSize: 14,
              lineHeight: 1,
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Hero content area */}
      <div
        style={{
          position: 'relative',
          paddingTop: 64,
          paddingBottom: 8,
          textAlign: 'center',
          overflow: 'visible',
        }}
      >
        {/* 2. Hero title */}
        <h1
          style={{
            margin: 0,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 6,
            lineHeight: 1.1,
            fontWeight: 700,
          }}
        >
          <span
            className="hero-brand"
            style={{
              fontSize: 44,
              fontWeight: 300,
              letterSpacing: '-0.5px',
            }}
          >
            AIVO
          </span>
          <span
            style={{
              fontSize: 44,
              fontWeight: 700,
              color: 'var(--et-text)',
              letterSpacing: '1px',
            }}
          >
            {t("超级AIGC智能体", "Super AIGC Agent")}
          </span>
        </h1>

        {/* 4. Mode tabs row */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            marginTop: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          {(['image', 'video', 'agent'] as const).map((m) => {
            const active = mode === m;
            const label = m === 'image' ? t('图片创作', 'Images') : m === 'video' ? t('视频创作', 'Videos') : t('智能体模式', 'Agent');
            return (
              <button
                key={m}
                type="button"
                onClick={() => onModeChange(m)}
                style={{
                  position: 'relative',
                  width: 146,
                  height: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 16,
                  fontWeight: 300,
                  fontFamily: FONT,
                  color: active ? '#fff' : 'rgba(var(--et-ink-rgb),.5)',
                  background: active ? GRADIENT : 'transparent',
                  animation: active ? 'heroTabGlow 3s ease-in-out infinite' : 'none',
                  transition: 'color .2s ease',
                }}
              >
                {active && m !== 'agent' && (
                  <span
                    aria-hidden
                    style={{
                      fontSize: 18,
                      lineHeight: 1,
                      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))',
                    }}
                  >
                    {m === 'image' ? '🦄' : '🎬'}
                  </span>
                )}
                {m === 'agent' && (
                  <span
                    aria-hidden
                    style={{ display: 'inline-flex', lineHeight: 1, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' }}
                  >
                    <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
                <span>{label}</span>
                {m === 'agent' && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      lineHeight: 1,
                      padding: '2px 5px',
                      borderRadius: 4,
                      marginLeft: 1,
                      color: '#fff',
                      background: active ? 'rgba(var(--et-ink-rgb),.22)' : PURPLE,
                    }}
                  >
                    beta
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 3. Rainbow band decoration (behind, below the title) */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            left: '50%',
            top: -140,
            transform: 'translateX(-50%)',
            width: '120%',
            height: 360,
            zIndex: -1,
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          {/* soft glow halo */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 0,
              transform: 'translateX(-50%)',
              width: '100%',
              height: 220,
              background:
                'radial-gradient(55% 100% at 50% 100%, rgba(123,90,255,.7) 0%, rgba(80,110,255,.42) 38%, rgba(200,120,255,.16) 68%, transparent 100%)',
              filter: 'blur(46px)',
              animation: 'heroRainbowDrift 9s ease-in-out infinite',
            }}
          />
          {/* bright horizontal light beam (the Flyelep streak) */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 14,
              transform: 'translateX(-50%)',
              width: '78%',
              height: 3,
              borderRadius: 999,
              background:
                'linear-gradient(90deg, transparent 0%, rgba(123,90,255,.0) 8%, rgba(150,120,255,.9) 35%, rgba(120,170,255,1) 50%, rgba(190,130,255,.9) 65%, transparent 92%)',
              filter: 'blur(.5px)',
              boxShadow: '0 0 22px 4px rgba(130,120,255,.55)',
              animation: 'heroBeamPulse 6s ease-in-out infinite',
            }}
          />
          {/* star/particle dots */}
          {STARS.map((s, i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                left: s.left,
                top: s.top,
                width: s.size,
                height: s.size,
                borderRadius: 999,
                background: '#fff',
                boxShadow: '0 0 6px rgba(var(--et-ink-rgb),.8)',
                animation: `heroStarTwinkle 2.4s ease-in-out ${s.delay} infinite`,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
