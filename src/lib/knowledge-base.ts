// Knowledge base: platform rules, examples, and detail page format templates
export const DETAIL_PAGE_FORMAT_CHINESE = `Chinese e-commerce 详情图 — 8 sections in this exact order:
1. 品牌主图 Hero Banner — full-bleed product hero, brand name large, bold 1-line tagline, deep brand color background
2. 痛点共鸣 Pain Point Hook — large question headline (e.g. "你的腰，还好吗？"), 3-4 relatable problem icons with short labels, emotional empathy tone
3. 核心数据 Key Stats — 3-5 oversized bold numbers proving effectiveness (e.g. 50000+用户, 97%好评率, 4.9★), dark high-contrast background
4. 六大核心优势 Core Advantages — 6-cell icon grid, each cell: icon + bold benefit headline + 1-line explanation, brand color accents
5. 横向对比 Competitor Comparison — table: column 1 = our product highlighted in brand color, columns 2-3 = "竞品A" "竞品B", rows = 5-6 key features, ✓/✗ symbols
6. 科学原理 Technology/Process — cross-section diagram or numbered 3-step process, scientific/clinical visuals, annotation callouts with data
7. 使用场景 Usage Scenarios — 4-panel grid, each panel = different lifestyle setting (office/home/travel/gym), product clearly in use with real people
8. 品质+购买保障 Guarantee — top half: 3-4 certification badges + trust numbers; bottom half: 4 icons in a row (退款保障/正品保证/极速发货/售后服务); compact specs table at very bottom`;

export const DETAIL_PAGE_FORMAT_WESTERN = `Western e-commerce product detail page — 6 sections in this exact order:
1. Hero Banner — clean lifestyle hero shot, product dominant, bold English benefit headline, white/neutral or brand color background
2. Key Benefits — 3 benefit callout boxes with icons and short English headlines, clean whitespace, trust-first aesthetic
3. Product Features — close-up detail shots with annotation arrows pointing to features, clinical product photography
4. Lifestyle Usage — real person using the product in aspirational context, generous whitespace, authentic feel
5. Comparison — clean table: our product vs 2 competitors, checkmarks/Xs per 5-6 features, our column highlighted
6. Trust & Guarantee — star rating badge, review count, certifications, money-back guarantee, warranty info, concise specs`;

// Curated example prompts per platform — injected into the LLM call to guide style
// Add more examples by saving prompts from the UI, or edit this file directly

export const PLATFORM_EXAMPLES: Record<string, string[]> = {
  "Amazon": [
    "Photorealistic studio shot of supplement gift box on pure white background. Product centered at slight 3/4 angle showing depth. Soft box lighting from upper left, clean drop shadow. Professional Amazon catalog style. Three benefit icons on the right: Lab Tested, Non-GMO, Money-back Guarantee.",
    "Clean infographic layout. Product hero centered on white background. Bold headline above in dark navy. Feature callout icons arranged vertically on right side with short English labels. Trust-signal badges bottom-right. Clinical clean aesthetic.",
  ],
  "TikTok": [
    "Close-up lifestyle shot of hands unboxing the product on a warm wooden table. Blurred cozy indoor background. Authentic natural light. Vertical 9:16 composition. Space for text overlay at top and bottom thirds.",
    "Bold overhead flat lay of product surrounded by raw ingredients and props on a dark textured surface. High contrast. Dynamic diagonal composition. Scroll-stopping visual impact.",
  ],
  "TikTok Shop": [
    "Product hero shot on gradient pastel background. Bold price callout badge top-right. Three feature icons below product. High energy conversion-focused layout. Mobile-first vertical framing.",
    "Split comparison: problem on left in muted tones, product solution on right in vibrant colors. Bold arrow between. Clean sans-serif headline space at top. Impulse-buy visual language.",
  ],
  "小红书": [
    "Soft feminine lifestyle flat lay. Product on cream linen surface surrounded by dried flowers, pastel ceramic props, and green leaves. Warm golden side light. Dreamy soft-focus background. Xiaohongshu blogger aesthetic.",
    "Young woman holding product with both hands in a bright airy bedroom. White linen bedding, potted plants in background. Natural diffused window light. Fresh minimal influencer style. Warm skin tones.",
  ],
  "Instagram": [
    "Cinematic editorial product shot. Deep moody navy background. Single dramatic spotlight illuminating product from above-right. Long shadow extending left. Luxury premium brand aesthetic. High contrast.",
    "Minimalist lifestyle flat lay on cream linen texture. Product off-center with complementary props (herbs, stones, small ceramic). Soft diffused natural light. Negative space for caption. Instagram feed-optimized hero.",
  ],
  "抖音": [
    "High-energy vertical product reveal. Deep gradient background with product emerging from light burst at center. Bold Chinese text space at top. Kinetic electric atmosphere. Douyin live-commerce visual energy.",
    "Before/after vertical split. Left half desaturated showing problem. Right half vibrant showing product result. Bold dividing line center. High contrast. Attention-grabbing transformation visual.",
  ],
  "Shopee": [
    "Bright clean product centered on pure white background. Vivid saturated colors. Rounded 'Best Seller' orange badge top-left. Clear product name text bottom. Professional Shopee main listing image.",
    "Warm lifestyle shot of product in a modern Southeast Asian home setting. Natural afternoon light. Friendly approachable feel. Clear product visible. Inviting value-forward composition.",
  ],
  "Lazada": [
    "Clean product shot on white background with light blue accent elements. Flash sale countdown timer graphic overlay. Bold discount percentage badge. Clear product name in Chinese and English.",
    "Lifestyle scene with product in modern apartment. Bright natural lighting. Aspirational but accessible aesthetic. Product clearly visible center frame.",
  ],
  "淘宝": [
    "产品主图，商品居中略带3/4角度展示立体感，暖色灯光从左上打来，干净投影。背景留出中文标题与卖点文案区，右侧三个利益点图标。促销活力但不杂乱，淘宝主图风格。",
    "生活场景图，商品置于温馨家居环境真实使用，暖色自然光，浅景深虚化背景。左上角醒目折扣角标，底部商品名中文文案。种草氛围，转化导向。",
  ],
  "京东": [
    "纯白背景产品主图，商品占画面85%，柔和箱式布光，干净投影。右侧纵向排列功能利益点图标配简短中文标签，右下角信任徽章（正品保障/京东物流）。蓝白配色，专业清晰。",
    "信息图布局，商品居中白底，上方深蓝粗体中文标题，规格参数清晰可读。专业可靠的产品展示，强调品质与信任。",
  ],
  "拼多多": [
    "高能量产品主图，明亮饱和色彩，商品居中突出，左上角醒目大号折扣角标，底部超大价格数字。拼团氛围，强促销视觉冲击，醒目中文字体区。",
    "对比图布局，左侧痛点场景低饱和，右侧产品效果鲜亮饱和，中间粗箭头。顶部留中文标题区。极致性价比视觉语言，冲动下单感。",
  ],
  "1688": [
    "B2B批发主图，商品多角度/多规格变体排列展示，工厂级可信感，规格参数与材质细节可见。中性专业背景，强调批量与货源信任。",
    "货源展示图，主商品居中，周围排列不同型号/颜色变体，干净网格布局，规格表友好。批发买家视角，专业可靠。",
  ],
};

// Platform visual rules — injected alongside examples
export const PLATFORM_RULES: Record<string, string> = {
  "Amazon": "Amazon requires: white or neutral background for main image, product fills 85% of frame, no lifestyle props in main image. Secondary images can show infographics, lifestyle, and comparisons. Trust signals (certifications, guarantees) are critical.",
  "TikTok": "TikTok ads must stop the scroll in under 1 second. Bold opening visual, authentic feel, strong vertical composition. Human element (hands, person) increases engagement. Leave space for text overlay zones.",
  "TikTok Shop": "TikTok Shop blends commerce with content. Show product clearly but in an engaging way. Price and value must be immediately apparent. Mobile-first 9:16 vertical format always.",
  "小红书": "小红书 (RED) content is lifestyle-first, product-second. Soft aesthetics, warm tones, relatable human moments. Female-skewing audience. The image should feel like a recommendation from a trusted friend, not an ad.",
  "Instagram": "Instagram rewards premium visual quality. Clean compositions, consistent color palette, aspirational lifestyle. Product should feel luxurious and desirable. Feed aesthetics matter — images must look good in a grid.",
  "抖音": "Douyin is high-energy, fast-paced. Bold visuals that communicate value instantly. Live-commerce aesthetic — product should feel exciting and urgent. High contrast, vivid colors, dynamic composition.",
  "Shopee": "Shopee serves a value-conscious Southeast Asian market. Clear product, obvious pricing signals, promotional energy. Trust and authenticity matter. Bright friendly colors over dark luxury aesthetics.",
  "Lazada": "Lazada customers respond to clear product presentation and obvious deals. Clean backgrounds, visible pricing signals, product features clearly called out.",
  // ── Domestic (China) marketplaces ──
  "淘宝": "淘宝 main images favor warm promotional energy: product hero with lifestyle context, bold discount/price signals, room for Chinese headline copy. Conversion-forward and vibrant, not clinical.",
  "京东": "京东 rewards clean, professional, trust-first layouts. Product clarity above all, blue/white palette, reliability and authenticity signals, catalog-grade precision.",
  "拼多多": "拼多多 is high-energy and value-driven. Bright saturated colors, group-buy excitement, bold price-value emphasis, punchy Chinese typography. Bargain urgency over luxury.",
  "1688": "1688 is B2B wholesale: show multiple product variants, factory/bulk credibility, specifications prominently. Trade-buyer trust signals matter more than lifestyle gloss.",
  // ── International marketplaces ──
  "Temu": "Temu is value-forward: bold pricing signals, bright energetic colors, comparison-friendly framing, impulse-deal visual language. Make the deal obvious.",
  "AliExpress": "AliExpress serves global buyers: multi-language-friendly clean layout, product specifications visible, international shipping trust cues, value-forward hero.",
  "阿里巴巴": "阿里巴巴 (Alibaba) is B2B sourcing: wholesale credibility, multiple variants and specs visible, factory-direct trust signals, professional trade-buyer layout.",
  "OZON": "OZON serves the Russian market: clean product shots, Cyrillic-friendly text space, seasonal promotional feel, neutral trust-forward composition.",
  "DHgate": "DHgate is wholesale/bulk: multiple variants shown, factory credibility, specification-table-friendly layout, value-at-scale signals.",
  "Coupang": "Coupang is Korean fast-commerce: clean product hero, Korean text space, rocket-delivery trust signals, crisp catalog clarity.",
  "11Street": "11Street is a Korean marketplace: bright promotional energy, clear product hero, deal-badge friendly, Korean headline space, trust-forward layout.",
  "Wayfair": "Wayfair is home/lifestyle: room-setting product photography, aspirational interior staging, neutral warm tones, lifestyle-in-context composition.",
  "Etsy": "Etsy is handmade/artisan: natural organic textures, warm intimate product photography, story-first craft presentation, maker authenticity.",
  "Noon": "Noon serves the Middle East: clean bright product hero, Arabic-friendly text space, premium-value composition, regional trust and quality signals.",
  "eBay": "eBay rewards listing clarity: clean neutral background, product fills frame, condition and detail visible, buyer-confidence composition.",
};

// Platform video rules — injected into video expand-prompt calls alongside the orchestration context
export const PLATFORM_VIDEO_RULES: Record<string, string> = {
  "小红书": "9:16竖屏，前0.5秒强Hook，真实种草风格（非硬广），手机拍摄质感，柔和自然光，干净明亮色调，时长15-30秒。禁止硬广口吻。",
  "抖音": "9:16竖屏，前0.5秒强Hook，高节奏快切，大胆视觉转场，文字安全区：顶部15%+底部20%，时长15-60秒。直播带货感或短视频种草感。",
  "TikTok": "9:16 vertical, 0.5s hook, authentic non-polished feel, fast cuts, UI safe zones top 15% + bottom 20%, 15-60s.",
  "TikTok Shop": "9:16 vertical, product clearly visible, price/value immediate, mobile-first, content-commerce blend, 15-30s.",
  "Instagram": "4:5 or 1:1, polished editorial aesthetic, slower pacing, lifestyle integration, 15-30s.",
  "Amazon": "1:1 or 16:9, clean product-focused, feature-forward, no lifestyle fluff, 15-30s.",
  "Shopee": "1:1 or 9:16, bright poppy colors, big price tags allowed, fast cuts, Southeast Asian warmth, 15-30s.",
  "Lazada": "1:1 or 9:16, clean commercial look, brand-forward, deal signals prominent, 15-30s.",
};
