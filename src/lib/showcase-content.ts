// ── 创意页展示画廊数据层 (showcase_content) ──────────────────────────────────
//
// CMS 驱动的「创意」页瀑布流画廊 (/agent/create 的 MasonryShowcase)。整组卡片是
// 一份 JSON 配置，存于 showcase_content 表的单行（id='default', content jsonb
// {cards: ShowcaseCard[]}）。后台「展示画廊」编辑器写它；创意页客户端读它来渲染。
//
// 关键：永远 fail-soft —— 表 / 行缺失、PG 未配置、JSON 损坏，统统回退到下面种子的
// DEFAULT_SHOWCASE（即组件原本硬编码的卡片）。画廊绝不因 CMS 故障而空白。
//
// 与 site-content.ts 同构：本文件只保留类型 + 默认内容，保持客户端安全 —— 后台
// 编辑器（"use client"）与创意页组件从这里取类型/默认，绝不打进 pg。

// ── 类型 ──────────────────────────────────────────────────────────────────────

export interface ShowcaseCard {
  /** 图片地址（/api/upload 返回的 fal CDN url，或 /public 下的本地资源）。 */
  src: string;
  /** natural aspect ratio (w/h) — drives the staggered column heights */
  ratio: number;
  caption?: string;
  /** if true, shows a play badge and appears under the 视频 filter */
  video?: boolean;
  /** optional real video that plays (muted) on hover; `src` acts as the poster */
  videoSrc?: string;
}

// ── 种子默认（直接来自 MasonryShowcase.tsx 原硬编码的 CARDS 数组）──────────────
//
// 后台未保存任何内容时即用这份；画廊与改造前像素级一致。

export const DEFAULT_SHOWCASE: ShowcaseCard[] = [
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/posters/gallery-1.jpg', ratio: 0.75, caption: '极简美学，沉浸生活。', video: true, videoSrc: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/gallery-1.mp4' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-detail-garment.jpg', ratio: 1.0, caption: 'Perfect for pear-shaped bodies.' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-hero-product.jpg', ratio: 0.72, caption: 'The sound of pure joy.' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/posters/gallery-4.jpg', ratio: 1.0, caption: '一键成片，电影质感。', video: true, videoSrc: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/gallery-4.mp4' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-upscale.jpg', ratio: 0.62, caption: 'This is a butter primer.' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-shelf.jpg', ratio: 1.55 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-scene.jpg', ratio: 0.92 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-cross-border.jpg', ratio: 0.78 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/posters/gallery-2.jpg', ratio: 0.75, caption: 'Need a work buddy?', video: true, videoSrc: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/gallery-2.mp4' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-dropship.jpg', ratio: 1.0 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/posters/gallery-5.jpg', ratio: 0.5625, caption: '竖屏带货，开箱即看。', video: true, videoSrc: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/gallery-5.mp4' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-tool-outpaint.jpg', ratio: 1.35 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-avatar-01.jpg', ratio: 0.8 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v3-reuse-note.jpg', ratio: 1.1 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v1-showcase-studio-final.jpg', ratio: 0.95 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-avatar-02.jpg', ratio: 0.78 },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/posters/gallery-3.jpg', ratio: 0.75, caption: 'Cinematic in one click.', video: true, videoSrc: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/gallery-3.mp4' },
  { src: 'https://engintel-assets.oss-cn-beijing.aliyuncs.com/create-demo/gallery/g11.png', ratio: 0.88 },
];

// 数据访问（getShowcase / saveShowcase）在 server-only 的 `@/lib/showcase-store`
// （导入 pg）。本文件只保留类型 + 默认内容，保持客户端安全。
