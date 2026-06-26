// Static content for the /enterprise route — Chinese rebuild.
// New file — kept separate from src/lib/* (api-dev territory).
// All SVG paths sourced from Simple Icons (simpleicons.org) — viewBox 0 0 24 24.

export type PlatformLogo = {
  name: string;
  brandColor: string;
  path?: string;
  mark?: string;
  iconSrc?: string;
};

// 8 e-commerce platform SVGs lifted from src/components/LandingPage.tsx MARQUEE_PLATFORMS.
export const PLATFORMS: PlatformLogo[] = [
  {
    name: "小红书",
    brandColor: "#FF2442",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/xiaohongshu.svg",
    path: "M22.405 9.879c.002.016.01.02.07.019h.725a.797.797 0 0 0 .78-.972.794.794 0 0 0-.884-.618.795.795 0 0 0-.692.794c0 .101-.002.666.001.777zm-11.509 4.808c-.203.001-1.353.004-1.685.003a2.528 2.528 0 0 1-.766-.126.025.025 0 0 0-.03.014L7.7 16.127a.025.025 0 0 0 .01.032c.111.06.336.124.495.124.66.01 1.32.002 1.981 0 .01 0 .02-.006.023-.015l.712-1.545a.025.025 0 0 0-.024-.036zM.477 9.91c-.071 0-.076.002-.076.01a.834.834 0 0 0-.01.08c-.027.397-.038.495-.234 3.06-.012.24-.034.389-.135.607-.026.057-.033.042.003.112.046.092.681 1.523.787 1.74.008.015.011.02.017.02.008 0 .033-.026.047-.044.147-.187.268-.391.371-.606.306-.635.44-1.325.486-1.706.014-.11.021-.22.03-.33l.204-2.616.022-.293c.003-.029 0-.033-.03-.034zm7.203 3.757a1.427 1.427 0 0 1-.135-.607c-.004-.084-.031-.39-.235-3.06a.443.443 0 0 0-.01-.082c-.004-.011-.052-.008-.076-.008h-1.48c-.03.001-.034.005-.03.034l.021.293c.076.982.153 1.964.233 2.946.05.4.186 1.085.487 1.706.103.215.223.419.37.606.015.018.037.051.048.049.02-.003.742-1.642.804-1.765.036-.07.03-.055.003-.112zm3.861-.913h-.872a.126.126 0 0 1-.116-.178l1.178-2.625a.025.025 0 0 0-.023-.035l-1.318-.003a.148.148 0 0 1-.135-.21l.876-1.954a.025.025 0 0 0-.023-.035h-1.56c-.01 0-.02.006-.024.015l-.926 2.068c-.085.169-.314.634-.399.938a.534.534 0 0 0-.02.191.46.46 0 0 0 .23.378.981.981 0 0 0 .46.119h.59c.041 0-.688 1.482-.834 1.972a.53.53 0 0 0-.023.172.465.465 0 0 0 .23.398c.15.092.342.12.475.12l1.66-.001c.01 0 .02-.006.023-.015l.575-1.28a.025.025 0 0 0-.024-.035zm-6.93-4.937H3.1a.032.032 0 0 0-.034.033c0 1.048-.01 2.795-.01 6.829 0 .288-.269.262-.28.262h-.74c-.04.001-.044.004-.04.047.001.037.465 1.064.555 1.263.01.02.03.033.051.033.157.003.767.009.938-.014.153-.02.3-.06.438-.132.3-.156.49-.419.595-.765.052-.172.075-.353.075-.533.002-2.33 0-4.66-.007-6.991a.032.032 0 0 0-.032-.032zm11.784 6.896c0-.014-.01-.021-.024-.022h-1.465c-.048-.001-.049-.002-.05-.049v-4.66c0-.072-.005-.07.07-.07h.863c.08 0 .075.004.075-.074V9.393c0-.082.006-.076-.08-.076h-3.5c-.064 0-.075-.006-.075.073v1.445c0 .083-.006.077.08.077h.854c.075 0 .07-.004.07.07v4.624c0 .095.008.084-.085.084-.37 0-1.11-.002-1.304 0-.048.001-.06.03-.06.03l-.697 1.519s-.014.025-.008.036c.006.01.013.008.058.008 1.748.003 3.495.002 5.243.002.03-.001.034-.006.035-.033v-1.539zm4.177-3.43c0 .013-.007.023-.02.024-.346.006-.692.004-1.037.004-.014-.002-.022-.01-.022-.024-.005-.434-.007-.869-.01-1.303 0-.072-.006-.071.07-.07l.733-.003c.041 0 .081.002.12.015.093.025.16.107.165.204.006.431.002 1.153.001 1.153zm2.67.244a1.953 1.953 0 0 0-.883-.222h-.18c-.04-.001-.04-.003-.042-.04V10.21c0-.132-.007-.263-.025-.394a1.823 1.823 0 0 0-.153-.53 1.533 1.533 0 0 0-.677-.71 2.167 2.167 0 0 0-1-.258c-.153-.003-.567 0-.72 0-.07 0-.068.004-.068-.065V7.76c0-.031-.01-.041-.046-.039H17.93s-.016 0-.023.007c-.006.006-.008.012-.008.023v.546c-.008.036-.057.015-.082.022h-.95c-.022.002-.028.008-.03.032v1.481c0 .09-.004.082.082.082h.913c.082 0 .072.128.072.128V11.19s.003.117-.06.117h-1.482c-.068 0-.06.082-.06.082v1.445s-.01.068.064.068h1.457c.082 0 .076-.006.076.079v3.225c0 .088-.007.081.082.081h1.43c.09 0 .082.007.082-.08v-3.27c0-.029.006-.035.033-.035l2.323-.003c.098 0 .191.02.28.061a.46.46 0 0 1 .274.407c.008.395.003.79.003 1.185 0 .259-.107.367-.33.367h-1.218c-.023.002-.029.008-.028.033.184.437.374.871.57 1.303a.045.045 0 0 0 .04.026c.17.005.34.002.51.003.15-.002.517.004.666-.01a2.03 2.03 0 0 0 .408-.075c.59-.18.975-.698.976-1.313v-1.981c0-.128-.01-.254-.034-.38 0 .078-.029-.641-.724-.998z",
  },
  {
    name: "淘宝",
    brandColor: "#FF5000",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/taobao.svg",
    path: "M21.3099 9.9008c.5285 0 .9584.4284.9584.9589 0 .5276-.4299.958-.9584.958-.5276 0-.9585-.4304-.9585-.958 0-.5305.4309-.959.9585-.959zm2.3899 3.0462h-10.408v-.9595h4.15V9.7591h-2.8869v-.768h2.8868v-.9234h-2.508v.2034h-1.6418V5.3733h1.6418v.3497c.4945-.0607 1.463-.1814 2.5175-.2956v-.8257h1.8522v.6408c.9249-.0807 1.753-.1312 2.211-.1112 1.489.0716 2.4449.2816 2.485 1.273.0356.989-1.4244 1.9043-1.4244 1.9043l-.4509-.4338v.1929h-2.8116v.9233h3.229v.768h-3.229v2.2285h4.3873v.9595zM21.5259 7.299l-.0115-.0115s1.3722-.7595.3427-1.272c-.8633-.43-5.5346.3056-6.9234.6257v.6578h6.5922zM1.8822 6.4166c.5515 0 .9985-.449.9985-1 0-.5531-.447-.9995-.9985-.9995a.9984.9984 0 00-1.001.9995c0 .551.4463 1 1.001 1zm3.4094-.8596c.252-.4364.3717-.7195.3717-.7195l-1.466-.4123S3.6068 6.3546 2.5527 7.253c0 0 1.0195.5897 1.0095.5732a9.6444 9.6444 0 00.782-.8793c.2345-.1017.4585-.198.6794-.2876-.2715.487-.7094 1.219-1.1478 1.6809l.6178.5385s.4198-.4033.8792-.8907h.5246v.8993H3.8557v.7204h2.0416v1.7235c-.025 0-.0521 0-.0782-.002-.224-.0106-.5751-.0476-.7124-.265-.1678-.2636-.044-.7496-.0346-1.0457H3.6608l-.0496.026s-.517 2.3142 1.489 2.2621c1.8793.0521 2.9544-.523 3.4725-.9178l.2064.7645 1.1583-.4825-.785-1.9183-.941.292.1764.6574c-.2415.1809-.518.3157-.8187.4134V9.6076h1.995v-.7204h-1.995v-.8993h2.003v-.72h-3.557c.2565-.3111.4589-.5982.5095-.78L5.9058 6.32c2.6603-.9519 4.1408-.7886 4.1278.773v4.1128s.1568 1.4124-1.461 1.3107l-.8757-.188-.207.8307s3.7822 1.0812 4.0913-1.8246c.3096-2.9058-.0767-4.7576-.0767-4.7576s-.3451-2.6824-6.213-1.02zM.0582 12.1534l1.5867.9905c1.0967-2.3813 1.0265-2.0657 1.302-2.92.2832-.8737.3453-1.54-.1362-2.023-.6172-.6197-.6844-.6773-1.6017-1.3582L.5487 7.8562l1.2164.7576s.8141.4153.4274 1.1903c-.3617.7375-2.1343 2.3493-2.1343 2.3493z",
  },
  {
    name: "Shopee",
    brandColor: "#EE4D2D",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopee.svg",
    path: "M15.9414 17.9633c.229-1.879-.981-3.077-4.1758-4.0969-1.548-.528-2.277-1.22-2.26-2.1719.065-1.056 1.048-1.825 2.352-1.85a5.2898 5.2898 0 0 1 2.8838.89c.116.072.197.06.263-.039.09-.145.315-.494.39-.62.051-.081.061-.187-.068-.281-.185-.1369-.704-.4149-.983-.5319a6.4697 6.4697 0 0 0-2.5118-.514c-1.909.008-3.4129 1.215-3.5389 2.826-.082 1.1629.494 2.1078 1.73 2.8278.262.152 1.6799.716 2.2438.892 1.774.552 2.695 1.5419 2.478 2.6969-.197 1.047-1.299 1.7239-2.818 1.7439-1.2039-.046-2.2878-.537-3.1278-1.19l-.141-.11c-.104-.08-.218-.075-.287.03-.05.077-.376.547-.458.67-.077.108-.035.168.045.234.35.293.817.613 1.134.775a6.7097 6.7097 0 0 0 2.8289.727 4.9048 4.9048 0 0 0 2.0759-.354c1.095-.465 1.8029-1.394 1.9449-2.554zM11.9986 1.4009c-2.068 0-3.7539 1.95-3.8329 4.3899h7.6657c-.08-2.44-1.765-4.3899-3.8328-4.3899zm7.8516 22.5981-.08.001-15.7843-.002c-1.074-.04-1.863-.91-1.971-1.991l-.01-.195L1.298 6.2858a.459.459 0 0 1 .45-.494h4.9748C6.8448 2.568 9.1607 0 11.9996 0c2.8388 0 5.1537 2.5689 5.2757 5.7898h4.9678a.459.459 0 0 1 .458.483l-.773 15.5883-.007.131c-.094 1.094-.979 1.9769-2.0709 2.0059z",
  },
  {
    name: "TikTok Shop",
    brandColor: "#0a0a0a",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/tiktok.svg",
    path: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07",
  },
  {
    name: "Lazada",
    brandColor: "#0F146D",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/lazada.svg",
    mark: "Lazada",
  },
  {
    name: "速卖通",
    brandColor: "#FF4747",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/aliexpress.svg",
    path: "M5.166 9.096a.022.022 0 0 0-.022.021c0 .396-.32.717-.713.717a.021.021 0 0 0-.021.022c0 .012.01.021.021.021.394 0 .713.322.713.718 0 .012.01.021.022.021.011 0 .021-.01.021-.021A.717.717 0 0 1 5.9 9.88a.021.021 0 0 0 0-.043.716.716 0 0 1-.713-.718v-.002a.021.021 0 0 0-.006-.015.022.022 0 0 0-.015-.006zm-3.693.526L0 13.462h.48l.355-.922h1.782l.354.922h.481L1.98 9.622zm2.264.002v3.838h.491V9.624zm2.375 0v3.838h2.413v-.502H6.613v-1.19H8.19v-.477H6.613v-1.166h1.773v-.502z",
  },
  {
    name: "eBay",
    brandColor: "#E53238",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ebay.svg",
    path: "M6.056 12.132v-4.92h1.2v3.026c.59-.703 1.402-.906 2.202-.906 1.34 0 2.828.904 2.828 2.855 0 .233-.015.457-.06.668.24-.953 1.274-1.305 2.896-1.344.51-.018 1.095-.018 1.56-.018v-.135c0-.885-.556-1.244-1.53-1.244-.72 0-1.245.3-1.305.81h-1.275c.136-1.29 1.5-1.62 2.686-1.62 1.064 0 1.995.27 2.415 1.02l-.436-.84h1.41l2.055 4.125 2.055-4.126H24l-3.72 7.305h-1.346l1.07-2.04-2.33-4.38c.13.255.2.555.2.93v2.46c0 .346.01.69.04 1.005H16.8a6.543 6.543 0 01-.046-.765c-.603.734-1.32.96-2.32.96-1.48 0-2.272-.78-2.272-1.695 0-.15.015-.284.037-.405-.3 1.246-1.36 2.086-2.767 2.086-.87 0-1.694-.315-2.2-.93 0 .24-.015.494-.04.734h-1.18c.02-.39.04-.855.04-1.245v-1.05h-4.83c.065 1.095.818 1.74 1.853 1.74.718 0 1.355-.3 1.568-.93h1.24c-.24 1.29-1.61 1.725-2.79 1.725C.95 15.009 0 13.822 0 12.232c0-1.754.982-2.91 3.116-2.91 1.688 0 2.93.886 2.94 2.806v.005zm9.137.183c-1.095.034-1.77.233-1.77.95 0 .465.36.97 1.305.97 1.26 0 1.935-.69 1.935-1.814v-.13c-.45 0-.99.006-1.484.022h.012zm-6.06 1.875c1.11 0 1.876-.806 1.876-2.02s-.768-2.02-1.893-2.02c-1.11 0-1.89.806-1.89 2.02s.765 2.02 1.875 2.02h.03zm-4.35-2.514c-.044-1.125-.854-1.546-1.725-1.546-.944 0-1.694.474-1.815 1.546",
  },
  {
    name: "Shopify",
    brandColor: "#96BF48",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopify.svg",
    path: "M15.337 23.979l7.216-1.561s-2.604-17.613-2.625-17.73c-.018-.116-.114-.192-.211-.192s-1.929-.136-1.929-.136-1.275-1.274-1.439-1.411c-.045-.037-.075-.057-.121-.074l-.914 21.104h.023zM11.71 11.305s-.81-.424-1.774-.424c-1.447 0-1.504.906-1.504 1.141 0 1.232 3.24 1.715 3.24 4.629 0 2.295-1.44 3.76-3.406 3.76-2.354 0-3.54-1.465-3.54-1.465l.646-2.086s1.245 1.066 2.28 1.066c.675 0 .975-.545.975-.932 0-1.619-2.654-1.694-2.654-4.359-.034-2.237 1.571-4.416 4.827-4.416 1.257 0 1.875.361 1.875.361l-.945 2.715-.02.01z",
  },
];

export type Testimonial = {
  quote: string;
  attribution: string;
  avatar?: string;
};

// Original Chinese testimonials from REVIEWS in src/components/LandingPage.tsx:49-53.
export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      "作为小卖家，雇不起专业设计师，这个 AI 简直是救星！生成的详情页排版、配色都很高级，转化率比之前自己瞎做的高多了！",
    attribution: "女装电商品牌",
    avatar: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-avatar-01.jpg",
  },
  {
    quote:
      "天哪，产品描述比我预想的好太多了！AI 自动提炼卖点，配图也精准，感觉它比我自己还了解我的货。",
    attribution: "3C 数码卖家",
    avatar: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-avatar-02.jpg",
  },
  {
    quote:
      "真的惊艳！我只输入了几个关键词，AI 生成了完整的详情页文案和图片，而且描述超级精准，比我预想的好太多了！",
    attribution: "家居电商品牌",
    avatar: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-avatar-03.jpg",
  },
];

export type Service = {
  number: string;
  title: string;
  blurb: string;
  bullets: string[];
};

// AIVO service taxonomy in Chinese — mirrors actual product surfaces.
export const SERVICES: Service[] = [
  {
    number: "01",
    title: "AI 智能商拍",
    blurb: "上传产品图，AI 实时生成高转化率主图、详情页与营销海报。",
    bullets: ["主图、白底图、场景图一键生成", "主体保真，可用率 98% 以上", "适配多平台尺寸规范"],
  },
  {
    number: "02",
    title: "内容智能创作",
    blurb: "基于多模态大模型，深度理解商品特征与品牌调性，全链路文案与素材一键产出。",
    bullets: ["营销文案、种草笔记、短视频脚本", "商品卖点自动提炼", "品牌语义保持一致"],
  },
  {
    number: "03",
    title: "多端内容分发",
    blurb: "为小红书、淘宝、Shopee、TikTok Shop 等不同平台量身适配视觉与文案。",
    bullets: ["小红书 / 淘宝 / 抖音 / 海外", "平台规范自动检查", "多语言一键翻译"],
  },
  {
    number: "04",
    title: "数据驱动增长",
    blurb: "实时接入平台热搜与转化数据，AI 选择最具命中力的关键词与版面。",
    bullets: ["RAG 接入实时电商数据", "A/B 版本一键产出", "转化反馈持续训练"],
  },
  {
    number: "05",
    title: "数字资产管理",
    blurb: "所有生成内容自动归档，支持版本、标签与权限管理。",
    bullets: ["历史素材随时检索", "团队权限分级", "API 接入企业系统"],
  },
];

export type WhyStat = {
  value: string;
  numericTarget?: number;
  suffix?: string;
  label: string;
  sub: string;
};

export const WHY_STATS: WhyStat[] = [
  { value: "30秒", label: "极速生成", sub: "从描述到成图，全程不到 30 秒" },
  { value: "35%+", numericTarget: 35, suffix: "%+", label: "转化提升", sub: "平均主图转化率提升幅度" },
  { value: "98%", numericTarget: 98, suffix: "%", label: "用户满意度", sub: "基于产品内反馈口径" },
  { value: "8", numericTarget: 8, suffix: " 大", label: "电商平台支持", sub: "国内外主流平台全覆盖" },
];

export type CaseStudy = {
  number: string;
  vertical: string;
  challenge: string;
  solution: string;
  results: string[];
};

// Illustrative scenarios — replace with real client outcomes before publishing.
export const CASE_STUDIES: CaseStudy[] = [
  {
    number: "01",
    vertical: "示例场景 · 女装品牌",
    challenge: "新品上新节奏快，每周需要 30+ 套主图，外包成本与周期都难以为继。",
    solution: "AI 智能商拍 + 多端分发流水线，一次输入产出全平台版本。",
    results: ["主图产出效率提升数倍", "外包成本明显下降", "新品上线周期大幅缩短"],
  },
  {
    number: "02",
    vertical: "示例场景 · 3C 数码品牌",
    challenge: "短视频脚本与视觉素材产能受限，新品营销窗口期常被错过。",
    solution: "内容智能创作引擎产出脚本，AI 视频模型批量生成多版本素材。",
    results: ["脚本产出从天级压缩到分钟级", "素材覆盖更多场景与平台", "投流测试节奏跑通"],
  },
  {
    number: "03",
    vertical: "示例场景 · 海外大卖",
    challenge: "多语言、多平台素材本地化复杂，团队疲于应付翻译与排版。",
    solution: "多端内容分发模块自动适配 Shopee / TikTok Shop / Amazon 等平台版型与语言。",
    results: ["本地化时长大幅压缩", "覆盖语种与地区翻倍", "品牌一致性显著提升"],
  },
];

export type ProcessStep = {
  label: string;
  description: string;
};

export const PROCESS_STEPS: ProcessStep[] = [
  { label: "需求洞察", description: "梳理品类、平台与卖点，定位最具增益的生产环节。" },
  { label: "内容策略", description: "锁定主图、详情、视频与文案的产出节奏与版本设计。" },
  { label: "模型部署", description: "针对品类微调模型与素材库，建立产线雏形。" },
  { label: "多平台上线", description: "按平台规范产出并分发，保留所有版本与素材。" },
  { label: "持续优化", description: "结合转化反馈与热搜数据，持续训练与迭代。" },
];

// Bottom feature-tab strip in hero.
export type HeroTab = { id: string; iconKey: string; label: string; comingSoon?: boolean };
export const HERO_TABS: HeroTab[] = [
  { id: "hero-img", iconKey: "camera", label: "商品主图" },
  { id: "detail", iconKey: "sparkle", label: "详情页生成" },
  { id: "video", iconKey: "video", label: "短视频创作" },
  { id: "translate", iconKey: "globe", label: "多语言翻译" },
  { id: "toolkit", iconKey: "layers", label: "AI 工具集" },
  { id: "repurpose", iconKey: "refresh", label: "内容复用", comingSoon: true },
  { id: "content-analyze", iconKey: "chart", label: "内容分析" },
  { id: "social-analyze", iconKey: "heart", label: "社媒分析" },
  { id: "data-mgmt", iconKey: "database", label: "数据管理" },
];

// Product showcase — alternating big-mockup sub-sections under the hero.
export type ShowcaseSection = {
  id: string;
  eyebrow: string;
  tabs: string[];
  activeTab: string;
  title: string;
  body: string;
  ctaLabel: string;
  mockup: "studio" | "video" | "detail";
  mockupSide: "left" | "right";
};

export const SHOWCASE_SECTIONS: ShowcaseSection[] = [
  {
    id: "studio",
    eyebrow: "图像生成",
    tabs: ["主图", "场景图", "白底图"],
    activeTab: "主图",
    title: "一张随手拍，一套爆款视频",
    body: "上传产品照片，AIVO 自动识别主体，重绘光影与构图，秒级生成可上架的主图、详情图与营销海报。",
    ctaLabel: "立即体验生图",
    mockup: "studio",
    mockupSide: "left",
  },
  {
    id: "video",
    eyebrow: "视频生产",
    tabs: ["短视频", "直播切片", "Veo3"],
    activeTab: "短视频",
    title: "为带货而生的视频工坊",
    body: "AI 抽取直播切片中的爆款卖点，自动生成多版本短视频与口播脚本，让团队一边卖货一边沉淀素材库。",
    ctaLabel: "了解视频生产",
    mockup: "video",
    mockupSide: "right",
  },
  {
    id: "detail",
    eyebrow: "一站式服务",
    tabs: ["图文托管", "视频托管", "种草配套"],
    activeTab: "图文托管",
    title: "把整条内容线交给 AIVO",
    body: "从拍摄、修图到详情页排版，AI 团队全流程托管你的电商内容。你只负责出货，剩下的我们包了。",
    ctaLabel: "了解托管方案",
    mockup: "detail",
    mockupSide: "left",
  },
];

// Solutions grid — 3 numbered cards, one per seller archetype.
export type SolutionCard = {
  number: string;
  iconKey: string;
  iconColor: string;
  iconBg: string;
  title: string;
  body: string;
  toolset: string[];
  image?: string;
};

export const SOLUTIONS: SolutionCard[] = [
  {
    number: "01",
    iconKey: "shop",
    iconColor: "#6B4EFF",
    iconBg: "linear-gradient(135deg, rgba(107,78,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "货架电商",
    body: "AI 直接产出符合各大货架平台规范的主图、详情页与营销素材。",
    toolset: ["AIVO Studio", "AIVO Page", "AIVO Cut"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-shelf.jpg",
  },
  {
    number: "02",
    iconKey: "video",
    iconColor: "#9B6BFF",
    iconBg: "linear-gradient(135deg, rgba(155,107,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "短视频直播",
    body: "自动产出短视频脚本与直播切片，让带货团队边卖边沉淀爆款素材。",
    toolset: ["AIVO Cut", "AIVO Live", "AIVO Seed"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-video.jpg",
  },
  {
    number: "03",
    iconKey: "globe",
    iconColor: "#9B6BFF",
    iconBg: "linear-gradient(135deg, rgba(155,107,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "跨境电商",
    body: "多语言文案、本地化版式与平台规范，Shopee、TikTok Shop、Amazon 一键覆盖。",
    toolset: ["AIVO Lingo", "AIVO Match", "AIVO Scope"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-cross-border.jpg",
  },
  {
    number: "04",
    iconKey: "sparkle",
    iconColor: "#6B4EFF",
    iconBg: "linear-gradient(135deg, rgba(107,78,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "MCN 机构",
    body: "为旗下达人批量产出直播切片、短视频与种草笔记，团队产能放大十倍。",
    toolset: ["AIVO Live", "AIVO Hub", "AIVO Pulse"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-mcn.jpg",
  },
  {
    number: "05",
    iconKey: "shield",
    iconColor: "#9B6BFF",
    iconBg: "linear-gradient(135deg, rgba(155,107,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "代运营机构",
    body: "同时服务多品牌也能保持交付节奏、品牌一致性与品控稳定。",
    toolset: ["AIVO Flow", "AIVO Brand", "AIVO Lab"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-agency.jpg",
  },
  {
    number: "06",
    iconKey: "bolt",
    iconColor: "#6B4EFF",
    iconBg: "linear-gradient(135deg, rgba(107,78,255,0.10), rgba(var(--et-ink-rgb),0.02))",
    title: "无货源商家",
    body: "把上百款货品在 1 天内全部 PDP 化，0 库存照样开店。",
    toolset: ["AIVO Batch", "AIVO Page", "AIVO Pick"],
    image: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/enterprise/v2-solution-dropship.jpg",
  },
];

// Capabilities grid — 4 light-theme stat cards with icons.
export type Capability = {
  iconKey: string;
  value: string;
  numericTarget?: number;
  suffix?: string;
  label: string;
  body: string;
};

export const CAPABILITIES: Capability[] = [
  {
    iconKey: "database",
    value: "30秒",
    label: "极速生成",
    body: "从描述到出图，全程不到 30 秒，让营销节奏跟得上爆款生命周期。",
  },
  {
    iconKey: "shield",
    value: "98%",
    numericTarget: 98,
    suffix: "%",
    label: "主体保真率",
    body: "AI 严格守护产品主体细节，电商可用率持续维持在 98% 以上。",
  },
  {
    iconKey: "bolt",
    value: "35%+",
    numericTarget: 35,
    suffix: "%+",
    label: "转化提升",
    body: "已上线品牌的平均主图转化率提升幅度，A/B 数据持续回流再训练。",
  },
  {
    iconKey: "layers",
    value: "8",
    numericTarget: 8,
    suffix: " 大",
    label: "电商平台覆盖",
    body: "国内外主流平台全覆盖：小红书、淘宝、抖音、Shopee、TikTok Shop 等。",
  },
];

export type NavItem = { label: string; href: string };
export const NAV_ITEMS: NavItem[] = [
  { label: "产品介绍", href: "#services" },
  { label: "核心能力", href: "#why" },
  { label: "客户案例", href: "#trust" },
  { label: "服务流程", href: "#process" },
];

// Copy strings used across multiple components — single source of truth.
export const COPY = {
  hero: {
    eyebrowPill: "为电商而生的 AI 创作引擎",
    headlinePrefix: "AI 重塑",
    headlineGradient: "电商内容生产力",
    sub: "上传产品，AI 自动产出主图、详情页、视频与多平台文案，让一人团队也能匹配品牌设计部门的产出速度。",
    primaryCTA: "预约演示",
    secondaryCTA: "查看产品",
  },
  services: {
    eyebrow: "产品介绍",
    title: "为电商场景打造的五大能力",
    titleAccent: "可独立部署，也可组合使用",
    sub: "从主图到详情页，从短视频到多平台分发——AIVO 把电商内容生产的每一环都装进同一个引擎。",
  },
  why: {
    eyebrow: "核心能力",
    title: "可衡量的业务结果",
    sub: "为追求 ROI 的团队而设计：上线快、效果可量化、成本可控。",
  },
  cases: {
    eyebrow: "客户案例",
    title: "真实场景，真实变化",
    sub: "以下为典型场景示例，具体数据将根据您所在品类提供详细参考。",
  },
  process: {
    eyebrow: "服务流程",
    title: "从需求到上线的清晰路径",
    sub: "五个阶段，节奏透明，过程可追溯。",
  },
  trust: {
    eyebrowPlatforms: "已支持的电商平台",
    titlePlatforms: "覆盖国内外主流电商平台",
    subPlatforms: "从小红书、淘宝、抖音到 Shopee、TikTok Shop、Shopify——AIVO 内容按平台规范产出。",
    eyebrowVoices: "卖家真实反馈",
    titleVoices: "听听已经用上的卖家怎么说",
  },
  finalCTA: {
    eyebrow: "现正开放体验",
    headlinePrefix: "AI",
    headlineGradient: "加速企业内容增长",
    sub: "添加我们的专家，30 分钟拿到一份按你的品类与平台定制的 AI 内容方案。",
    button: "预约咨询",
  },
  modal: {
    title: "添加微信，开始对话",
    sub: "扫描下方二维码即可与 AIVO 团队直接沟通。我们会在 30 分钟内梳理你的 AI 内容方案。",
    idLabel: "微信号",
  },
  nav: {
    cta: "预约演示",
  },
  footer: {
    tagline: "为电商而生的 AI 内容生产引擎。",
    cols: {
      products: {
        title: "产品",
        links: [
          { label: "Geoveris", href: "/#services" },
          { label: "Synapi", href: "/#services" },
        ],
      },
      company: {
        title: "公司",
        links: [
          { label: "关于我们", href: "/p/about" },
          { label: "招贤纳士", href: "/p/careers" },
          { label: "媒体报道", href: "/p/press" },
          { label: "联系我们", href: "/p/contact" },
        ],
      },
      resources: {
        title: "资源",
        links: [
          { label: "客户案例", href: "/#trust" },
          { label: "行业洞察", href: "/p/insights" },
          { label: "帮助中心", href: "/p/support" },
          { label: "服务状态", href: "/p/status" },
        ],
      },
      legal: {
        title: "法务",
        links: [
          { label: "服务条款", href: "/p/terms" },
          { label: "隐私政策", href: "/p/privacy" },
          { label: "合规说明", href: "/p/compliance" },
        ],
      },
    },
    locale: "中文 / EN",
    offices: "Singapore · 杭州",
  },
} as const;
