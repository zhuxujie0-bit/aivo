'use client';

import { useState } from 'react';

/* ── tokens ── */
const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = '#6B4EFF';

type FilterKind = 'image' | 'video';

interface ShowcaseCard {
  src: string;
  /** natural aspect ratio (w/h) — drives the staggered column heights */
  ratio: number;
  caption?: string;
  /** if true, shows a play badge and appears under the 视频 filter */
  video?: boolean;
}

/* ~15 cards with varying aspect ratios for a Pinterest waterfall.
   Mixed captions (English marketing copy) to match scroll-clean.jpeg. */
const CARDS: ShowcaseCard[] = [
  { src: '/enterprise/v1-showcase-studio-scene.jpg', ratio: 1.6, caption: '极简美学，沉浸生活。', video: true },
  { src: '/enterprise/v2-detail-garment.jpg', ratio: 1.0, caption: 'Perfect for pear-shaped bodies.' },
  { src: '/enterprise/v1-hero-product.jpg', ratio: 0.72, caption: 'The sound of pure joy.' },
  { src: '/enterprise/v3-tool-upscale.jpg', ratio: 0.62, caption: 'This is a butter primer.' },
  { src: '/enterprise/v2-solution-shelf.jpg', ratio: 1.55 },
  { src: '/enterprise/v3-tool-scene.jpg', ratio: 0.92 },
  { src: '/enterprise/v2-solution-cross-border.jpg', ratio: 0.78 },
  { src: '/enterprise/v3-video-storyboard.jpg', ratio: 0.82, caption: 'Need a work buddy?', video: true },
  { src: '/enterprise/v2-solution-dropship.jpg', ratio: 1.0 },
  { src: '/enterprise/v3-tool-outpaint.jpg', ratio: 1.35 },
  { src: '/enterprise/v2-avatar-01.jpg', ratio: 0.8 },
  { src: '/enterprise/v3-reuse-note.jpg', ratio: 1.1 },
  { src: '/enterprise/v1-showcase-studio-final.jpg', ratio: 0.95 },
  { src: '/enterprise/v2-avatar-02.jpg', ratio: 0.78 },
  { src: '/enterprise/v2-solution-video.jpg', ratio: 1.45, caption: 'Cinematic in one click.', video: true },
  { src: '/create-demo/gallery/g11.png', ratio: 0.88 },
];

const TABS: { key: FilterKind; label: string }[] = [
  { key: 'image', label: '图片' },
  { key: 'video', label: '视频' },
];

function PlayBadge() {
  return (
    <div
      style={{
        position: 'absolute',
        top: 12,
        left: 12,
        width: 30,
        height: 30,
        borderRadius: '50%',
        background: 'rgba(0,0,0,.45)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 3,
        pointerEvents: 'none',
      }}
    >
      <svg width="11" height="13" viewBox="0 0 11 13" aria-hidden>
        <path d="M0 0.8 L11 6.5 L0 12.2 Z" fill="#fff" />
      </svg>
    </div>
  );
}

function Card({ card }: { card: ShowcaseCard }) {
  const [hover, setHover] = useState(false);
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        position: 'relative',
        breakInside: 'avoid',
        marginBottom: 16,
        borderRadius: 12,
        overflow: 'hidden',
        cursor: 'pointer',
        transform: hover ? 'scale(1.02)' : 'scale(1)',
        transition: 'transform .35s cubic-bezier(.2,.7,.3,1)',
        boxShadow: hover ? '0 10px 28px rgba(0,0,0,.4)' : '0 0 0 rgba(0,0,0,0)',
        display: 'block',
        width: '100%',
      }}
    >
      <img
        src={card.src}
        alt={card.caption || ''}
        loading="lazy"
        draggable={false}
        style={{
          display: 'block',
          width: '100%',
          aspectRatio: card.ratio,
          objectFit: 'cover',
          // fallback for browsers without aspect-ratio: img keeps natural size
        }}
      />

      {card.video && <PlayBadge />}

      {/* dark overlay on hover */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,.55) 100%)',
          opacity: card.caption ? 1 : hover ? 1 : 0,
          transition: 'opacity .35s ease',
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />

      {card.caption && (
        <div
          style={{
            position: 'absolute',
            left: 14,
            right: 14,
            bottom: 12,
            color: '#fff',
            fontFamily: FONT,
            fontSize: 14,
            fontWeight: 500,
            lineHeight: 1.35,
            letterSpacing: '.2px',
            textShadow: '0 1px 4px rgba(0,0,0,.5)',
            zIndex: 2,
            pointerEvents: 'none',
          }}
        >
          {card.caption}
        </div>
      )}
    </div>
  );
}

export default function MasonryShowcase() {
  const [filter, setFilter] = useState<FilterKind>('image');

  const visible =
    filter === 'video'
      ? CARDS.filter((c) => c.video)
      : CARDS.filter((c) => !c.video);

  return (
    <section style={{ width: '100%', fontFamily: FONT }}>
      <style>{`
        .ms-masonry {
          column-count: 5;
          column-gap: 16px;
        }
        @media (max-width: 1280px) { .ms-masonry { column-count: 4; } }
        @media (max-width: 960px)  { .ms-masonry { column-count: 3; } }
        @media (max-width: 680px)  { .ms-masonry { column-count: 2; } }
        .ms-masonry > * { -webkit-column-break-inside: avoid; }
        .ms-tab {
          background: none;
          border: none;
          outline: none;
          cursor: pointer;
          font-family: ${FONT};
          font-size: 15px;
          font-weight: 400;
          padding: 7px 18px;
          border-radius: 999px;
          color: rgba(255,255,255,.5);
          transition: color .2s ease, background .2s ease;
        }
        .ms-tab:hover { color: #fff; }
        .ms-tab--active {
          color: #fff;
          background: rgba(255,255,255,.1);
        }
      `}</style>

      {/* filter tabs */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 20,
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`ms-tab${filter === t.key ? ' ms-tab--active' : ''}`}
            style={
              filter === t.key
                ? { boxShadow: `inset 0 0 0 1px ${PURPLE}22` }
                : undefined
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* waterfall */}
      <div className="ms-masonry">
        {visible.map((card) => (
          <Card key={card.src} card={card} />
        ))}
      </div>
    </section>
  );
}
