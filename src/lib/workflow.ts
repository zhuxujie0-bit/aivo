// Creative orchestration engine.
// Every config value here is a routing + prompt-injection decision, not a UI label.

import {
  MARKET_RULES_I18N,
  PLATFORM_PROMPT_SUFFIX_I18N,
  DELIVERABLE_PROMPT_TEMPLATE_I18N,
  AUDIENCE_PROMPTS_I18N,
  MOOD_PROMPTS_I18N,
  STYLE_PROMPTS_I18N,
  RATIO_COMPOSITIONS_I18N,
  COMMERCIAL_BASE_I18N,
  PHOTOGRAPHER_REFS_I18N,
  CAMERA_SPECS_I18N,
  VIDEO_DIRECTOR_REFS_I18N,
  pickLang,
} from './prompt-templates-i18n'
import type { TemplateLang } from './prompt-templates-i18n'

export type Engine = '图片生成' | '视频生成'
export type Deliverable = '产品主图' | '详情图' | '白底主图' | '产品单图' | '主图视频' | '种草视频' | '品牌宣传'
export type Platform =
  // International marketplaces
  | 'Amazon' | 'TikTok Shop' | 'Shopee' | 'Instagram' | 'TikTok'
  | 'Temu' | 'AliExpress' | '阿里巴巴' | 'OZON' | 'Lazada' | 'DHgate'
  | 'Coupang' | '11Street' | 'Wayfair' | 'Etsy' | 'Noon' | 'eBay'
  // Domestic (China) marketplaces
  | '淘宝' | '京东' | '拼多多' | '1688' | '小红书' | '抖音'
export type StyleTag = '商务' | '现代' | '简约' | '可爱' | '科技' | '复古' | '时尚' | '动感' | '西式' | 'pop'
export type Audience = '精致女性' | 'Z世代' | '职场精英' | '宝妈群体' | '潮流人群'
export type Mood = '憧憬' | '活力' | '温暖' | '奢华' | '极简' | '趣味'

export const VIDEO_DELIVERABLES: Deliverable[] = ['种草视频', '品牌宣传', '主图视频']
export const IMAGE_DELIVERABLES: Deliverable[] = ['产品主图', '详情图', '白底主图', '产品单图']
export const ALL_DELIVERABLES: Deliverable[] = [...IMAGE_DELIVERABLES, ...VIDEO_DELIVERABLES]

export const ALL_PLATFORMS: Platform[] = [
  // Domestic
  '淘宝', '京东', '拼多多', '1688', '小红书', '抖音',
  // International
  'Amazon', 'TikTok', 'TikTok Shop', 'Instagram', 'Shopee', 'Temu', 'AliExpress',
  '阿里巴巴', 'OZON', 'Lazada', 'DHgate', 'Coupang', '11Street', 'Wayfair', 'Etsy', 'Noon', 'eBay',
]

// Platforms whose UI pills live under the 国内电商 tab (drives China market when
// ecomType isn't explicitly set, and lets the page map a 国内 selection cleanly).
export const DOMESTIC_PLATFORM_SET: Set<Platform> = new Set([
  '淘宝', '京东', '拼多多', '1688', '小红书', '抖音',
])
export const ALL_STYLE_TAGS: StyleTag[] = ['简约', '时尚', '可爱', '科技', '商务', '复古', '动感', '西式', 'pop', '现代']
export const ALL_AUDIENCES: Audience[] = ['精致女性', 'Z世代', '职场精英', '宝妈群体', '潮流人群']
export const ALL_MOODS: Mood[] = ['憧憬', '活力', '温暖', '奢华', '极简', '趣味']

// Short display labels for tight UI chips
export const DELIVERABLE_SHORT: Record<Deliverable, string> = {
  '产品主图': '主图',
  '详情图': '详情图',
  '白底主图': '白底',
  '产品单图': '单图',
  '主图视频': '主图视频',
  '种草视频': '种草',
  '品牌宣传': '品牌视频',
}

// Platform routing: ratio defaults + UI accent color.
// The per-platform PROMPT aesthetic now lives in PLATFORM_PROMPT_SUFFIX_I18N
// (src/lib/prompt-templates-i18n.ts) as bilingual {zh,en} data — single source of
// truth, read by deriveOrchestration. Keep this struct to its routing/UI fields.
export const PLATFORM_CONFIGS: Record<Platform, {
  ratioDefault: string
  color: string
}> = {
  '小红书':      { ratioDefault: '3:4',  color: '#FF2442' },
  'TikTok':      { ratioDefault: '9:16', color: '#69C9D0' },
  'Amazon':      { ratioDefault: '1:1',  color: '#FF9900' },
  '抖音':        { ratioDefault: '9:16', color: '#161823' },
  'Instagram':   { ratioDefault: '4:5',  color: '#E1306C' },
  'TikTok Shop': { ratioDefault: '9:16', color: '#EE1D52' },
  'Shopee':      { ratioDefault: '1:1',  color: '#EE4D2D' },
  // ── Domestic (China) marketplaces ──────────────────────────────────────────
  '淘宝':        { ratioDefault: '3:4',  color: '#FF5000' },
  '京东':        { ratioDefault: '1:1',  color: '#CC0000' },
  '拼多多':      { ratioDefault: '3:4',  color: '#E02E24' },
  '1688':        { ratioDefault: '1:1',  color: '#FF6A00' },
  // ── International marketplaces ─────────────────────────────────────────────
  'Temu':        { ratioDefault: '1:1',  color: '#FF6600' },
  'AliExpress':  { ratioDefault: '1:1',  color: '#FF6A00' },
  '阿里巴巴':    { ratioDefault: '1:1',  color: '#FF6A00' },
  'OZON':        { ratioDefault: '1:1',  color: '#005BFF' },
  'Lazada':      { ratioDefault: '1:1',  color: '#6B2D8B' },
  'DHgate':      { ratioDefault: '1:1',  color: '#E60026' },
  'Coupang':     { ratioDefault: '1:1',  color: '#E31837' },
  '11Street':    { ratioDefault: '1:1',  color: '#E60028' },
  'Wayfair':     { ratioDefault: '4:3',  color: '#7B189F' },
  'Etsy':        { ratioDefault: '1:1',  color: '#F1641E' },
  'Noon':        { ratioDefault: '1:1',  color: '#FEEE00' },
  'eBay':        { ratioDefault: '1:1',  color: '#E53238' },
}

// Deliverable-level: upload routing, cost, recommended ratio, UI description.
// The per-deliverable structural PROMPT template now lives in
// DELIVERABLE_PROMPT_TEMPLATE_I18N (src/lib/prompt-templates-i18n.ts) as bilingual
// {zh,en} data — single source of truth, read by deriveOrchestration.
export const DELIVERABLE_CONFIGS: Record<Deliverable, {
  uploadLabel: string
  ratioRecommended: string
  cost: number
  description: string
}> = {
  '产品主图':   { uploadLabel: '上传产品图',   ratioRecommended: '1:1',  cost: 20, description: '转化率优化主图' },
  '详情图':     { uploadLabel: '上传产品图',   ratioRecommended: '3:4',  cost: 20, description: '多角度产品展示' },
  '白底主图':   { uploadLabel: '上传产品图',   ratioRecommended: '1:1',  cost: 15, description: '纯白背景电商标准' },
  '产品单图':   { uploadLabel: '上传产品图',   ratioRecommended: '1:1',  cost: 20, description: '单品场景展示' },
  '主图视频':   { uploadLabel: '上传产品图',   ratioRecommended: '1:1',  cost: 40, description: '电商主图动态视频' },
  '种草视频':   { uploadLabel: '上传参考图',   ratioRecommended: '9:16', cost: 50, description: '小红书/抖音种草' },
  '品牌宣传':   { uploadLabel: '上传品牌素材', ratioRecommended: '16:9', cost: 60, description: '品牌形象宣传片' },
}

// NOTE: The fallback prompt fragments (audience / mood / style / ratio / quality
// baseline / photographer + camera + director references) previously lived here as
// English-only consts. They now live in src/lib/prompt-templates-i18n.ts as
// bilingual {zh,en} tables (single source of truth, language selected by market /
// input in deriveOrchestration). See that file for AUDIENCE_PROMPTS_I18N,
// MOOD_PROMPTS_I18N, STYLE_PROMPTS_I18N, RATIO_COMPOSITIONS_I18N,
// COMMERCIAL_BASE_I18N, PHOTOGRAPHER_REFS_I18N, CAMERA_SPECS_I18N,
// VIDEO_DIRECTOR_REFS_I18N.

// ── Orchestration config output ───────────────────────────────────────────────

export interface OrchestrationConfig {
  hiddenPromptTemplate: string
  cost: number
  backendRoute: string
  streamMode: 'SSE' | 'direct'
  effectiveRatio: string
  uploadLabel: string
  isVideoMode: boolean
}

export function deriveOrchestration(state: {
  engine: Engine
  deliverable: Deliverable | null
  platform: Platform | null
  style: StyleTag | null
  audience: Audience | null
  mood: Mood | null
  ratio: string
  videoModel: 'seeddance' | 'veo3'
  // 'domestic' forces China market aesthetics, 'international' forces Western.
  // Drives the "direct generate" path (AI优化 off) where this template is the
  // only prompt the model sees — without it, ecomType had zero effect there.
  ecomType?: 'international' | 'domestic'
  // Language of the FALLBACK template text (the only prompt the model sees when
  // AI优化 is off/fails). Explicit override (e.g. Chinese input on a Western
  // platform → still 'zh'); when omitted, derived from market below.
  promptLang?: TemplateLang
}): OrchestrationConfig {
  const { engine, deliverable, platform, style, audience, mood, ratio, videoModel, ecomType, promptLang } = state
  const delivCfg = deliverable ? DELIVERABLE_CONFIGS[deliverable] : null
  const platformCfg = platform ? PLATFORM_CONFIGS[platform] : null
  // Engine is the authoritative source — not inferred from deliverable
  const isVideoMode = engine === '视频生成'

  // Effective ratio cascades: explicit > platform default > deliverable recommendation > square
  const effectiveRatio =
    ratio !== '智能比例'
      ? ratio
      : platformCfg?.ratioDefault ?? delivCfg?.ratioRecommended ?? '1:1'

  // Hidden commercial prompt — layered in priority order
  const parts: string[] = []

  // Layer 0: Market aesthetic frame (China vs Western). Resolved from ecomType
  // when set, else inferred from whether the platform is a domestic one. This is
  // the only place ecomType reaches the "direct generate" (AI优化 off) path.
  const market: 'China' | 'Western' =
    ecomType === 'domestic'
      ? 'China'
      : ecomType === 'international'
        ? 'Western'
        : (platform && DOMESTIC_PLATFORM_SET.has(platform) ? 'China' : 'Western')

  // Language of the fallback template. Explicit promptLang wins (lets a Chinese
  // brief on a Western platform still read Chinese); otherwise the China market
  // gets 中文 and the Western market gets English. The entire template is emitted
  // in ONE language so the model never sees a mixed-language prompt.
  const lang: TemplateLang = promptLang ?? (market === 'China' ? 'zh' : 'en')

  parts.push(pickLang(MARKET_RULES_I18N[market], lang))

  // Layer 1: Deliverable structural constraints (composition architecture)
  if (deliverable) parts.push(pickLang(DELIVERABLE_PROMPT_TEMPLATE_I18N[deliverable], lang))

  // Layer 2: Platform-native visual language
  if (platform) parts.push(pickLang(PLATFORM_PROMPT_SUFFIX_I18N[platform], lang))

  // Layer 3: Target audience psychology
  if (audience) parts.push(pickLang(AUDIENCE_PROMPTS_I18N[audience], lang))

  // Layer 4: Emotional arc and mood conditioning
  if (mood) parts.push(pickLang(MOOD_PROMPTS_I18N[mood], lang))

  // Layer 5: Style aesthetic overlay
  if (style) parts.push(pickLang(STYLE_PROMPTS_I18N[style], lang))

  // Layer 6: Ratio-aware composition planning
  if (RATIO_COMPOSITIONS_I18N[effectiveRatio]) parts.push(pickLang(RATIO_COMPOSITIONS_I18N[effectiveRatio], lang))

  // Layer 7: Commercial quality baseline (always present)
  parts.push(pickLang(COMMERCIAL_BASE_I18N, lang))

  // Layer 8: Cinematic reference — director refs for video, photographer refs for images (skipped for 白底主图)
  if (deliverable !== '白底主图') {
    if (isVideoMode) {
      const videoRef = deliverable ? pickLang(VIDEO_DIRECTOR_REFS_I18N[deliverable as Deliverable], lang) : ''
      const styleVideoRef = style ? pickLang(VIDEO_DIRECTOR_REFS_I18N[style as StyleTag], lang) : (mood ? pickLang(VIDEO_DIRECTOR_REFS_I18N[mood as Mood], lang) : '')
      if (videoRef) parts.push(videoRef)
      else if (styleVideoRef) parts.push(styleVideoRef)
    } else {
      const photographerRef = style ? pickLang(PHOTOGRAPHER_REFS_I18N[style], lang) : (mood ? pickLang(PHOTOGRAPHER_REFS_I18N[mood], lang) : '')
      const cameraSpec = style ? pickLang(CAMERA_SPECS_I18N[style], lang) : ''
      if (photographerRef) parts.push(photographerRef)
      if (cameraSpec) parts.push(cameraSpec)
    }
  }

  return {
    hiddenPromptTemplate: parts.join('. '),
    cost: delivCfg?.cost ?? 20,
    // SeedDance routes to /api/generate-ark, which submits to Volcengine Ark
    // when ARK_VIDEO_ENABLED is on and falls back to fal SeedDance (today's
    // flow) when off — a single server-side flag is the revert switch, so this
    // client-safe routing stays the same in both states. Veo3 unchanged.
    backendRoute: isVideoMode
      ? (videoModel === 'veo3' ? '/api/generate-veo3' : '/api/generate-ark')
      : '/api/generate-stream',
    streamMode: isVideoMode ? 'direct' : 'SSE',
    effectiveRatio,
    uploadLabel: delivCfg?.uploadLabel ?? '上传参考图',
    isVideoMode,
  }
}

// Combines user's simple input with the full hidden commercial prompt
export function buildCommercialPrompt(userText: string, hiddenTemplate: string): string {
  if (!hiddenTemplate) return userText
  return `${userText}. ${hiddenTemplate}`
}
