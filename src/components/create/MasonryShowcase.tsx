'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SHOWCASE, type ShowcaseCard } from '@/lib/showcase-content';

/* ── tokens ── */
const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = 'var(--et-accent)';

type FilterKind = 'image' | 'video';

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
  const videoRef = useRef<HTMLVideoElement>(null);

  const onEnter = () => {
    setHover(true);
    const v = videoRef.current;
    if (v) { v.play().catch(() => {}); }
  };
  const onLeave = () => {
    setHover(false);
    const v = videoRef.current;
    if (v) { v.pause(); v.currentTime = 0; }
  };

  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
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

      {card.videoSrc && (
        <video
          ref={videoRef}
          src={card.videoSrc}
          poster={card.src}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: hover ? 1 : 0,
            transition: 'opacity .35s ease',
            zIndex: 2,
            pointerEvents: 'none',
          }}
        />
      )}

      {card.video && !hover && <PlayBadge />}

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
  // Admin-configurable cards (showcase_content CMS). Start with the seed defaults
  // so SSR/first paint shows the gallery immediately; swap in the live config when
  // /api/showcase responds. On any error we simply keep the defaults.
  const [cards, setCards] = useState<ShowcaseCard[]>(DEFAULT_SHOWCASE);

  useEffect(() => {
    let alive = true;
    fetch('/api/showcase')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        const next = d?.cards;
        if (alive && Array.isArray(next) && next.length > 0) setCards(next);
      })
      .catch(() => {/* keep DEFAULT_SHOWCASE */});
    return () => {
      alive = false;
    };
  }, []);

  const visible =
    filter === 'video'
      ? cards.filter((c) => c.video)
      : cards.filter((c) => !c.video);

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
          color: rgba(var(--et-ink-rgb),.5);
          transition: color .2s ease, background .2s ease;
        }
        .ms-tab:hover { color: #fff; }
        .ms-tab--active {
          color: #fff;
          background: rgba(var(--et-ink-rgb),.1);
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
        {visible.map((card, i) => (
          <Card key={`${card.src}-${i}`} card={card} />
        ))}
      </div>
    </section>
  );
}
