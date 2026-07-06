'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/useIsMobile';
import { INTL_PLATFORMS, DOMESTIC_PLATFORMS, isIntlMarket } from '@/lib/platforms';
import { useI18n } from '@/components/uiPrefs';

/* ============================================================================
 * CreateComposer — 1:1 replica of Flyelep「创意」multi-material composer.
 * Composer card + pill row + per-pill dropdown panels + 人脸素材 modal.
 * Spec: .team/design-specs/flyelep-create-landing.md §B
 *       .team/research/flyelep2/REPORT.md §3.5 / §3.7 / §3.8
 * ==========================================================================*/

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = 'var(--et-accent)';
const GRADIENT = 'linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))';
const PANEL_BG = 'var(--et-surface-2)';
// Theme-scoped composer surfaces — see globals.css (--cc-*). Dark keeps the
// original hardcoded look 1:1; light flips to a clean near-white glass.
const PILL_BG = 'var(--cc-pill-bg)';
const PILL_BORDER = 'var(--cc-pill-border)';
const PILL_HOVER = 'var(--cc-pill-hover)';
// deliverable pill — dark keeps its original .06/.16, light matches other pills
const PILL2_BG = 'var(--cc-pill2-bg)';
const PILL2_HOVER = 'var(--cc-pill2-hover)';

type Mode = 'image' | 'video';

export interface CreateComposerProps {
  mode: Mode;
  onGenerate: (payload: {
    prompt: string;
    mode: string;
    deliverable: string;
    ratio: string;
    platform?: string;
    [k: string]: unknown;
  }) => void;
}

/* ---- option data ---------------------------------------------------------*/

const ECOM_CONTENT = ['电商内容', '广告营销', '全能创作'] as const;

// Platform lists come from the shared @/lib/platforms module (synced with the
// inspiration console), switched by market — see platformList below.

// Output languages — mirrors the inspiration console's image language options so
// cross-border sellers aren't limited to English.
const LANGUAGES = ['中文', 'English', '한국어', '日本語', 'العربية', 'Português'];

const IMG_RATIOS = ['智能比例', '1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
const VID_RATIOS = ['智能比例', '1:1', '4:3', '3:4', '16:9', '9:16', '21:9'];
const RESOLUTIONS = ['480P', '720P', '1080P', '2K', '4K'];
const REF_STYLES = ['自定义风格', '品牌模型', '参考图'];

/* ---- small inline icons (stroke, currentColor) ---------------------------*/

const ic = (path: React.ReactNode, size = 13) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {path}
  </svg>
);

const IconShop = ic(<><path d="M3 9l1-5h16l1 5" /><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9" /><path d="M3 9h18" /></>);
const IconImage = ic(<><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></>);
const IconGlobe = ic(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" /></>);
const IconSliders = ic(<><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" /><circle cx="4" cy="12" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="20" cy="14" r="2" /></>);
const IconStyle = ic(<><circle cx="12" cy="12" r="9" /><circle cx="8" cy="9" r="1.2" /><circle cx="16" cy="9" r="1.2" /><circle cx="9" cy="15" r="1.2" /></>);
const IconUpload = ic(<><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" /></>);
const IconVideo = ic(<><rect x="2" y="5" width="14" height="14" rx="2" /><path d="M22 8l-6 4 6 4V8z" /></>);
const IconFace = ic(<><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>);
const IconSparkle = ic(<><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></>, 14);

/* ratio rectangle icon — proportional box */
function RatioIcon({ ratio, active }: { ratio: string; active: boolean }) {
  if (ratio === '智能比例') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke={active ? PURPLE : 'rgba(var(--et-ink-rgb),.6)'} strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" />
      </svg>
    );
  }
  const [w, h] = ratio.split(':').map(Number);
  const max = 18;
  let bw = max, bh = max;
  if (w >= h) { bh = (h / w) * max; } else { bw = (w / h) * max; }
  bw = Math.max(bw, 5); bh = Math.max(bh, 5);
  return (
    <svg width="22" height="22" viewBox="0 0 22 22">
      <rect
        x={(22 - bw) / 2} y={(22 - bh) / 2} width={bw} height={bh} rx="1.5"
        fill="none"
        stroke={active ? PURPLE : 'rgba(var(--et-ink-rgb),.6)'} strokeWidth="1.6"
      />
    </svg>
  );
}

/* ---- reusable bits -------------------------------------------------------*/

function PanelLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 400, color: 'rgba(var(--et-ink-rgb),.55)', margin: '0 0 9px' }}>
      {children}
    </div>
  );
}

function Section({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return <div style={{ marginBottom: last ? 0 : 20 }}>{children}</div>;
}

/* two-segment toggle */
function Segment({
  options, value, onChange,
}: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', background: 'rgba(var(--et-ink-rgb),.06)', borderRadius: 9, padding: 3, gap: 3 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <button key={o} type="button" onClick={() => onChange(o)}
            style={{
              flex: 1, height: 32, borderRadius: 7, border: 'none', cursor: 'pointer',
              background: on ? 'rgba(var(--et-ink-rgb),.12)' : 'transparent',
              color: on ? 'var(--et-text)' : 'rgba(var(--et-ink-rgb),.5)',
              fontSize: 12, fontWeight: on ? 500 : 300, fontFamily: FONT,
              transition: 'all .18s ease',
            }}>
            {o}
          </button>
        );
      })}
    </div>
  );
}

/* chip used in platform / ratio grids */
function Chip({
  label, active, onClick, children, cols,
}: { label: string; active: boolean; onClick: () => void; children?: React.ReactNode; cols?: number }) {
  return (
    <button type="button" onClick={onClick}
      style={{
        display: 'flex', flexDirection: children ? 'column' : 'row',
        alignItems: 'center', justifyContent: 'center', gap: children ? 4 : 0,
        flexBasis: cols ? `calc(${100 / cols}% - ${((cols - 1) * 8) / cols}px)` : 'auto',
        minWidth: 0,
        padding: children ? '10px 4px' : '0 12px',
        height: children ? 'auto' : 32,
        borderRadius: 8, cursor: 'pointer', fontFamily: FONT,
        background: active ? 'rgba(var(--et-accent-rgb),.16)' : 'rgba(var(--et-ink-rgb),.05)',
        border: active ? `1px solid ${PURPLE}` : '1px solid rgba(var(--et-ink-rgb),.08)',
        color: active ? 'var(--et-text)' : 'rgba(var(--et-ink-rgb),.7)',
        fontSize: 12, fontWeight: 300, transition: 'all .16s ease',
      }}>
      {children}
      <span style={{ whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );
}

/* slider */
function Slider({
  min, max, value, onChange, suffix,
}: { min: number; max: number; value: number; onChange: (v: number) => void; suffix: string }) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <input type="range" min={min} max={max} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cc-range"
        style={{ flex: 1, ['--cc-fill' as string]: `${fill}%` } as React.CSSProperties} />
      <span style={{ fontSize: 12, color: 'rgba(var(--et-ink-rgb),.85)', minWidth: 46, textAlign: 'right' }}>
        {value} {suffix}
      </span>
    </div>
  );
}

/* dropdown wrapper — module-level so it keeps a stable identity across renders
   (defining it inside the component remounts the panel on every select → the
   ccPanelIn animation restarts → visible flicker). */
function Dropdown({
  width = 380, children, narrow, mobile, onClose,
}: { width?: number; children: React.ReactNode; narrow?: boolean; mobile?: boolean; onClose?: () => void }) {
  // On mobile the per-pill absolute dropdown overflows the screen (a right-edge
  // pill pushes a 380px panel off-screen). Render it as a centered modal with a
  // dismissing backdrop instead, so the populated selection always sits in the
  // middle of the viewport and tapping outside closes it.
  if (mobile) {
    return (
      <>
        <div
          onMouseDown={(e) => { e.stopPropagation(); onClose?.(); }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 200 }}
        />
        <div
          className="cc-panel"
          style={{
            position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
            zIndex: 201, width: 'calc(100vw - 32px)', maxWidth: 420,
            background: PANEL_BG, borderRadius: 14,
            border: '1px solid rgba(var(--et-ink-rgb),.08)',
            boxShadow: '0 16px 50px rgba(0,0,0,.6)',
            padding: 18, fontFamily: FONT,
            maxHeight: '72vh', overflowY: 'auto', overscrollBehavior: 'contain',
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </>
    );
  }
  return (
    <div
      className="cc-panel"
      style={{
        position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 60,
        width: narrow ? 160 : width, maxWidth: '92vw',
        background: PANEL_BG, borderRadius: 12,
        border: '1px solid rgba(var(--et-ink-rgb),.08)',
        boxShadow: '0 16px 40px rgba(0,0,0,.5)',
        padding: narrow ? 6 : 18, fontFamily: FONT,
        maxHeight: 420, overflowY: 'auto',
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

/* ---- main component ------------------------------------------------------*/

type PanelKey =
  | 'ecom' | 'deliv' | 'cross' | 'imgParam' | 'vidParam' | 'refStyle' | null;

export default function CreateComposer({ mode, onGenerate }: CreateComposerProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { t } = useI18n();

  const [openPanel, setOpenPanel] = useState<PanelKey>(null);
  const [faceModal, setFaceModal] = useState(false);

  // selections
  const [ecom, setEcom] = useState<string>('电商内容');
  const [ecomType, setEcomType] = useState<string>(mode === 'image' ? '跨境设计' : '国际电商');
  const ecomTypeRef = useRef<string>(mode === 'image' ? '跨境设计' : '国际电商');
  // keep the 电商类型 selection valid when the user toggles image↔video mode
  useEffect(() => {
    const next = mode === 'image' ? '跨境设计' : '国际电商';
    ecomTypeRef.current = next;
    setEcomType(next);
  }, [mode]);
  const [platform, setPlatform] = useState<string>('Amazon');
  const platformRef = useRef<string>('Amazon');
  const [language, setLanguage] = useState<string>('English');
  const languageRef = useRef<string>('English');
  const [imgCount, setImgCount] = useState<number>(1);
  const [imgText, setImgText] = useState<string>('有文本');
  // Keep the landing-page default aligned with /agent/inspiration: "low" is the
  // fast default there (~60s). When this stayed "high", the handoff silently
  // upgraded homepage generations to the slow path (~180-200s perceived).
  const [imgQuality, setImgQuality] = useState<'low' | 'medium' | 'high'>('low');
  const [imgRatio, setImgRatio] = useState<string>('智能比例');
  const [vidDuration, setVidDuration] = useState<number>(15);
  const [vidMethod, setVidMethod] = useState<string>('全能参考');
  const [resolution, setResolution] = useState<string>('720P');
  const [vidRatio, setVidRatio] = useState<string>('智能比例');
  const [refStyle, setRefStyle] = useState<string>('自定义风格');
  // AI优化:开 → 提交后进工作台走「扩写提示词 → 选 3 个风格变体」;关 → 直接生成。默认开(与工作台一致)。
  const [aiOptimize, setAiOptimize] = useState(true);

  // uploaded reference material(s) — each gets a local preview + a fal CDN url
  const [uploads, setUploads] = useState<{ preview: string; url: string | null; uploading: boolean }[]>([]);
  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || !files.length) return;
    const max = 6;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, max);
    for (const file of list) {
      const preview = URL.createObjectURL(file);
      setUploads((u) => [...u, { preview, url: null, uploading: true }].slice(0, max));
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/upload', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        setUploads((u) => u.map((x) => (x.preview === preview ? { ...x, url: data.url ?? null, uploading: false } : x)));
      } catch {
        setUploads((u) => u.map((x) => (x.preview === preview ? { ...x, uploading: false } : x)));
      }
    }
  }, []);
  const removeUpload = (preview: string) =>
    setUploads((u) => u.filter((x) => x.preview !== preview));
  const uploadedUrls = uploads.map((u) => u.url).filter((u): u is string => !!u);

  // deliverable type + model (the clickable 产品主图/主图视频 selector)
  const [deliverable, setDeliverable] = useState<string>(mode === 'image' ? '产品主图' : '主图视频');
  const [model, setModel] = useState<string>('AIVO Image 2');
  useEffect(() => { setDeliverable(mode === 'image' ? '产品主图' : '主图视频'); }, [mode]);
  const IMAGE_TYPES = ['详情图', '白底主图', '产品单图', '产品主图'];
  const VIDEO_TYPES = ['主图视频', '种草视频', '品牌宣传'];
  const MODELS = mode === 'image'
    ? ['AIVO Image 2', 'AIVO 3.0', 'AIVO 2.0']
    : ['AIVO Video 2.0', 'AIVO Video 2.0 Pro'];

  // generate enabled only when the editor has text (Flyelep parity)
  const [hasText, setHasText] = useState(false);

  const setEcomTypeImmediate = useCallback((next: string) => {
    ecomTypeRef.current = next;
    setEcomType(next);
  }, []);

  const setPlatformImmediate = useCallback((next: string) => {
    platformRef.current = next;
    setPlatform(next);
  }, []);

  const setLanguageImmediate = useCallback((next: string) => {
    languageRef.current = next;
    setLanguage(next);
  }, []);

  // Keep the landing-page label aligned with /agent/inspiration and the backend
  // image-generate model cost (20 credits per generated image).
  const cost = mode === 'video' ? 255 : 20 * imgCount;
  const ratio = mode === 'image' ? imgRatio : vidRatio;
  const crossLabel = mode === 'image' ? t('跨境设计', 'Cross-border') : t('国际电商', 'International');
  const crossTypeOptions = mode === 'image' ? ['跨境设计', '中文电商'] : ['国际电商', '国内电商'];

  // Platform list follows the selected market, synced with the inspiration console
  // via @/lib/platforms (跨境/国际 → international, else domestic).
  const isIntl = isIntlMarket(ecomType);
  const platformList = isIntl ? INTL_PLATFORMS : DOMESTIC_PLATFORMS;
  // keep the selected platform valid when the market (or mode) flips its list
  useEffect(() => {
    if (!platformList.some((p) => p.name === platform)) setPlatformImmediate(platformList[0].name);
  }, [platformList, platform, setPlatformImmediate]);
  // reset the output language to the market default ONLY when the market flips
  // (跨境 → English, 中文电商 → 中文); the user can then pick any language freely.
  const marketRef = useRef(isIntl);
  useEffect(() => {
    if (marketRef.current !== isIntl) {
      marketRef.current = isIntl;
      setLanguageImmediate(isIntl ? 'English' : '中文');
    }
  }, [isIntl, setLanguageImmediate]);

  // close panel on outside click / Esc
  useEffect(() => {
    if (!openPanel && !faceModal) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenPanel(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpenPanel(null); setFaceModal(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openPanel, faceModal]);

  const placeholder = mode === 'image'
    ? t('请输入产品名、卖点和场景；如：无线耳机，主动降噪，地铁上使用', 'Enter product name, selling points and scene; e.g. wireless earbuds, ANC, subway commute')
    : t('上传1-6个参数素材、输入文字，自由组合图、文、音，视频多元素，定义精彩互动。', 'Upload 1–6 reference assets, add text, mix image/text/audio — create engaging multi-element videos.');

  const togglePanel = (k: Exclude<PanelKey, null>) =>
    setOpenPanel((cur) => (cur === k ? null : k));

  const handleGenerate = useCallback(() => {
    const prompt = (editorRef.current?.innerText || '').trim();
    onGenerate({
      prompt,
      mode,
      deliverable,
      ratio,
      platform: platformRef.current,
      ecomContent: ecom,
      ecomType: ecomTypeRef.current,
      language: languageRef.current,
      model,
      aiOptimize,
      uploadedImageUrl: uploadedUrls[0] ?? null,
      uploadedImageUrls: uploadedUrls,
      ...(mode === 'image'
        ? { imageCount: imgCount, imageText: imgText, imageQuality: imgQuality }
        : { videoDuration: vidDuration, generateMethod: vidMethod, resolution }),
      referenceStyle: refStyle,
    });
  }, [mode, deliverable, model, ratio, ecom, aiOptimize, imgCount,
    imgText, imgQuality, vidDuration, vidMethod, resolution, refStyle, uploadedUrls, onGenerate]);

  /* ---- pill primitive ---*/
  const pillBase: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 6, height: 34,
    padding: '0 11px', borderRadius: 10, background: PILL_BG, border: PILL_BORDER,
    color: 'var(--et-text)', fontSize: 11, fontWeight: 300, fontFamily: FONT,
    cursor: 'pointer', position: 'relative', whiteSpace: 'nowrap',
    transition: 'background .16s ease',
  };

  const Pill = ({
    icon, label, panelKey, onClick, caret, badge,
  }: {
    icon: React.ReactNode; label: string;
    panelKey?: Exclude<PanelKey, null>; onClick?: () => void; caret?: boolean;
    badge?: { text: string };
  }) => {
    const active = panelKey && openPanel === panelKey;
    return (
      <button type="button"
        onClick={onClick ?? (() => panelKey && togglePanel(panelKey))}
        style={{
          ...pillBase,
          background: active ? 'rgba(var(--et-accent-rgb),.22)' : PILL_BG,
        }}
        onMouseEnter={(e) => { if (!active) (e.currentTarget.style.background = PILL_HOVER); }}
        onMouseLeave={(e) => { if (!active) (e.currentTarget.style.background = PILL_BG); }}
      >
        {badge && (
          <span style={{
            position: 'absolute', top: -9, left: 10,
            background: '#ff4d4f', color: '#fff', fontSize: 9, lineHeight: '14px',
            padding: '0 6px', borderRadius: 7, whiteSpace: 'nowrap', fontWeight: 400,
          }}>{badge.text}</span>
        )}
        <span style={{ display: 'inline-flex', opacity: .85 }}>{icon}</span>
        <span>{label}</span>
        {caret && (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.2" style={{ opacity: .6, marginLeft: 1 }}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
      </button>
    );
  };

  return (
    <div ref={rootRef} style={{ width: '100%', maxWidth: 1108, margin: '0 auto', fontFamily: FONT }}>
      {/* keyframes + range styling */}
      <style>{`
        @keyframes ccPanelIn { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:translateY(0); } }
        @keyframes ccModalIn { from { opacity:0; transform:translateY(8px) scale(.985); } to { opacity:1; transform:translateY(0) scale(1); } }
        @keyframes ccFadeIn { from { opacity:0; } to { opacity:1; } }
        @keyframes ccSpin { to { transform: rotate(360deg); } }
        .cc-panel { animation: ccPanelIn .18s cubic-bezier(.4,0,.2,1); }
        /* stacked uploads — overlap by default, spread on hover (Flyelep behaviour) */
        .cc-uploads { display: flex; align-items: flex-start; }
        .cc-uploads .cc-up { margin-left: -64px; transition: margin-left .3s cubic-bezier(.4,0,.2,1), transform .3s; box-shadow: -5px 0 14px rgba(0,0,0,.45); }
        .cc-uploads .cc-up:first-child { margin-left: 0; box-shadow: none; }
        .cc-uploads:hover .cc-up { margin-left: 10px; }
        .cc-uploads:hover .cc-up:first-child { margin-left: 0; }
        .cc-up .cc-up-x { opacity: 0; transition: opacity .15s; }
        .cc-up:hover .cc-up-x { opacity: 1; }
        .cc-modal-overlay { animation: ccFadeIn .18s ease; }
        .cc-modal { animation: ccModalIn .22s cubic-bezier(.4,0,.2,1); }
        .cc-editor:empty:before { content: attr(data-ph); color: rgba(var(--et-ink-rgb),.4); pointer-events:none; }
        .cc-range { -webkit-appearance:none; appearance:none; height:4px; border-radius:999px;
          background: linear-gradient(90deg, ${PURPLE} 0%, ${PURPLE} var(--cc-fill,50%), rgba(var(--et-ink-rgb),.12) var(--cc-fill,50%)); outline:none; }
        .cc-range::-webkit-slider-thumb { -webkit-appearance:none; appearance:none; width:16px; height:16px; border-radius:50%; background:#fff; cursor:pointer; box-shadow:0 1px 4px rgba(0,0,0,.4); }
        .cc-range::-moz-range-thumb { width:16px; height:16px; border:none; border-radius:50%; background:#fff; cursor:pointer; }
      `}</style>

      {/* ===== composer card ===== */}
      <div className="cc-composer-card" style={{
        position: 'relative', minHeight: 159, borderRadius: 20,
        transition: 'border-color .16s ease, box-shadow .16s ease',
        background: 'var(--cc-card-bg)', border: '1px solid var(--cc-card-border)',
        boxShadow: 'var(--cc-card-shadow)',
        backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
        padding: '22px 24px 18px',
      }}>
        {/* top-right 查看示例 */}
        <button type="button"
          style={{
            position: 'absolute', top: 18, right: 20, height: 26, padding: '0 6px',
            borderRadius: 8, background: 'transparent', border: 'none', cursor: 'pointer',
            color: 'rgba(var(--et-ink-rgb),.8)', fontSize: 11, fontWeight: 400, fontFamily: FONT,
            display: 'inline-flex', alignItems: 'center', gap: 2,
          }}>
          {t('查看示例', 'Examples')}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>

        {/* upload block + editor row */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          {/* uploaded thumbnails — stacked, spread on hover */}
          {uploads.length > 0 && (
            <div className="cc-uploads" style={{ flexShrink: 0 }}>
              {uploads.map((u) => (
                <div key={u.preview} className="cc-up" style={{ position: 'relative', width: 87, height: 87, flexShrink: 0, borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(var(--et-ink-rgb),.18)' }}>
                  <img src={u.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: u.uploading ? 0.5 : 1 }} />
                  {u.uploading && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ width: 18, height: 18, border: '2px solid rgba(var(--et-ink-rgb),.3)', borderTopColor: PURPLE, borderRadius: '50%', animation: 'ccSpin .8s linear infinite' }} />
                    </div>
                  )}
                  <button type="button" className="cc-up-x" onClick={() => removeUpload(u.preview)}
                    style={{ position: 'absolute', top: 3, right: 3, width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 12, lineHeight: '18px', cursor: 'pointer', padding: 0, zIndex: 2 }}>×</button>
                </div>
              ))}
            </div>
          )}
          {/* upload trigger (hidden until 6 reached) */}
          {uploads.length < 6 && (
            <label style={{
              width: 87, height: 87, flexShrink: 0, borderRadius: 14,
              background: 'rgba(var(--et-ink-rgb),.05)', border: '1px dashed rgba(var(--et-ink-rgb),.18)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              gap: 6, cursor: 'pointer', color: 'rgba(var(--et-ink-rgb),.55)',
            }}>
              <input type="file" accept="image/*" multiple
                onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
                style={{ display: 'none' }} />
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span style={{ fontSize: 11, fontWeight: 300 }}>{mode === 'image' ? t('产品图', 'Photo') : t('文件', 'File')}</span>
            </label>
          )}

          <div
            ref={editorRef}
            className="cc-editor"
            contentEditable
            suppressContentEditableWarning
            data-ph={placeholder}
            onInput={() => setHasText(!!(editorRef.current?.innerText || '').trim())}
            style={{
              flex: 1, minHeight: 87, paddingTop: 4, paddingRight: 80,
              outline: 'none', color: 'var(--et-text)', fontSize: 14, fontWeight: 300,
              lineHeight: 1.6, fontFamily: FONT, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            }}
          />
        </div>

        {/* pill row */}
        <div style={{
          display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10,
          marginTop: 18, position: 'relative',
        }}>
          {/* 电商内容 ▾ */}
          {(() => {
            const ECOM_LABELS: Record<string, string> = { '电商内容': 'E-commerce', '广告营销': 'Advertising', '全能创作': 'All-round' };
            return (
            <span style={{ position: 'relative' }}>
            <Pill icon={IconShop} label={t(ecom, ECOM_LABELS[ecom] ?? ecom)} panelKey="ecom" caret />
            {openPanel === 'ecom' && (
              <Dropdown narrow mobile={isMobile} onClose={() => setOpenPanel(null)}>
                {ECOM_CONTENT.map((o) => {
                  const on = o === ecom;
                  return (
                    <button key={o} type="button"
                      onClick={() => { setEcom(o); setOpenPanel(null); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                        padding: '9px 10px', borderRadius: 8, border: 'none', cursor: 'pointer',
                        background: on ? 'rgba(var(--et-accent-rgb),.18)' : 'transparent',
                        color: on ? 'var(--et-text)' : 'rgba(var(--et-ink-rgb),.75)',
                        fontSize: 12, fontWeight: 300, fontFamily: FONT, textAlign: 'left',
                      }}
                      onMouseEnter={(e) => { if (!on) e.currentTarget.style.background = 'rgba(var(--et-ink-rgb),.06)'; }}
                      onMouseLeave={(e) => { if (!on) e.currentTarget.style.background = 'transparent'; }}
                    >
                      <span style={{ opacity: .8, display: 'inline-flex' }}>{IconShop}</span>
                      {t(o, ECOM_LABELS[o] ?? o)}
                    </button>
                  );
                })}
              </Dropdown>
            )}
          </span>
            );
          })()}

          {/* 产品主图 / 主图视频 — clickable type + model selector */}
          <span style={{ position: 'relative' }}>
            <button type="button" onClick={() => togglePanel('deliv')}
              style={{ ...pillBase, background: openPanel === 'deliv' ? 'rgba(var(--et-accent-rgb),.22)' : PILL2_BG }}
              onMouseEnter={(e) => { if (openPanel !== 'deliv') e.currentTarget.style.background = PILL2_HOVER; }}
              onMouseLeave={(e) => { if (openPanel !== 'deliv') e.currentTarget.style.background = PILL2_BG; }}>
              <span style={{
                position: 'absolute', top: -9, left: 10,
                background: '#ff4d4f', color: '#fff', fontSize: 9, lineHeight: '14px',
                padding: '0 6px', borderRadius: 7, whiteSpace: 'nowrap',
              }}>
                {mode === 'image' ? 'Image 2' : t('视频上新', 'Video New')}
              </span>
              <span style={{ display: 'inline-flex', opacity: .85 }}>{mode === 'image' ? IconImage : IconVideo}</span>
              <span>{t(deliverable, ({ '详情图': 'Detail Page', '白底主图': 'White BG', '产品单图': 'Single Shot', '产品主图': 'Hero Shot', '主图视频': 'Hero Video', '种草视频': 'Viral Video', '品牌宣传': 'Brand Promo' })[deliverable] ?? deliverable)}</span>
            </button>
            {openPanel === 'deliv' && (
              <Dropdown width={420} mobile={isMobile} onClose={() => setOpenPanel(null)}>
                <Section>
                  <PanelLabel>{mode === 'image' ? t('图片类型', 'Image Type') : t('视频类型', 'Video Type')}</PanelLabel>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(mode === 'image' ? IMAGE_TYPES : VIDEO_TYPES).map((dtype) => {
                      const IMG_LABELS: Record<string, string> = { '详情图': 'Detail Page', '白底主图': 'White BG', '产品单图': 'Single Shot', '产品主图': 'Hero Shot' };
                      const VID_LABELS: Record<string, string> = { '主图视频': 'Hero Video', '种草视频': 'Viral Video', '品牌宣传': 'Brand Promo' };
                      const labelMap = mode === 'image' ? IMG_LABELS : VID_LABELS;
                      const displayLabel = t(dtype, labelMap[dtype] ?? dtype);
                      return (
                        <Chip key={dtype} label={displayLabel} active={deliverable === dtype}
                          onClick={() => setDeliverable(dtype)} />
                      );
                    })}
                  </div>
                </Section>
                <Section last>
                  <PanelLabel>{t('模型', 'Model')}</PanelLabel>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {MODELS.map((mName, i) => (
                      <span key={mName} style={{ position: 'relative' }}>
                        {i === 0 && (
                          <span style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', background: '#ff4d4f', color: '#fff', fontSize: 8, lineHeight: '13px', padding: '0 5px', borderRadius: 6, whiteSpace: 'nowrap', zIndex: 1 }}>New</span>
                        )}
                        <Chip label={mName} active={model === mName} onClick={() => setModel(mName)} />
                      </span>
                    ))}
                  </div>
                </Section>
              </Dropdown>
            )}
          </span>

          {/* 跨境设计 / 国际电商 */}
          <span style={{ position: 'relative' }}>
            <Pill icon={IconGlobe} label={crossLabel} panelKey="cross" />
            {openPanel === 'cross' && (
              <Dropdown mobile={isMobile} onClose={() => setOpenPanel(null)}>
                <Section>
                  <PanelLabel>{mode === 'image' ? t('海报类型', 'Poster Type') : t('电商类型', 'Market Type')}</PanelLabel>
                  <Segment options={crossTypeOptions} value={ecomType} onChange={setEcomTypeImmediate} />
                </Section>
                <Section>
                  <PanelLabel>{t('语言', 'Language')}</PanelLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {LANGUAGES.map((l) => (
                      <Chip key={l} label={l} active={language === l} onClick={() => setLanguageImmediate(l)} />
                    ))}
                  </div>
                </Section>
                <Section last>
                  <PanelLabel>{mode === 'image' ? t('平台类型', 'Platform') : t('电商平台', 'Platform')}</PanelLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {platformList.map((p) => {
                      const on = platform === p.name;
                      return (
                        <button key={p.name} type="button" onClick={() => setPlatformImmediate(p.name)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '0 11px', height: 32, borderRadius: 8, cursor: 'pointer', fontFamily: FONT,
                            background: on ? 'rgba(var(--et-accent-rgb),.16)' : 'rgba(var(--et-ink-rgb),.05)',
                            border: on ? `1px solid ${PURPLE}` : '1px solid rgba(var(--et-ink-rgb),.08)',
                            color: on ? 'var(--et-text)' : 'rgba(var(--et-ink-rgb),.7)', fontSize: 12, fontWeight: 300,
                            transition: 'all .16s ease',
                          }}>
                          {p.iconSrc
                            ? <img src={p.iconSrc} alt="" width={15} height={15} style={{ borderRadius: 3, objectFit: 'contain' }} />
                            : <span style={{ width: 15, height: 15, borderRadius: 3, background: p.color, color: '#fff', fontSize: 8, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{p.icon}</span>}
                          <span style={{ whiteSpace: 'nowrap' }}>{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </Section>
              </Dropdown>
            )}
          </span>

          {/* 图片参数 / 视频参数 */}
          <span style={{ position: 'relative' }}>
            <Pill icon={IconSliders} label={mode === 'image' ? t('图片参数', 'Image Settings') : t('视频参数', 'Video Settings')}
              panelKey={mode === 'image' ? 'imgParam' : 'vidParam'} />
            {openPanel === 'imgParam' && mode === 'image' && (
              <Dropdown mobile={isMobile} onClose={() => setOpenPanel(null)}>
                <Section>
                  <PanelLabel>{t('图片张数', 'Count')}</PanelLabel>
                  <Slider min={1} max={4} value={imgCount} onChange={setImgCount} suffix={t('张', 'img')} />
                </Section>
                <Section>
                  <PanelLabel>{t('画面文本', 'On-image Text')}</PanelLabel>
                  <Segment options={[t('有文本', 'With text'), t('无文本', 'No text')]} value={imgText === '有文本' ? t('有文本', 'With text') : t('无文本', 'No text')} onChange={(v) => setImgText(v === t('有文本', 'With text') ? '有文本' : '无文本')} />
                </Section>
                <Section>
                  <PanelLabel>{t('图片质量', 'Quality')}</PanelLabel>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {([['low', '快速', 'Fast'], ['medium', '标准', 'Standard'], ['high', '精细', 'Fine']] as const).map(([v, zh, en]) => (
                      <Chip key={v} label={t(zh, en)} active={imgQuality === v} onClick={() => setImgQuality(v)} />
                    ))}
                  </div>
                </Section>
                <Section last>
                  <PanelLabel>{t('图片比例', 'Aspect Ratio')}</PanelLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {IMG_RATIOS.map((r) => (
                      <Chip key={r} label={r === '智能比例' ? t('智能比例', 'Auto') : r} active={imgRatio === r} onClick={() => setImgRatio(r)} cols={4}>
                        <RatioIcon ratio={r} active={imgRatio === r} />
                      </Chip>
                    ))}
                  </div>
                </Section>
              </Dropdown>
            )}
            {openPanel === 'vidParam' && mode === 'video' && (
              <Dropdown mobile={isMobile} onClose={() => setOpenPanel(null)}>
                <Section>
                  <PanelLabel>{t('视频时长', 'Duration')}</PanelLabel>
                  <Slider min={5} max={60} value={vidDuration} onChange={setVidDuration} suffix={t('秒', 's')} />
                </Section>
                <Section>
                  <PanelLabel>{t('生成方式', 'Generation Mode')}</PanelLabel>
                  <Segment options={[t('全能参考', 'Full Reference'), t('首尾帧', 'Start/End Frame')]} value={vidMethod === '全能参考' ? t('全能参考', 'Full Reference') : t('首尾帧', 'Start/End Frame')} onChange={(v) => setVidMethod(v === t('全能参考', 'Full Reference') ? '全能参考' : '首尾帧')} />
                </Section>
                <Section>
                  <PanelLabel>{t('分辨率', 'Resolution')}</PanelLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {RESOLUTIONS.map((r) => (
                      <Chip key={r} label={r} active={resolution === r} onClick={() => setResolution(r)} />
                    ))}
                  </div>
                </Section>
                <Section last>
                  <PanelLabel>{t('比例', 'Aspect Ratio')}</PanelLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {VID_RATIOS.map((r) => (
                      <Chip key={r} label={r === '智能比例' ? t('智能比例', 'Auto') : r} active={vidRatio === r} onClick={() => setVidRatio(r)} cols={4}>
                        <RatioIcon ratio={r} active={vidRatio === r} />
                      </Chip>
                    ))}
                  </div>
                </Section>
              </Dropdown>
            )}
          </span>

          {/* 参考风格 (image) */}
          {mode === 'image' && (
            <span style={{ position: 'relative' }}>
              <Pill icon={IconStyle} label={t('参考风格', 'Style Ref')} panelKey="refStyle" />
              {openPanel === 'refStyle' && (
                <Dropdown mobile={isMobile} onClose={() => setOpenPanel(null)}>
                  <Section last>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {REF_STYLES.map((s) => {
                        const REF_LABELS: Record<string, string> = { '自定义风格': 'Custom', '品牌模型': 'Brand Model', '参考图': 'Reference' };
                        return (
                          <Chip key={s} label={t(s, REF_LABELS[s] ?? s)} active={refStyle === s} onClick={() => setRefStyle(s)} />
                        );
                      })}
                    </div>
                  </Section>
                </Dropdown>
              )}
            </span>
          )}

          {/* 人脸素材 (video) — opens centered modal */}
          {mode === 'video' && (
            <Pill icon={IconFace} label={t('人脸素材', 'Face Assets')} onClick={() => { setOpenPanel(null); setFaceModal(true); }} />
          )}

          {/* 上传文件 (image) — file picker, read-only-ish */}
          {mode === 'image' && (
            <label style={{ ...pillBase }}
              onMouseEnter={(e) => (e.currentTarget.style.background = PILL_HOVER)}
              onMouseLeave={(e) => (e.currentTarget.style.background = PILL_BG)}>
              <input type="file" accept="image/*" multiple
                onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
                style={{ display: 'none' }} />
              <span style={{ display: 'inline-flex', opacity: .85 }}>{IconUpload}</span>
              <span>{t('上传文件', 'Upload')}</span>
            </label>
          )}

          {/* AI优化 开关 — 开:进工作台先扩写提示词、可选 3 个风格变体;关:直接生成。默认开。 */}
          <button type="button" onClick={() => setAiOptimize((v) => !v)}
            title={aiOptimize ? t('AI优化:开 — 先扩写提示词,可选风格变体', 'AI Optimize: on — expands prompt, pick style variant') : t('AI优化:关 — 直接生成,不选变体', 'AI Optimize: off — generate directly')}
            style={{
              ...pillBase,
              background: aiOptimize ? 'rgba(var(--et-accent-rgb),.18)' : PILL_BG,
              border: aiOptimize ? `1px solid ${PURPLE}` : PILL_BORDER,
              color: aiOptimize ? 'var(--et-text)' : 'rgba(var(--et-ink-rgb),.55)',
            }}>
            <span style={{ display: 'inline-flex', opacity: 0.9, color: aiOptimize ? PURPLE : 'inherit' }}>{IconSparkle}</span>
            <span>{t('AI优化', 'AI Optimize')}</span>
            <span style={{ position: 'relative', width: 22, height: 13, borderRadius: 999, marginLeft: 2, background: aiOptimize ? PURPLE : 'rgba(var(--et-ink-rgb),.25)', transition: 'background .16s', flexShrink: 0 }}>
              <span style={{ position: 'absolute', top: 2, left: aiOptimize ? 11 : 2, width: 9, height: 9, borderRadius: '50%', background: '#fff', transition: 'left .16s' }} />
            </span>
          </button>

          {/* generate button — disabled until the editor has text (Flyelep parity) */}
          <button type="button" onClick={handleGenerate} disabled={!hasText}
            style={{
              marginLeft: 'auto', minWidth: 119, height: 34, padding: '0 16px',
              borderRadius: 999, border: 'none', cursor: hasText ? 'pointer' : 'not-allowed',
              background: hasText ? GRADIENT : 'rgba(var(--et-ink-rgb),.08)',
              color: hasText ? '#fff' : 'rgba(var(--et-ink-rgb),.35)', fontFamily: FONT,
              display: 'inline-flex', alignItems: 'center', gap: 7,
              boxShadow: hasText ? '0 4px 16px rgba(var(--et-accent-rgb),.35)' : 'none',
              transition: 'filter .16s ease, background .16s ease, color .16s ease',
            }}
            onMouseEnter={(e) => { if (hasText) e.currentTarget.style.filter = 'brightness(1.08)'; }}
            onMouseLeave={(e) => (e.currentTarget.style.filter = 'none')}
          >
            <span style={{ display: 'inline-flex' }}>{IconSparkle}</span>
            <span style={{ fontSize: 13, fontWeight: 400 }}>{t('生成', 'Generate')}</span>
            <span style={{ fontSize: 11, fontWeight: 300, opacity: .85 }}>{cost}{t('算力', ' Credits')}</span>
          </button>
        </div>
      </div>

      {/* ===== 人脸素材 modal ===== */}
      {faceModal && (
        <div
          className="cc-modal-overlay"
          onMouseDown={() => setFaceModal(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(2px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
        >
          <div
            className="cc-modal"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              width: 510, maxWidth: '94vw', minHeight: 360,
              background: PANEL_BG, borderRadius: 16,
              border: '1px solid rgba(var(--et-ink-rgb),.08)',
              boxShadow: '0 24px 64px rgba(0,0,0,.6)',
              padding: '28px 30px 30px', fontFamily: FONT, position: 'relative',
              display: 'flex', flexDirection: 'column',
            }}
          >
            <button type="button" onClick={() => setFaceModal(false)}
              style={{
                position: 'absolute', top: 18, right: 18, width: 28, height: 28,
                borderRadius: 8, border: 'none', cursor: 'pointer',
                background: 'transparent', color: 'rgba(var(--et-ink-rgb),.6)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <h3 style={{ margin: 0, fontSize: 22, fontWeight: 600, color: 'var(--et-text)' }}>{t('选择人脸素材', 'Select Face Asset')}</h3>
            <p style={{ margin: '12px 0 22px', fontSize: 13, fontWeight: 300, lineHeight: 1.7, color: 'rgba(var(--et-ink-rgb),.6)' }}>
              {t('选中的人脸将作为生成视频的主角形象。可按人脸资产筛选，最终只能选择一张素材。', 'The selected face will be used as the main character in the generated video. You can filter by face asset — only one can be selected.')}
            </p>

            <div style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
              {/* 全部人脸资产 ▾ */}
              <button type="button" style={{
                flex: 1, height: 46, borderRadius: 10, cursor: 'pointer', fontFamily: FONT,
                background: 'rgba(var(--et-ink-rgb),.05)', border: '1px solid rgba(var(--et-ink-rgb),.1)',
                color: 'rgba(var(--et-ink-rgb),.85)', fontSize: 13, fontWeight: 300,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px',
              }}>
                {t('全部人脸资产', 'All Face Assets')}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {/* 管理人脸资产 */}
              <button type="button" style={{
                height: 46, padding: '0 20px', borderRadius: 10, cursor: 'pointer', fontFamily: FONT,
                background: GRADIENT, border: 'none', color: '#fff', fontSize: 13, fontWeight: 400,
                whiteSpace: 'nowrap',
              }}>
                {t('管理人脸资产', 'Manage Face Assets')}
              </button>
            </div>

            {/* empty state */}
            <div style={{
              flex: 1, minHeight: 140, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'rgba(var(--et-ink-rgb),.4)', fontSize: 13, fontWeight: 300,
            }}>
              {t('该资产下暂无人脸素材', 'No face assets found')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
