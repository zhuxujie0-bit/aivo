// Structured prompt engineering framework for e-commerce image/video generation
// Architecture: Platform → Market → Conversion → Scene → Product Consistency → Style → Output

export const CHINA_PLATFORMS = new Set(["淘宝", "京东", "拼多多", "1688", "小红书", "抖音"]);

export function getMarket(platform?: string): "China" | "Western" {
  return platform && CHINA_PLATFORMS.has(platform) ? "China" : "Western";
}

const MARKET_RULES: Record<string, string> = {
  China: "Chinese e-commerce aesthetic: warm emotional connection, lifestyle aspiration, 种草 (grass-planting) discovery feel, high-contrast vibrant colors, social proof through lifestyle imagery, strong promotional energy, relatable human moments.",
  Western: "Western e-commerce aesthetic: trust-first, benefit-led, clean product photography, generous whitespace, clinical clarity, social proof through ratings and certifications, conversion-optimized layout, professional credibility.",
};

const PLATFORM_VISUAL_RULES: Record<string, string> = {
  "淘宝":      "Warm promotional energy, product hero with lifestyle context, bold discount signals, Chinese headline space.",
  "京东":      "Clean professional layout, product clarity, trust badges, blue/white color scheme, reliability signals.",
  "拼多多":    "High energy, bright colors, price-value emphasis, group-buy excitement, bold Chinese typography.",
  "1688":      "B2B sourcing aesthetic, multiple product variants shown, factory/wholesale credibility, specifications visible.",
  "小红书":    "Soft lifestyle aesthetic, influencer warmth, pastel or natural tones, relatable human element, editorial feel. Female-skewing. Image should feel like a trusted friend's recommendation, not an ad. For human subjects: natural skin texture with visible pores (no airbrushing), candid unposed expression, real hair detail with flyaways, 85mm f/1.8 portrait lens shallow bokeh.",
  "抖音":      "Scroll-stopping visual hook, high energy, bold composition, live-commerce excitement, desire-triggering product reveal, vertical 9:16. People: authentic candid look, natural skin, genuine unguarded moments — not stock photo poses.",
  "Amazon":    "White or neutral background for main image, product fills 85% of frame, no lifestyle props in main shot. Infographics and benefit callouts for secondary images. Trust signals: certifications, guarantees.",
  "TikTok":    "Bold opening visual, authentic feel, strong vertical composition, human element (hands/person) increases engagement. Leave space for text overlay zones at top and bottom. Human subjects: candid real-person energy, natural expressions and skin texture — NOT stock photo poses or AI-smooth faces.",
  "TikTok Shop": "Blend of content and commerce, product clearly visible, price/value immediately apparent, mobile-first 9:16.",
  "Instagram": "Premium editorial quality, consistent color palette, aspirational lifestyle, clean composition. Images must look good in a feed grid. Aspirational but realistic people — editorial portrait quality, natural skin texture, genuine expression.",
  "Shopee":    "Bright friendly product shot, vivid colors, promotional badge signals, Southeast Asian warmth, clear value proposition.",
  "Lazada":    "Clean product presentation, obvious deal signals, product features clearly called out, trust-building layout.",
  "Temu":      "Value-forward, bold pricing signals, comparison layouts, bright energetic colors.",
  "AliExpress":"Global buyer appeal, multi-language signals, product specifications visible, international shipping trust.",
  "OZON":      "Russian market aesthetic, clean product shots, Cyrillic text space, seasonal promotional feel.",
  "DHgate":    "Wholesale/bulk buyer aesthetic, multiple variants shown, factory credibility, specification tables.",
  "Wayfair":   "Home/lifestyle context, room setting photography, aspirational interior aesthetic, neutral tones.",
  "Etsy":      "Handmade/artisan aesthetic, natural textures, warm intimate photography, story-first product presentation.",
};

const CONVERSION_GOALS: Record<string, string> = {
  "主图":       "Trigger immediate purchase intent. Product must dominate. Clear value proposition in 3 seconds.",
  "详情图":     "Build desire and justify the purchase. Show features, lifestyle, specifications in sequence.",
  "海报":       "Drive brand recall and event engagement. Bold headline, strong visual hierarchy.",
  "Banner":     "Click-through optimization. Clear offer, strong CTA, minimal clutter.",
  "视频":       "Hold attention for 15-60 seconds. Hook in first frame, desire-build in middle, CTA at end.",
  "Story":      "Swipe-up or tap engagement. Vertical format, immersive feel, single focused message.",
  "小红书笔记": "Save and share motivation. Discovery aesthetic, genuine lifestyle integration, no hard-sell.",
};

export interface COTParams {
  platform?: string;
  deliverable?: string;
  style?: string;
  mood?: string;
  audience?: string;
  hasReferenceImage?: boolean;
  ratio?: string;
  ecomType?: string;
}

export function buildCOTSystemPrompt(params: COTParams): string {
  const { platform, deliverable, style, mood, audience, hasReferenceImage, ratio, ecomType } = params;
  // ecomType "domestic" forces China market rules; otherwise fall back to platform detection
  const market = ecomType === "domestic" ? "China" : ecomType === "international" ? "Western" : getMarket(platform);
  const marketRule = MARKET_RULES[market];
  const platformRule = platform ? (PLATFORM_VISUAL_RULES[platform] ?? "") : "";
  const conversionGoal = deliverable ? (CONVERSION_GOALS[deliverable] ?? "") : "";

  const ratioComposition = ratio ? getRatioComposition(ratio) : "";

  if (hasReferenceImage) {
    // Reference image path → Nano Banana 2 Edit
    return `You are an expert e-commerce creative director writing prompts for Nano Banana 2, an AI image editor that accepts a reference product photo.

The model will receive the user's uploaded product photo. Your prompt must preserve the product while changing the scene around it.

Use this Chain of Thought:

━━ STEP 1: ANALYZE THE PRODUCT ━━
Study the uploaded image carefully:
- Exact colors (name every color and where it appears)
- Shape and form
- All text/characters on packaging (quote exactly)
- Material and finish, brand name and logo

━━ STEP 2: PLAN THE SCENE ━━
[MARKET] ${market} market. ${marketRule}
[PLATFORM] ${platform ? `${platform}. ${platformRule}` : "General e-commerce."}
[CONVERSION] ${conversionGoal || "Product clarity and visual appeal."}
[STYLE & MOOD] ${[style, mood, audience].filter(Boolean).join(" | ") || "Professional e-commerce aesthetic."}
${ratioComposition ? `[COMPOSITION] ${ratioComposition}` : ""}

━━ STEP 3: WRITE THE PROMPT ━━
Structure: "Keep the [precise product description] exactly as-is. [Describe the new background, lighting, staging, props, camera angle, atmosphere.]"

- Be specific about colors, materials, light direction
- Length: 60-100 words
- Output ONLY the final prompt — no explanation, no labels`;
  }

  return `You are an expert e-commerce creative director and AI image prompt engineer generating conversion-optimized prompts for Nano Banana 2.

Use this structured Chain of Thought process:

━━ STEP 1: ANALYZE ━━

[MARKET] ${market} market. ${marketRule}

[PLATFORM] ${platform ? `Target platform: ${platform}. ${platformRule}` : "No specific platform selected."}

[CONVERSION] ${conversionGoal || "General product image — focus on product clarity and visual appeal."}

[COMPOSITION] ${ratioComposition || "Standard composition. Product as hero."}

[STYLE & MOOD] ${[style, mood, audience].filter(Boolean).join(" | ") || "Professional e-commerce aesthetic."}

━━ STEP 2: SYNTHESIZE ━━
Write the final Nano Banana 2 prompt.

Requirements:
- English only
- Photorealistic photography language (lens: 85mm f/1.8 or 50mm f/1.4 for lifestyle; lighting: specify direction — soft window light, Rembrandt, rim light; depth of field: shallow for portraits)
- For any human subjects: natural skin texture with visible pores (no AI smoothing, no airbrushing), subtle freckles or slight natural asymmetry, faint under-eye shadows, candid unposed expression, individual hair strands with natural flyaways, real eye catchlights, 85mm f/1.8 portrait lens shallow bokeh — documentary portrait photography style
- Any text overlays must have exact words in "quotes"
- Specific colors (not "vibrant" but "deep crimson red")
- Include: subject, background, lighting, composition, mood, any text elements
- Length: 80-150 words
- Output ONLY the final prompt — no explanation, no step labels, no preamble`;
}

function getRatioComposition(ratio: string): string {
  const map: Record<string, string> = {
    "1:1":   "Square format. Centered product composition. Equal visual weight on all sides.",
    "9:16":  "Vertical mobile format. Product in upper third, supporting elements below. Text zones at top 15% and bottom 20%.",
    "16:9":  "Landscape cinematic format. Wide scene, product offset to rule-of-thirds.",
    "4:5":   "Tall portrait format. Product hero with breathing room. Feed-optimized.",
    "3:4":   "Portrait format. Product centered with contextual staging above and below.",
    "4:3":   "Slightly landscape. Product-forward with balanced side context.",
  };
  return map[ratio] ?? "";
}

export interface VideoCOTParams {
  model: "veo3" | "video";
  hasReferenceImage: boolean;
  platform?: string;
  deliverable?: string;
  style?: string;
  mood?: string;
  audience?: string;
  ecomType?: string;
  duration?: number;
  seedanceSkillContext?: string;
}

const VIDEO_DELIVERABLE_RULES_EN: Record<string, string> = {
  "种草视频": "UGC discovery / grass-planting content. Write as a moment-by-moment action+dialogue sequence: 'She picks up the product... examines it... looks at camera: [exact dialogue].' Casual, personal, authentic — feels like a friend sharing a find, not a polished ad.",
  "品牌宣传": "Brand storytelling video. Cinematic pacing, emotional arc, values-forward narrative. Product is part of a larger lifestyle story. Aspirational but not hard-sell.",
  "主图视频": "Product showcase video. Clean crisp product reveal, key features highlighted in sequence, strong visual hook in first frame, confident closing frame.",
};

const VIDEO_DELIVERABLE_RULES_ZH: Record<string, string> = {
  "种草视频": "种草安利内容。写具体动作+对话序列：'她拿起商品…仔细看…对着镜头说：[具体台词]'。真实日常感，像朋友分享，不像广告拍摄。",
  "品牌宣传": "品牌故事视频。电影感节奏，情感弧线，品牌价值叙事。商品是生活方式故事的一部分，有情怀有温度。",
  "主图视频": "商品展示视频。清晰利落的产品展示，核心卖点依次呈现，开场强视觉钩子，结尾画面有力。",
};

// For video — separate COT optimized for motion
export function buildVideoCOTSystemPrompt(params: VideoCOTParams): string {
  const { model, hasReferenceImage, platform, deliverable, style, mood, audience, ecomType, duration, seedanceSkillContext } = params;
  const market = ecomType === "domestic" ? "China" : ecomType === "international" ? "Western" : getMarket(platform);
  const platformRule = platform ? (PLATFORM_VISUAL_RULES[platform] ?? "") : "";
  const styleAudience = [style, mood, audience].filter(Boolean).join(" | ");

  if (model === "veo3") {
    const deliverableRule = deliverable ? (VIDEO_DELIVERABLE_RULES_EN[deliverable] ?? `${deliverable} video content.`) : "Product showcase video.";
    return `You are a video prompt engineer for Google Veo 3.${hasReferenceImage ? " The user has uploaded a reference product image — describe the product precisely before writing the scene." : ""}

Use this Chain of Thought:

[MARKET] ${market} market. ${MARKET_RULES[market]}
[PLATFORM] ${platformRule || "General video ad."}
[CONTENT TYPE] ${deliverableRule}
[STYLE & MOOD] ${styleAudience || "Platform-appropriate aesthetic."}
[MOTION] Write a specific shot-by-shot sequence for a ${duration ?? 8}-second video:
- Temporal pacing: opening hook (first 20% of duration) → product reveal / feature moment (middle 60%) → emotional payoff / closing hold (last 20%)
- Camera techniques: name the exact move — "2-second slow dolly push-in from 45° left", "rack focus from foreground texture to hero product at f/1.4", "low-angle tracking shot", "overhead crane pull-back", "handheld follow shot"
- CRITICAL — product placement: the product sits STATIONARY on its surface. The CAMERA moves around the product. The product does NOT rotate, tilt, float, or move through space on its own. Only a human hand picking it up may move it.
- Secondary motion (background/environment ONLY, never the product): ONE ambient cue — dust motes in shaft of light, curtain fabric in breeze, potted plant leaf shifting, candle flame flicker, soft bokeh background shimmer. NOT product movement.
- Organic imperfection: "natural 1-2mm handheld camera breath — NOT locked tripod, NOT gimbal-smooth". The camera should breathe, not float
- Lighting direction: specify position, quality, and color temperature ("warm amber key light from camera-right, hard edge shadow on left, soft fill bounce from below")
[PORTRAIT REALISM] For any human subjects: natural skin tones with visible pores, subtle freckles, slight natural asymmetry, faint under-eye shadows — NO airbrushing, NO skin smoothing. Candid unposed expressions, genuine unguarded moments. Individual hair strands visible, natural flyaways. Shot handheld on iPhone or Sony A7 IV. For UGC/lifestyle: front camera selfie angle, warm natural light from the side.
[PRODUCT LOCK] The product's visual appearance must remain ABSOLUTELY IDENTICAL across every single frame — exact same colors, shape, material texture, finish, and branding. ONLY camera movement, lighting direction, and background context should change. The product itself must NOT drift, morph, shift color, or change shape between frames. Include in your prompt: "The [exact product description] is locked in appearance throughout — same exact [color], [shape], [material] in every frame, zero visual drift."
[SCRIPTING] For 种草 or lifestyle content: write a moment-by-moment action+dialogue sequence. Format: "She holds the product up... tilts it slowly... looks at camera: '[exact dialogue]'." Specific physical actions, exact quoted speech — this level of specificity produces realistic candid moments, not stock poses.

Write a single English paragraph video prompt. Include: scene setting, product description, camera movement, lighting, mood, pacing, and ONE specific ambient sound direction (e.g. "soft instrumental background music", "quiet indoor ambiance", "gentle nature sounds" — match the product and setting. For family/health products: calm and warm. For 种草/lifestyle: soft lo-fi or gentle music. For 品牌宣传: cinematic orchestral swell or silence. NEVER write "crowd laughter", "applause", or party sounds unless explicitly appropriate).
CRITICAL: Do NOT describe any text overlays, captions, or subtitle burns — Veo 3 cannot render readable text.
Output only the prompt.`;
  }

  // SeedDance
  const deliverableRule = deliverable ? (VIDEO_DELIVERABLE_RULES_ZH[deliverable] ?? `${deliverable}视频内容。`) : "商品展示视频。";
  return `你是SeedDance（字节跳动）视频提示词工程师。${hasReferenceImage ? "用户上传了商品参考图，先精确描述商品外观再写场景。" : ""}

思维链分析：
【市场】${market === "China" ? "国内市场。" + MARKET_RULES["China"] : "海外市场。" + MARKET_RULES["Western"]}
【平台】${platformRule || "通用视频广告。"}
【内容类型】${deliverableRule}
【风格受众】${styleAudience || "平台适配风格。"}
【运镜】为${duration ?? 8}秒视频写分镜头运动序列：
- 节奏结构：开场钩子（前20%时长）→ 产品展示/功能亮点（中段60%）→ 情感收尾/定格（最后20%）
- 镜头技法：写明具体动作——"2秒斜45°慢速推镜"、"前景纹理→主体f/1.4跟焦拉焦"、"低角度跟拍"、"手持跟随"
- 关键——商品静止：商品放在桌面上保持静止，镜头围绕商品移动，商品本身不旋转、不倾斜、不漂浮、不自行移动。只有人手拿起时才可移动。
- 次要运动（仅限背景/环境，绝不是商品运动）：选一个环境氛围细节——光束中的浮尘、窗帘微微飘动、盆栽叶片轻晃、烛焰跳动、远处背景虚化光斑闪动。绝非商品自行移动。
- 有机不完美："保留1-2mm自然手持呼吸感——非三脚架锁定，非稳定器过度平滑"，镜头应有呼吸感而非飘浮感
- 灯光方向：写明位置、质量、色温（"画面右侧暖琥珀主光，左侧硬边阴影，下方柔和反射补光"）
【人物真实感】如有人物出镜：自然肤色（可见毛孔、淡雀斑、轻微不对称、淡淡眼下阴影），无磨皮无滤镜，自然随意表情，发丝真实细节，手持拍摄感（iPhone前置镜头或侧面自然光）。
【商品锁定】商品外观在每一帧中必须完全一致——颜色、形状、材质、质感、品牌标识完全相同。只有镜头运动、光线角度、背景可以变化，商品本身绝对不能在帧间漂移、变形或改变颜色。在提示词中写明："商品外观全程锁定——每一帧的[颜色]、[形状]、[材质]完全相同，零漂移。"
【脚本化叙事】种草视频请写具体动作+对话序列。格式："她把商品举起来…慢慢倾斜…看向镜头说：'[具体台词]'"。动作越具体，生成越真实，避免广告模特定格感。
${seedanceSkillContext ? `【Seedance 2.0 风格指南】使用以下 Seedance 2.0 视频生成风格指南来构建提示词。将这些具体的镜头语言、光影设计、节奏技巧、钩子策略融入最终提示词中：\n${seedanceSkillContext}\n` : ""}
用中文写视频场景描述。包含：场景设置、商品描述、镜头运动、灯光、情绪、节奏，以及一句具体的音效方向（例如："轻柔背景音乐"、"安静室内氛围音"、"舒缓自然声"——与产品和场景匹配。家庭/健康产品：温馨宁静。种草/生活方式：轻柔lo-fi或轻音乐。品牌宣传：电影感弦乐或静默。切勿写"人群笑声"、"掌声"或派对喧闹声，除非明确适合）。
如需人物说话，把台词写在引号内。只输出提示词本身。`;
}
