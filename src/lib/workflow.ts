// Creative orchestration engine.
// Every config value here is a routing + prompt-injection decision, not a UI label.

import { MARKET_RULES } from './prompt-framework'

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

// Platform routing: ratio defaults, composition density, aesthetic conditioning
export const PLATFORM_CONFIGS: Record<Platform, {
  ratioDefault: string
  color: string
  promptSuffix: string
}> = {
  '小红书':      { ratioDefault: '3:4',  color: '#FF2442', promptSuffix: 'Xiaohongshu 种草 lifestyle aesthetic, emotional social-native composition, collage-style framing, cute typography zones, relatable influencer warmth, scroll-stopping visual hook' },
  'TikTok':      { ratioDefault: '9:16', color: '#69C9D0', promptSuffix: 'TikTok viral hook composition, mobile-first vertical framing, bold opening visual impact, short-form attention-optimized, impulse-trigger visual language' },
  'Amazon':      { ratioDefault: '1:1',  color: '#FF9900', promptSuffix: 'Amazon e-commerce standard, clean white background, product-first composition, catalog-grade clarity lighting, whitespace-heavy trust-optimized layout' },
  '抖音':        { ratioDefault: '9:16', color: '#161823', promptSuffix: 'Douyin vertical commerce, attention hook in first visual frame, high-energy kinetic composition, live-commerce aesthetic, desire-triggering product reveal' },
  'Instagram':   { ratioDefault: '4:5',  color: '#E1306C', promptSuffix: 'Instagram editorial luxury composition, cinematic premium framing, aspirational lifestyle aesthetic, feed-optimized hero product shot, brand-elevated visual language' },
  'TikTok Shop': { ratioDefault: '9:16', color: '#EE1D52', promptSuffix: 'TikTok Shop commerce conversion, mobile-first vertical product showcase, viral-adjacent aesthetic, social proof visual language, impulse-buy trigger composition' },
  'Shopee':      { ratioDefault: '1:1',  color: '#EE4D2D', promptSuffix: 'Shopee Southeast Asia e-commerce warmth, inviting value-forward composition, clear product hero, promotional energy with trust signals' },
  // ── Domestic (China) marketplaces ──────────────────────────────────────────
  '淘宝':        { ratioDefault: '3:4',  color: '#FF5000', promptSuffix: 'Taobao 淘宝 promotional e-commerce energy, product hero with lifestyle context, bold discount and price signals, Chinese headline copy zones, warm conversion-forward composition' },
  '京东':        { ratioDefault: '1:1',  color: '#CC0000', promptSuffix: 'JD 京东 clean professional layout, product clarity first, blue and white trust palette, reliability and authenticity signals, catalog-grade precision' },
  '拼多多':      { ratioDefault: '3:4',  color: '#E02E24', promptSuffix: 'Pinduoduo 拼多多 high-energy value composition, bright saturated colors, group-buy excitement, bold price-value emphasis, punchy Chinese typography zones' },
  '1688':        { ratioDefault: '1:1',  color: '#FF6A00', promptSuffix: '1688 B2B wholesale sourcing aesthetic, multiple product variants visible, factory and bulk credibility, specifications-forward layout, trade-buyer trust signals' },
  // ── International marketplaces ─────────────────────────────────────────────
  'Temu':        { ratioDefault: '1:1',  color: '#FF6600', promptSuffix: 'Temu value-forward marketplace composition, bold pricing signals, bright energetic colors, comparison-friendly framing, impulse-deal visual language' },
  'AliExpress':  { ratioDefault: '1:1',  color: '#FF6A00', promptSuffix: 'AliExpress global-buyer appeal, multi-language-friendly clean layout, product specifications visible, international shipping trust cues, value-forward hero' },
  '阿里巴巴':    { ratioDefault: '1:1',  color: '#FF6A00', promptSuffix: 'Alibaba 阿里巴巴 B2B sourcing aesthetic, wholesale credibility, multiple variants and specs visible, factory-direct trust signals, trade-buyer professional layout' },
  'OZON':        { ratioDefault: '1:1',  color: '#005BFF', promptSuffix: 'OZON Russian-market e-commerce, clean product shots, Cyrillic-friendly text zones, seasonal promotional feel, trust-forward neutral composition' },
  'Lazada':      { ratioDefault: '1:1',  color: '#6B2D8B', promptSuffix: 'Lazada Southeast Asia marketplace, clean product presentation, obvious deal and discount signals, product features clearly called out, trust-building layout' },
  'DHgate':      { ratioDefault: '1:1',  color: '#E60026', promptSuffix: 'DHgate wholesale and bulk-buyer aesthetic, multiple variants shown, factory credibility, specification-table-friendly layout, value-at-scale signals' },
  'Coupang':     { ratioDefault: '1:1',  color: '#E31837', promptSuffix: 'Coupang Korean marketplace, fast-commerce clean product hero, Korean-friendly text zones, rocket-delivery trust signals, crisp catalog clarity' },
  '11Street':    { ratioDefault: '1:1',  color: '#E60028', promptSuffix: '11Street Korean marketplace, bright promotional energy, clear product hero, deal-badge friendly composition, Korean headline zones, trust-forward layout' },
  'Wayfair':     { ratioDefault: '4:3',  color: '#7B189F', promptSuffix: 'Wayfair home and lifestyle context, room-setting product photography, aspirational interior staging, neutral warm tones, lifestyle-in-context composition' },
  'Etsy':        { ratioDefault: '1:1',  color: '#F1641E', promptSuffix: 'Etsy handmade and artisan aesthetic, natural organic textures, warm intimate product photography, story-first craft presentation, maker authenticity' },
  'Noon':        { ratioDefault: '1:1',  color: '#FEEE00', promptSuffix: 'Noon Middle East marketplace, clean bright product hero, Arabic-friendly text zones, premium-value composition, regional trust and quality signals' },
  'eBay':        { ratioDefault: '1:1',  color: '#E53238', promptSuffix: 'eBay marketplace listing clarity, clean neutral background, product fills frame, condition and detail visible, trustworthy buyer-confidence composition' },
}

// Deliverable-level: composition constraints, upload routing, cost, hidden structural template
export const DELIVERABLE_CONFIGS: Record<Deliverable, {
  promptTemplate: string
  uploadLabel: string
  ratioRecommended: string
  cost: number
  description: string
}> = {
  '产品主图':   {
    promptTemplate: 'e-commerce hero image, conversion-optimized product composition, attention-directing visual hierarchy, brand-elevated showcase, premium product presentation',
    uploadLabel: '上传产品图', ratioRecommended: '1:1', cost: 20, description: '转化率优化主图',
  },
  '详情图':     {
    promptTemplate: 'product detail multi-panel storytelling composition, lifestyle context integration, feature benefit callout framing, warm showcase lighting, narrative product layout',
    uploadLabel: '上传产品图', ratioRecommended: '3:4', cost: 20, description: '多角度产品展示',
  },
  '白底主图':   {
    promptTemplate: 'pure white background only, perfectly centered product isolation, catalog-standard shadow-free studio lighting, clinical clean edges, zero environmental distraction, e-commerce main image standard',
    uploadLabel: '上传产品图', ratioRecommended: '1:1', cost: 15, description: '纯白背景电商标准',
  },
  '产品单图':   {
    promptTemplate: 'single product hero shot in aspirational contextual environment, brand-consistent lifestyle staging, commercial photography depth and dimension, premium product placement',
    uploadLabel: '上传产品图', ratioRecommended: '1:1', cost: 20, description: '单品场景展示',
  },
  '主图视频':   {
    promptTemplate: 'product reveal motion sequence, studio lighting animation, feature highlight loop with cinematic timing, e-commerce attention hook opening, commercial pacing and rhythm',
    uploadLabel: '上传产品图', ratioRecommended: '1:1', cost: 40, description: '电商主图动态视频',
  },
  '种草视频':   {
    promptTemplate: 'UGC influencer lifestyle aesthetic, emotional immersion opening shot, Xiaohongshu Douyin authentic hook, genuine recommendation visual language, social commerce pacing, relatable everyday lifestyle context',
    uploadLabel: '上传参考图', ratioRecommended: '9:16', cost: 50, description: '小红书/抖音种草',
  },
  '品牌宣传':   {
    promptTemplate: 'cinematic luxury brand film composition, premium editorial motion aesthetic, commercial brand storytelling arc, aspirational identity reinforcement, high production value, narrative brand journey',
    uploadLabel: '上传品牌素材', ratioRecommended: '16:9', cost: 60, description: '品牌形象宣传片',
  },
}

// Audience psychology — injected as hidden conditioning
export const AUDIENCE_PROMPTS: Record<Audience, string> = {
  '精致女性': 'aspirational feminine luxury aesthetic, soft iridescent editorial lighting, pearl and blush rose color harmony, effortless elegance visual language, premium skincare and beauty campaign sensibility',
  'Z世代':    'Gen Z bold graphic authenticity, unexpected vivid color combinations, digital-native lo-fi aesthetic, meme-adjacent visual confidence, unfiltered social-first energy, culture-aware composition',
  '职场精英': 'sophisticated premium professional aesthetic, high-contrast confidence-signaling composition, premium material textures, authoritative brand visual language, trust and competence signals',
  '宝妈群体': 'warm approachable family-friendly lighting, authentic relatable everyday moments, safety and nurture visual signals, soft natural organic palette, genuine emotional connection and warmth',
  '潮流人群': 'hyper-current streetwear aesthetic, trend-forward cultural moment framing, influencer-ready composition, bold statement visual language, community-signaling design codes',
}

// Mood/emotional arc — the emotional journey the image takes the viewer on
export const MOOD_PROMPTS: Record<Mood, string> = {
  '憧憬': 'aspirational lifestyle elevation, soft cinematic bokeh depth of field, golden hour warmth, dreamlike atmospheric haze, desire-triggering emotional visual storytelling, gentle aspiration',
  '活力': 'energetic dynamic diagonal composition, vivid saturated high-contrast palette, kinetic motion-blur accents, youthful explosive energy, momentum-forward visual pacing',
  '温暖': 'warm golden intimate lighting, cozy organic natural material textures, emotionally resonant soft atmosphere, rich shadow warmth, home-comfort and belonging visual language',
  '奢华': 'cinematic luxury editorial lighting, premium dark velvet rich background palette, metallic and glass material textures, high-fashion opulent composition, exclusive desire triggers',
  '极简': 'pure Zen minimalist composition, maximum white negative space, single hero element in isolation, clean geometric visual restraint, Muji aesthetic precision and calm',
  '趣味': 'playful unexpected color pop moments, whimsical joyful compositional elements, fun delight-triggering visual surprises, lighthearted social-native energy, smile-inducing composition',
}

// Style aesthetic conditioning — applied over everything
export const STYLE_PROMPTS: Record<StyleTag, string> = {
  '商务': 'professional business aesthetic, clean corporate visual system, trust-signaling authoritative palette, competence-forward composition',
  '现代': 'contemporary modernist design language, current geometric layout system, sleek visual language, on-trend design codes',
  '简约': 'minimalist essentialist composition, generous intentional negative space, restrained palette, calm visual hierarchy',
  '可爱': 'kawaii sweet aesthetic, soft pastel color palette, playful rounded typography zones, cute illustrated accent elements, joyful and approachable',
  '科技': 'futuristic tech aesthetic, dark cinematic background base, neon accent glow lighting, digital precision grid, holographic UI interface elements',
  '复古': 'vintage retro aesthetic, warm film grain texture, retro serif typography zones, nostalgic color grading warmth, aged character and patina',
  '时尚': 'high-fashion editorial composition, bold high-contrast dramatic framing, runway and designer brand visual language, avant-garde compositional confidence',
  '动感': 'dynamic kinetic energy composition, diagonal motion lines, speed blur elements, bold impact typography, high-energy aggressive pacing',
  '西式': 'Western luxury heritage aesthetic, classical proportion and balance, premium European brand visual language, timeless elegant restraint',
  'pop': 'pop art graphic maximalism, bold primary flat color palette, high-contrast halftone graphic, Andy Warhol-influenced visual punch',
}

// Ratio-aware composition planning — structural instructions per format
export const RATIO_COMPOSITIONS: Record<string, string> = {
  '9:16': 'vertical full-bleed composition for mobile Stories and Reels, subject anchored in upper visual third with breathing room, lower quarter reserved for CTA and text overlay',
  '1:1':  'centered square composition with symmetrically balanced negative space, product as focal hero centered in golden ratio, feed-optimized stable framing',
  '4:5':  'portrait editorial format with generous visual headroom above subject, Instagram feed-optimal proportion, editorial magazine-style layout breathing room',
  '16:9': 'cinematic widescreen horizontal sweep, environmental storytelling with foreground-midground-background depth layers, landscape-optimized commercial composition',
  '3:4':  'vertical lifestyle portrait format optimized for 小红书 and Pinterest scroll, product in lifestyle context with aspirational integration, vertical-scroll-stopping proportion',
  '4:3':  'horizontal presentation format, balanced editorial composition, product catalogue proportions with context depth',
  '21:9': 'ultra-cinematic letterbox, maximum visual drama and depth, premium brand film aesthetic, horizontal epic environment sweep',
}

// Universal commercial quality baseline — always appended
export const COMMERCIAL_BASE =
  'professional commercial advertising photography, high production value studio quality, sharp focus with intentional depth of field, premium product campaign aesthetic, photorealistic detail rendering'

// Photographer / director references — injected when a style or mood is selected
// These are the single most powerful specificity signal for image generation models
export const PHOTOGRAPHER_REFS: Partial<Record<StyleTag | Mood, string>> = {
  '时尚': 'Carine Roitfeld editorial art direction, Nick Knight high-fashion studio lighting, Vogue Italia spread aesthetic',
  '复古': 'Nan Goldin intimate documentary gaze, William Eggleston deadpan color saturation, COLORS Magazine raw editorial',
  '奢华': 'Tim Walker surrealist luxury staging, Mario Testino aspirational warmth, AnOther Magazine premium editorial',
  '简约': 'Juergen Teller raw flat-light aesthetic, System Magazine minimalist editorial, Wolfgang Tillmans quiet objectivity',
  '可爱': 'Scandinavian children\'s book illustration sensibility, Comme des Garçons playful campaign energy, warm folk-art craft aesthetic',
  '科技': 'Wired Magazine tech editorial direction, Philip-Lorca diCorcia harsh strobe precision, clean advertising campaign visual language',
  'pop': 'David LaChapelle maximalist pop direction, i-D Magazine graphic editorial energy, Andy Warhol-adjacent visual confidence',
  '西式': 'Herb Ritts classical California light, Irving Penn still-life precision, Vogue Paris heritage editorial',
  '憧憬': 'Petra Collins soft-focus feminine reverie, Harley Weir hazy atmospheric intimacy, dreamy editorial campaign',
  '温暖': 'Rineke Dijkstra honest documentary warmth, Jamie Hawkesworth rural English light, Apartamento intimate domestic editorial',
  '活力': 'Terry Richardson high-energy flash, i-D Magazine youthful energy, Purple Magazine raw vitality',
  '极简': 'Wolfgang Tillmans quiet objectivity, System Magazine restraint, Takashi Homma deadpan suburban light',
  '趣味': 'Toilet Paper Magazine absurdist humor, Viviane Sassen playful color, Ren Hang raw joyful candor',
}

// Camera + film stock specs — injected per style for optical signature specificity
export const CAMERA_SPECS: Partial<Record<StyleTag, string>> = {
  '时尚': 'shot on Hasselblad X2D medium format, 80mm portrait lens, Fuji Pro 400H film emulation, soft studio strobe from camera-left',
  '复古': 'shot on 35mm Canon AE-1, 50mm standard lens, Kodak Portra 400 pushed one stop, authentic film grain, warm amber color science',
  '商务': 'shot on Phase One IQ4 150MP, 110mm telephoto lens, large format precision, hard side-light from upper-left, deep shadow fill',
  '科技': 'shot on Sony A7R V, 24mm ultra-sharp architectural lens, clinical digital clarity, zero grain, cooled daylight-balanced studio strobe',
  '简约': 'shot on Leica Q3, 28mm f/1.7, soft overcast natural light, minimal shadow, Fuji Acros-inspired tonal restraint',
  '动感': 'shot on Canon R3, 70-200mm telephoto, 1/2000s freeze shutter, hard direct flash from camera-front, high-contrast JPG rendering',
  '可爱': 'shot on Sony ZV-E10, 35mm f/1.8, soft beauty dish overhead, warm white balance, gentle skin-smoothing light quality',
  '西式': 'shot on Mamiya RZ67 medium format, 110mm lens, Kodak Ektar 100 saturated color, soft north-light window diffusion',
  'pop': 'shot on Canon 1DX, 50mm f/1.2, ring flash on-axis, pure white paper backdrop, oversaturated vivid JPEG rendering',
}

// Director / DOP references for video — parallel to PHOTOGRAPHER_REFS for images
// These are injected in Layer 8 when generating video, replacing the photo-specific refs
export const VIDEO_DIRECTOR_REFS: Partial<Record<Deliverable | StyleTag | Mood, string>> = {
  '种草视频': 'iPhone Cinematic Mode UGC energy, Bo Burnham Inside one-take intimacy, Euphoria-era candid warmth, social-native documentary handheld',
  '品牌宣传': 'Roger Deakins precision framing, Emmanuel Lubezki flowing naturalistic light, Wong Kar-wai color-saturated slow cinema, controlled long-take pacing',
  '主图视频': 'Philip Bloom commercial product cinematography, clean studio strobe control, shallow depth-of-field product isolation, deliberate reveal pacing',
  '科技':     'Ex Machina clinical cold precision, Blade Runner 2049 deep-focus atmospheric haze (Roger Deakins), neon-accent chiaroscuro',
  '时尚':     'Bruno Delbonnel desaturated color science, slow Wes Anderson symmetrical zoom, muted palette punctuated by one saturated accent',
  '复古':     'Gordon Willis shadow-dominant low-key, warm tungsten film stock (Kodak 5207), Super 8 grain texture, intimate handheld documentary',
  '奢华':     'Luca Guadagnino sensory slow cinema, Emmanuel Lubezki magic-hour naturalism, tactile material close-ups with long takes',
  '活力':     'kinetic crash-zoom energy, vivid oversaturated color, fast handheld alternation, high-speed slow-motion peak moments',
}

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
}): OrchestrationConfig {
  const { engine, deliverable, platform, style, audience, mood, ratio, videoModel, ecomType } = state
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
  parts.push(MARKET_RULES[market])

  // Layer 1: Deliverable structural constraints (composition architecture)
  if (delivCfg) parts.push(delivCfg.promptTemplate)

  // Layer 2: Platform-native visual language
  if (platformCfg) parts.push(platformCfg.promptSuffix)

  // Layer 3: Target audience psychology
  if (audience) parts.push(AUDIENCE_PROMPTS[audience])

  // Layer 4: Emotional arc and mood conditioning
  if (mood) parts.push(MOOD_PROMPTS[mood])

  // Layer 5: Style aesthetic overlay
  if (style) parts.push(STYLE_PROMPTS[style])

  // Layer 6: Ratio-aware composition planning
  if (RATIO_COMPOSITIONS[effectiveRatio]) parts.push(RATIO_COMPOSITIONS[effectiveRatio])

  // Layer 7: Commercial quality baseline (always present)
  parts.push(COMMERCIAL_BASE)

  // Layer 8: Cinematic reference — director refs for video, photographer refs for images (skipped for 白底主图)
  if (deliverable !== '白底主图') {
    if (isVideoMode) {
      const videoRef = deliverable ? (VIDEO_DIRECTOR_REFS[deliverable as Deliverable] ?? '') : ''
      const styleVideoRef = style ? (VIDEO_DIRECTOR_REFS[style as StyleTag] ?? '') : (mood ? (VIDEO_DIRECTOR_REFS[mood as Mood] ?? '') : '')
      if (videoRef) parts.push(videoRef)
      else if (styleVideoRef) parts.push(styleVideoRef)
    } else {
      const photographerRef = style ? (PHOTOGRAPHER_REFS[style] ?? '') : (mood ? (PHOTOGRAPHER_REFS[mood] ?? '') : '')
      const cameraSpec = style ? (CAMERA_SPECS[style] ?? '') : ''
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
