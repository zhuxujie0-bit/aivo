'use client';

import { useState } from 'react';
import { useI18n } from '@/components/uiPrefs';

/**
 * AIToolGallery — 1:1 复刻 Flyelep「创意」落地页底部的 "AI工具" 画廊。
 * 6 张横向滚动卡片，满铺底图 + 底部黑色渐隐压字 + 左下角图标/标题。
 *
 * hover 特效（对照 REPORT §3.11）：
 *  1. 卡片：border → rgba(var(--et-ink-rgb),.3) + box-shadow 0 8px 24px rgba(0,0,0,.3)
 *  2. 底图：opacity .5s 提亮（+轻微放大）
 *  3. 标题上移 + 隐藏描述行（默认 opacity0 + 下移）淡入上滑
 *  4. New 角标：::before 流光 linear-gradient 横扫，animation 3s 循环
 *  5. 批量操作角标：图上深色半透明常驻小标（非 hover）
 */

type Badge = 'new' | 'batch' | null;

interface Tool {
  key: string;
  title: string;
  badge: Badge;
  desc: string;
  img: string;
}

const TOOLS: Tool[] = [
  {
    key: 'hit-image',
    title: '爆款图片复刻',
    badge: 'new',
    desc: '一键复刻爆款图片',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg',
  },
  {
    key: 'hit-video',
    title: '爆款视频复刻',
    badge: 'new',
    desc: '一键复刻爆款视频',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-video-storyboard.jpg',
  },
  {
    key: 'scene-replace',
    title: '场景替换',
    badge: 'batch',
    desc: 'AI智能替换产品场景，快速生成不同场景展示效果',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/create-demo/tools/scene.png',
  },
  {
    key: 'partial-repaint',
    title: '局部重绘',
    badge: null,
    desc: '二次编辑调整、灵活修改内容',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-inpaint.jpg',
  },
  {
    key: 'product-replace',
    title: '商品替换',
    badge: null,
    desc: 'AI智能替换图片中的商品主体，保持背景和布局不变',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/create-demo/tools/replace.png',
  },
  {
    key: 'cutout',
    title: 'AI抠图',
    badge: 'batch',
    desc: '手动标记区域、精准智能抠图',
    img: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/create-demo/tools/cutout.webp',
  },
];

const FONT = "'Noto Sans SC', sans-serif";
const PURPLE = 'var(--et-accent)';

// 左下角工具图标（统一描边白色 SVG，14px）
function ToolIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#fff"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.6" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  );
}

const STYLE_ID = 'ai-tool-gallery-styles';

const INJECTED_CSS = `
@keyframes aitg-shimmer {
  0%   { transform: translateX(-120%); }
  60%  { transform: translateX(120%); }
  100% { transform: translateX(120%); }
}
.aitg-scroll::-webkit-scrollbar { height: 6px; }
.aitg-scroll::-webkit-scrollbar-thumb {
  background: rgba(var(--et-ink-rgb),.12);
  border-radius: 999px;
}
.aitg-scroll::-webkit-scrollbar-track { background: transparent; }
`;

interface Props {
  onToolClick?: (key: string) => void;
}

const TOOL_TITLES_EN: Record<string, string> = {
  'hit-image': 'Viral Image Replication',
  'hit-video': 'Viral Video Replication',
  'scene-replace': 'Scene Swap',
  'partial-repaint': 'Inpainting',
  'product-replace': 'Product Swap',
  'cutout': 'AI Cutout',
};
const TOOL_DESCS_EN: Record<string, string> = {
  'hit-image': 'Replicate bestselling images in one click',
  'hit-video': 'Replicate viral videos in one click',
  'scene-replace': 'AI-powered scene replacement for multi-scene product shots',
  'partial-repaint': 'Fine-tune details with flexible local edits',
  'product-replace': 'Swap the product in any image while keeping background and layout',
  'cutout': 'Mark regions for precise AI-powered cutout',
};

export default function AIToolGallery({ onToolClick }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { t } = useI18n();

  return (
    <section
      style={{
        width: '100%',
        fontFamily: FONT,
        border: '1px solid rgba(var(--et-ink-rgb),.10)',
        borderRadius: 18,
        padding: '18px 18px 16px',
        background: 'rgba(var(--et-paper-rgb),.26)',
        boxShadow: '0 18px 44px rgba(40,38,70,.08), inset 0 1px 0 rgba(var(--et-paper-rgb),.58)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      {/* @keyframes + scrollbar 注入 */}
      <style id={STYLE_ID} dangerouslySetInnerHTML={{ __html: INJECTED_CSS }} />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 18,
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            height: 36,
            padding: '0 20px',
            borderRadius: 999,
            background: 'rgba(var(--et-ink-rgb),.10)',
            border: `1px solid ${PURPLE}22`,
            color: 'var(--et-text)',
            fontSize: 15,
            fontWeight: 500,
            boxShadow: 'inset 0 0 0 1px rgba(var(--et-paper-rgb),.32)',
          }}
        >
          {t('AI工具', 'AI Tools')}
        </span>
      </div>

      <div
        className="aitg-scroll"
        style={{
          display: 'flex',
          gap: 18,
          overflowX: 'auto',
          paddingBottom: 8,
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'thin',
        }}
      >
        {TOOLS.map((tool) => {
          const isHover = hovered === tool.key;
          return (
            <button
              key={tool.key}
              type="button"
              onMouseEnter={() => setHovered(tool.key)}
              onMouseLeave={() => setHovered((cur) => (cur === tool.key ? null : cur))}
              onFocus={() => setHovered(tool.key)}
              onBlur={() => setHovered((cur) => (cur === tool.key ? null : cur))}
              onClick={() => onToolClick?.(tool.key)}
              style={{
                position: 'relative',
                flex: '0 0 auto',
                width: 'min(340px, 56vw)',
                aspectRatio: '340 / 125',
                minHeight: 125,
                padding: '29px 19px 27.5px',
                background: 'var(--et-surface-2)',
                borderRadius: 16,
                border: isHover
                  ? '1px solid rgba(var(--et-ink-rgb),.3)'
                  : '1px solid rgba(var(--et-ink-rgb),.1)',
                boxShadow: isHover ? '0 8px 24px rgba(0,0,0,.3)' : 'none',
                overflow: 'hidden',
                cursor: 'pointer',
                textAlign: 'left',
                outline: 'none',
                transition:
                  'border-color .3s ease, box-shadow .3s ease',
                fontFamily: FONT,
                display: 'block',
              }}
            >
              {/* 满铺底图 (.bg-layer) */}
              <div
                aria-hidden
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage: `url(${tool.img})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: isHover ? 1 : 0.82,
                  transform: isHover ? 'scale(1.05)' : 'scale(1)',
                  transition: 'opacity .5s ease-in-out, transform .5s ease-in-out',
                }}
              />

              {/* 底部黑色渐隐压字蒙版 */}
              <div
                aria-hidden
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(to top, rgba(0,0,0,.78) 0%, rgba(0,0,0,.45) 32%, rgba(0,0,0,0) 62%)',
                }}
              />

              {/* 批量操作角标（图上右侧深色半透明常驻小标） */}
              {tool.badge === 'batch' && (
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: 'rgba(0,0,0,.45)',
                    color: 'rgba(var(--et-ink-rgb),.9)',
                    fontSize: 11,
                    fontWeight: 400,
                    lineHeight: 1.4,
                    backdropFilter: 'blur(2px)',
                    WebkitBackdropFilter: 'blur(2px)',
                  }}
                >
                  {t('批量操作', 'Batch')}
                </span>
              )}

              {/* New 角标（35×17 r50 top:-14 right:-10）+ 流光 */}
              {tool.badge === 'new' && (
                <span
                  style={{
                    position: 'absolute',
                    top: -14,
                    right: -10,
                    width: 35,
                    height: 17,
                    borderRadius: 50,
                    background: 'linear-gradient(135deg, #ff5b6e, #ff3b30)',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: '.02em',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    boxShadow: '0 2px 6px rgba(255,59,48,.4)',
                  }}
                >
                  New
                  {/* ::before 流光横扫 */}
                  <span
                    aria-hidden
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '60%',
                      height: '100%',
                      background:
                        'linear-gradient(90deg, transparent, rgba(var(--et-ink-rgb),.35), transparent)',
                      animation:
                        'aitg-shimmer 3s cubic-bezier(.4,0,.2,1) infinite',
                    }}
                  />
                </span>
              )}

              {/* 左下角内容：标题（上移）+ 描述行（hover 淡入上滑） */}
              <div
                style={{
                  position: 'absolute',
                  left: 19,
                  right: 19,
                  bottom: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    transform: isHover ? 'translateY(0)' : 'translateY(4px)',
                    transition: 'transform .35s ease',
                  }}
                >
                  <ToolIcon />
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 500,
                      color: '#fff',
                      lineHeight: 1.3,
                    }}
                  >
                    {t(tool.title, TOOL_TITLES_EN[tool.key] ?? tool.title)}
                  </span>
                </div>

                {/* hover-description：默认 opacity0 + 下移，hover 淡入上滑 */}
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 400,
                    color: 'rgba(var(--et-ink-rgb),.8)',
                    lineHeight: 1.4,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    opacity: isHover ? 1 : 0,
                    transform: isHover ? 'translateY(0)' : 'translateY(8px)',
                    transition: 'opacity .35s ease, transform .35s ease',
                    pointerEvents: 'none',
                  }}
                >
                  {t(tool.desc, TOOL_DESCS_EN[tool.key] ?? tool.desc)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
