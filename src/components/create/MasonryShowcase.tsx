'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SHOWCASE, type ShowcaseCard } from '@/lib/showcase-content';
import showcaseManifest from '../../../public/showcase/manifest.json';

/* ── tokens ── */
const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = 'var(--et-accent)';
const CASE_PREVIEW_MAX_HEIGHT = 'calc(100dvh - 170px)';

type FilterKind = 'image' | 'video';

const TABS: { key: FilterKind; label: string }[] = [
  { key: 'image', label: '图片' },
  { key: 'video', label: '视频' },
];

function useDeferredImageLoad(priority: boolean) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState(priority);

  useEffect(() => {
    if (priority || shouldLoad) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldLoad(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '260px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [priority, shouldLoad]);

  return { hostRef, shouldLoad };
}

type ShowcaseManifestItem = {
  title?: string;
  platform?: string;
  ratio?: string;
  brief?: string;
  main?: string;
  preview?: string;
  longSeq?: string[];
  prompt?: string;
};

const INITIAL_CASE_CARDS: ShowcaseCard[] = (Array.isArray(showcaseManifest) ? showcaseManifest : [])
  .filter((g: ShowcaseManifestItem) => g.platform !== '拼多多')
  .filter((g: ShowcaseManifestItem) => g.main && Array.isArray(g.longSeq) && g.longSeq.length)
  .map((g: ShowcaseManifestItem) => ({
    src: (g.preview || g.main) as string,
    ratio: g.ratio === '1:1' ? 1.0 : g.ratio === '9:16' ? 0.5625 : 0.75,
    caption: g.title,
    longSeq: g.longSeq,
    brief: g.brief,
    prompt: g.prompt,
    platform: g.platform,
  }));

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

function Card({ card, onOpen, prioritized = false }: { card: ShowcaseCard; onOpen?: (c: ShowcaseCard) => void; prioritized?: boolean }) {
  const [hover, setHover] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [src, setSrc] = useState(card.src);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const isCase = Array.isArray(card.longSeq) && card.longSeq.length > 0;
  const { hostRef, shouldLoad } = useDeferredImageLoad(prioritized);

  useEffect(() => {
    setSrc(card.src);
    setLoaded(false);
  }, [card.src]);

  useEffect(() => {
    if (!shouldLoad) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [shouldLoad, src]);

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
      ref={hostRef}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={isCase ? () => onOpen?.(card) : undefined}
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
      {isCase ? (
        // 案例卡: 首屏只渲染一张静态长预览图，避免 5~7 张图逐段加载
        <div style={{ position: 'relative', display: 'block', width: '100%', height: CASE_PREVIEW_MAX_HEIGHT, overflow: 'hidden' }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(180deg, rgba(255,255,255,.06) 0%, rgba(255,255,255,.02) 100%)',
              opacity: loaded ? 0 : 1,
              transition: 'opacity .35s ease',
            }}
          />
          {shouldLoad && (
            <img
              ref={imgRef}
              src={src}
              alt={card.caption || ''}
              loading={prioritized ? 'eager' : 'lazy'}
              fetchPriority={prioritized ? 'high' : 'auto'}
              draggable={false}
              onLoad={() => setLoaded(true)}
              onError={() => {
                const fallback = card.longSeq?.[0];
                if (fallback && src !== fallback) setSrc(fallback);
              }}
              style={{
                display: 'block',
                width: '100%',
                opacity: loaded ? 1 : 0,
                transform: loaded ? 'scale(1)' : 'scale(1.012)',
                filter: loaded ? 'blur(0px)' : 'blur(8px)',
                transition: 'opacity .35s ease, transform .45s ease, filter .45s ease',
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              inset: 'auto 0 0 0',
              height: 92,
              background: 'linear-gradient(180deg, rgba(9,8,18,0) 0%, rgba(9,8,18,.74) 55%, rgba(9,8,18,.96) 100%)',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 12,
              right: 12,
              bottom: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              zIndex: 3,
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#fff',
                textShadow: '0 1px 3px rgba(0,0,0,.45)',
              }}
            >
              查看完整案例
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '4px 9px',
                borderRadius: 999,
                background: 'rgba(255,255,255,.14)',
                color: '#fff',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              {Math.max(1, card.longSeq?.length ?? 1)} 张
            </span>
          </div>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'block',
              width: '100%',
              aspectRatio: card.ratio,
              background: 'linear-gradient(180deg, rgba(255,255,255,.06) 0%, rgba(255,255,255,.02) 100%)',
              opacity: loaded ? 0 : 1,
              transition: 'opacity .35s ease',
            }}
          />
          {shouldLoad && (
            <img
              ref={imgRef}
              src={src}
              alt={card.caption || ''}
              loading={prioritized ? 'eager' : 'lazy'}
              fetchPriority={prioritized ? 'high' : 'auto'}
              onLoad={() => setLoaded(true)}
              draggable={false}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                aspectRatio: card.ratio,
                objectFit: 'cover',
                opacity: loaded ? 1 : 0,
                transform: loaded ? 'scale(1)' : 'scale(1.012)',
                filter: loaded ? 'blur(0px)' : 'blur(8px)',
                transition: 'opacity .35s ease, transform .45s ease, filter .45s ease',
                // fallback for browsers without aspect-ratio: img keeps natural size
              }}
            />
          )}
        </>
      )}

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

      {isCase && card.platform && (
        <span style={{ position: 'absolute', top: 10, left: 10, zIndex: 3, fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 999, background: 'rgba(0,0,0,.5)', color: '#fff', backdropFilter: 'blur(4px)', pointerEvents: 'none' }}>{card.platform}</span>
      )}
      {isCase && hover && (
        <span style={{ position: 'absolute', top: 10, right: 10, zIndex: 3, fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: PURPLE, color: '#fff', pointerEvents: 'none' }}>✦ 做同款</span>
      )}

      {/* dark overlay on hover — 仅普通卡;案例卡是长图,不加全幅遮罩 */}
      {!isCase && (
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
      )}

      {!isCase && card.caption && (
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
  // 真实生成的案例集（public/showcase/manifest.json）→ 注入「图片」tab 前排，点开灯箱「做同款」。
  const [caseCards] = useState<ShowcaseCard[]>(INITIAL_CASE_CARDS);
  const [active, setActive] = useState<ShowcaseCard | null>(null);
  const [showFull, setShowFull] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setActive(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
      : caseCards.length ? caseCards : cards.filter((c) => !c.video);

  return (
    <section style={{ width: '100%', fontFamily: FONT }}>
      <style>{`
        .ms-masonry {
          column-count: 4;
          column-gap: 16px;
        }
        .ms-case-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          column-count: initial;
        }
        .ms-case-grid > * { margin-bottom: 0 !important; }
        @media (min-width: 1900px) { .ms-masonry { column-count: 5; } }
        @media (min-width: 1900px) { .ms-case-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
        @media (max-width: 1280px) { .ms-masonry { column-count: 3; } }
        @media (max-width: 1280px) { .ms-case-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 960px)  { .ms-masonry { column-count: 3; } }
        @media (max-width: 960px)  { .ms-case-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 680px)  { .ms-masonry { column-count: 2; } }
        @media (max-width: 680px)  { .ms-case-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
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
      <div className={`ms-masonry${filter === 'image' && caseCards.length ? ' ms-case-grid' : ''}`}>
        {visible.map((card, i) => (
          <Card
            key={`${card.src}-${i}`}
            card={card}
            prioritized={i < 6}
            onOpen={(c) => { setActive(c); setShowFull(false); }}
          />
        ))}
      </div>

      {/* 案例灯箱:长图(主图+详情段) + 提示词 + 做同款 */}
      {active && (
        <div
          onClick={() => setActive(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.82)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', overflow: 'auto', padding: '40px 20px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 24, maxWidth: 940, width: '100%', alignItems: 'flex-start' }}>
            {/* 长图列 — 手机画框 */}
            <div style={{ width: 360, flexShrink: 0, borderRadius: 20, overflow: 'hidden', border: '8px solid var(--et-surface-2)', boxShadow: '0 20px 60px rgba(0,0,0,.6)', background: '#000' }}>
              {(active.longSeq ?? []).map((src, i) => (
                <img key={i} src={src} alt="" style={{ width: '100%', display: 'block' }} />
              ))}
            </div>
            {/* 信息面板 */}
            <div style={{ flex: 1, minWidth: 240, position: 'sticky', top: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {active.platform && <span style={{ fontSize: 12, padding: '3px 11px', borderRadius: 999, background: PURPLE, color: '#fff', fontWeight: 600 }}>{active.platform}</span>}
                <button onClick={() => setActive(null)} style={{ all: 'unset', cursor: 'pointer', width: 34, height: 34, borderRadius: 999, background: 'var(--et-surface-2)', color: 'var(--et-text-muted)', textAlign: 'center', lineHeight: '34px', fontSize: 18, marginLeft: 'auto' }}>✕</button>
              </div>
              <h2 style={{ margin: '14px 0 4px', fontSize: 22, fontWeight: 800, color: '#fff' }}>{active.caption}</h2>
              <div style={{ fontSize: 12, color: 'var(--et-text-muted)' }}>主图 + {Math.max(0, (active.longSeq?.length ?? 1) - 1)} 段详情</div>

              <div style={{ marginTop: 18, background: 'var(--et-surface-1)', border: '1px solid var(--et-border)', borderRadius: 14, padding: 16 }}>
                <div style={{ fontSize: 12, color: 'var(--et-text-muted)', marginBottom: 8 }}>提示词</div>
                <div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--et-text)' }}>{active.brief}</div>
                {active.prompt && (
                  <>
                    <button onClick={() => setShowFull((v) => !v)} style={{ all: 'unset', cursor: 'pointer', marginTop: 12, fontSize: 12, color: PURPLE }}>
                      {showFull ? '▲ 收起完整提示词' : '▼ 查看完整提示词（含扩写）'}
                    </button>
                    {showFull && (
                      <pre style={{ marginTop: 10, whiteSpace: 'pre-wrap', fontFamily: FONT, fontSize: 12.5, lineHeight: 1.65, color: 'var(--et-text-muted)', maxHeight: 360, overflow: 'auto' }}>{active.prompt}</pre>
                    )}
                  </>
                )}
              </div>

              <a
                href={`/agent/inspiration?from=create&mode=image&prompt=${encodeURIComponent(active.brief ?? active.caption ?? '')}`}
                style={{ display: 'block', marginTop: 18, textAlign: 'center', padding: '13px', borderRadius: 12, background: PURPLE, color: '#fff', fontWeight: 700, fontSize: 15, textDecoration: 'none' }}
              >
                ✦ 做同款
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
