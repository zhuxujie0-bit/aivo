"use client";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsMobile } from "@/hooks/useIsMobile";
import { LogoMark, LogoWordmark } from "@/components/Logo";

// ── Media assets ──────────────────────────────────────────────────────────────

const CONTENT_DEMOS: Record<string, { video?: string; img?: string; tags: string[] }> = {
  "电商内容": {
    video: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/landing-1.mp4",
    img: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/images/landing-1.png",
    tags: ["产品主图", "详情页生成", "多语言翻译", "A+页面制作"],
  },
  "广告营销": {
    video: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/landing-2.mp4",
    img: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/images/landing-2.png",
    tags: ["广告创意", "营销海报", "社交推广", "多平台适配"],
  },
};

const GALLERY_IMGS = [
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/ginseng.jpg",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-1.jpg",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/gallery/serum-2.jpg",
];

const AI_TOOLS = ["智能延展","图片翻译","局部重绘","AI 超清","AI 抠图","无损放大","场景替换","商品换色"];

const COMING_SOON_TOOLS = new Set(["智能延展","图片翻译","局部重绘"]);

const TOOL_DEMOS: Record<string, string> = {
  "AI 抠图":  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/cutout.jpg",
  "无损放大": "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/upscale.jpg",
  "AI 超清":  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/upscale.jpg",
  "场景替换": "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/scene.jpg",
  "商品换色": "https://engintel-assets.oss-cn-beijing.aliyuncs.com/tool-demos/recolor.jpg",
};

const ADVANTAGES = [
  { title: "垂直电商深度训练", sub: "比通用AI更懂电商转化逻辑" },
  { title: "海量电商资源", sub: "200万+电商数据 + 50万+高转化实测数据" },
  { title: "主体保真", sub: "商品不变形，可用率高达98%以上" },
  { title: "全流程赋能", sub: "从策划文案到AI出图，一站式完成" },
  { title: "极低交付成本", sub: "1分钟出图，解放专业设计团队" },
];

const REVIEWS = [
  { text: "作为小卖家，雇不起专业设计师，这个 AI 简直是救星！生成的详情页排版、配色都很高级，转化率比之前自己瞎做的高多了！", author: "女装电商品牌" },
  { text: "天哪，产品描述比我预想的好太多了！AI自动提炼卖点，配图也精准，感觉它比我自己还了解我的货。", author: "3C数码卖家" },
  { text: "真的惊艳！我只输入了几个关键词，AI生成了完整的详情页文案和图片，而且描述超级精准，比我预想的好太多了！", author: "家居电商品牌" },
];

// Stats data defined outside component — referenced by counter animation
const STATS_DATA = [
  { target: 200, suffix: "万+", label: "图片生成量" },
  { target: 10000, suffix: "+", label: "卖家用户" },
  { target: 98, suffix: "%", label: "可用率" },
  { target: 9, suffix: "+", label: "AI工具" },
];

// Marquee platforms — name, brand color, and either an SVG path or a text mark
// SVG paths sourced from Simple Icons (simpleicons.org) — viewBox 0 0 24 24
type MarqueeItem = { name: string; bg: string; path?: string; mark?: string; markSize?: number; iconSrc?: string };
const MARQUEE_PLATFORMS: MarqueeItem[] = [
  {
    name: "小红书",
    bg: "#FF2442",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/xiaohongshu.svg",
    path: "M22.405 9.879c.002.016.01.02.07.019h.725a.797.797 0 0 0 .78-.972.794.794 0 0 0-.884-.618.795.795 0 0 0-.692.794c0 .101-.002.666.001.777zm-11.509 4.808c-.203.001-1.353.004-1.685.003a2.528 2.528 0 0 1-.766-.126.025.025 0 0 0-.03.014L7.7 16.127a.025.025 0 0 0 .01.032c.111.06.336.124.495.124.66.01 1.32.002 1.981 0 .01 0 .02-.006.023-.015l.712-1.545a.025.025 0 0 0-.024-.036zM.477 9.91c-.071 0-.076.002-.076.01a.834.834 0 0 0-.01.08c-.027.397-.038.495-.234 3.06-.012.24-.034.389-.135.607-.026.057-.033.042.003.112.046.092.681 1.523.787 1.74.008.015.011.02.017.02.008 0 .033-.026.047-.044.147-.187.268-.391.371-.606.306-.635.44-1.325.486-1.706.014-.11.021-.22.03-.33l.204-2.616.022-.293c.003-.029 0-.033-.03-.034zm7.203 3.757a1.427 1.427 0 0 1-.135-.607c-.004-.084-.031-.39-.235-3.06a.443.443 0 0 0-.01-.082c-.004-.011-.052-.008-.076-.008h-1.48c-.03.001-.034.005-.03.034l.021.293c.076.982.153 1.964.233 2.946.05.4.186 1.085.487 1.706.103.215.223.419.37.606.015.018.037.051.048.049.02-.003.742-1.642.804-1.765.036-.07.03-.055.003-.112zm3.861-.913h-.872a.126.126 0 0 1-.116-.178l1.178-2.625a.025.025 0 0 0-.023-.035l-1.318-.003a.148.148 0 0 1-.135-.21l.876-1.954a.025.025 0 0 0-.023-.035h-1.56c-.01 0-.02.006-.024.015l-.926 2.068c-.085.169-.314.634-.399.938a.534.534 0 0 0-.02.191.46.46 0 0 0 .23.378.981.981 0 0 0 .46.119h.59c.041 0-.688 1.482-.834 1.972a.53.53 0 0 0-.023.172.465.465 0 0 0 .23.398c.15.092.342.12.475.12l1.66-.001c.01 0 .02-.006.023-.015l.575-1.28a.025.025 0 0 0-.024-.035zm-6.93-4.937H3.1a.032.032 0 0 0-.034.033c0 1.048-.01 2.795-.01 6.829 0 .288-.269.262-.28.262h-.74c-.04.001-.044.004-.04.047.001.037.465 1.064.555 1.263.01.02.03.033.051.033.157.003.767.009.938-.014.153-.02.3-.06.438-.132.3-.156.49-.419.595-.765.052-.172.075-.353.075-.533.002-2.33 0-4.66-.007-6.991a.032.032 0 0 0-.032-.032zm11.784 6.896c0-.014-.01-.021-.024-.022h-1.465c-.048-.001-.049-.002-.05-.049v-4.66c0-.072-.005-.07.07-.07h.863c.08 0 .075.004.075-.074V9.393c0-.082.006-.076-.08-.076h-3.5c-.064 0-.075-.006-.075.073v1.445c0 .083-.006.077.08.077h.854c.075 0 .07-.004.07.07v4.624c0 .095.008.084-.085.084-.37 0-1.11-.002-1.304 0-.048.001-.06.03-.06.03l-.697 1.519s-.014.025-.008.036c.006.01.013.008.058.008 1.748.003 3.495.002 5.243.002.03-.001.034-.006.035-.033v-1.539zm4.177-3.43c0 .013-.007.023-.02.024-.346.006-.692.004-1.037.004-.014-.002-.022-.01-.022-.024-.005-.434-.007-.869-.01-1.303 0-.072-.006-.071.07-.07l.733-.003c.041 0 .081.002.12.015.093.025.16.107.165.204.006.431.002 1.153.001 1.153zm2.67.244a1.953 1.953 0 0 0-.883-.222h-.18c-.04-.001-.04-.003-.042-.04V10.21c0-.132-.007-.263-.025-.394a1.823 1.823 0 0 0-.153-.53 1.533 1.533 0 0 0-.677-.71 2.167 2.167 0 0 0-1-.258c-.153-.003-.567 0-.72 0-.07 0-.068.004-.068-.065V7.76c0-.031-.01-.041-.046-.039H17.93s-.016 0-.023.007c-.006.006-.008.012-.008.023v.546c-.008.036-.057.015-.082.022h-.95c-.022.002-.028.008-.03.032v1.481c0 .09-.004.082.082.082h.913c.082 0 .072.128.072.128V11.19s.003.117-.06.117h-1.482c-.068 0-.06.082-.06.082v1.445s-.01.068.064.068h1.457c.082 0 .076-.006.076.079v3.225c0 .088-.007.081.082.081h1.43c.09 0 .082.007.082-.08v-3.27c0-.029.006-.035.033-.035l2.323-.003c.098 0 .191.02.28.061a.46.46 0 0 1 .274.407c.008.395.003.79.003 1.185 0 .259-.107.367-.33.367h-1.218c-.023.002-.029.008-.028.033.184.437.374.871.57 1.303a.045.045 0 0 0 .04.026c.17.005.34.002.51.003.15-.002.517.004.666-.01a2.03 2.03 0 0 0 .408-.075c.59-.18.975-.698.976-1.313v-1.981c0-.128-.01-.254-.034-.38 0 .078-.029-.641-.724-.998z",
  },
  {
    name: "淘宝",
    bg: "#FF5000",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/taobao.svg",
    path: "M21.3099 9.9008c.5285 0 .9584.4284.9584.9589 0 .5276-.4299.958-.9584.958-.5276 0-.9585-.4304-.9585-.958 0-.5305.4309-.959.9585-.959zm2.3899 3.0462h-10.408v-.9595h4.15V9.7591h-2.8869v-.768h2.8868v-.9234h-2.508v.2034h-1.6418V5.3733h1.6418v.3497c.4945-.0607 1.463-.1814 2.5175-.2956v-.8257h1.8522v.6408c.9249-.0807 1.753-.1312 2.211-.1112 1.489.0716 2.4449.2816 2.485 1.273.0356.989-1.4244 1.9043-1.4244 1.9043l-.4509-.4338v.1929h-2.8116v.9233h3.229v.768h-3.229v2.2285h4.3873v.9595zM21.5259 7.299l-.0115-.0115s1.3722-.7595.3427-1.272c-.8633-.43-5.5346.3056-6.9234.6257v.6578h6.5922zM1.8822 6.4166c.5515 0 .9985-.449.9985-1 0-.5531-.447-.9995-.9985-.9995a.9984.9984 0 00-1.001.9995c0 .551.4463 1 1.001 1zm3.4094-.8596c.252-.4364.3717-.7195.3717-.7195l-1.466-.4123S3.6068 6.3546 2.5527 7.253c0 0 1.0195.5897 1.0095.5732a9.6444 9.6444 0 00.782-.8793c.2345-.1017.4585-.198.6794-.2876-.2715.487-.7094 1.219-1.1478 1.6809l.6178.5385s.4198-.4033.8792-.8907h.5246v.8993H3.8557v.7204h2.0416v1.7235c-.025 0-.0521 0-.0782-.002-.224-.0106-.5751-.0476-.7124-.265-.1678-.2636-.044-.7496-.0346-1.0457H3.6608l-.0496.026s-.517 2.3142 1.489 2.2621c1.8793.0521 2.9544-.523 3.4725-.9178l.2064.7645 1.1583-.4825-.785-1.9183-.941.292.1764.6574c-.2415.1809-.518.3157-.8187.4134V9.6076h1.995v-.7204h-1.995v-.8993h2.003v-.72h-3.557c.2565-.3111.4589-.5982.5095-.78L5.9058 6.32c2.6603-.9519 4.1408-.7886 4.1278.773v4.1128s.1568 1.4124-1.461 1.3107l-.8757-.188-.207.8307s3.7822 1.0812 4.0913-1.8246c.3096-2.9058-.0767-4.7576-.0767-4.7576s-.3451-2.6824-6.213-1.02zM.0582 12.1534l1.5867.9905c1.0967-2.3813 1.0265-2.0657 1.302-2.92.2832-.8737.3453-1.54-.1362-2.023-.6172-.6197-.6844-.6773-1.6017-1.3582L.5487 7.8562l1.2164.7576s.8141.4153.4274 1.1903c-.3617.7375-2.1343 2.3493-2.1343 2.3493zm19.94 6.8484s-.0186.523-.6704.523c-.5892 0-.6363-.4113-.6363-.4113-.2485.2996-.6207.4549-1.0696.4549-.7606 0-1.2961-.5135-1.2961-1.2896 0-.786.5576-1.28 1.3983-1.28.3832 0 .725.1462.9258.4037.0066-.0706.0136-.1362.0136-.1968 0-.5622-.3092-.8127-1.01-.8127-.3382 0-.6659.0486-1.0136.1408.1107-.219.1924-.3793.2971-.4574.1202-.0972.4294-.1408.9419-.1408 1.269 0 1.742.4259 1.742 1.4279v1.2024c0 .3161.033.4359.3772.4359zm-1.3272-.745c0-.4815-.2555-.747-.6378-.747-.4043 0-.6668.2825-.6668.7595 0 .467.2775.7615.6533.7615.3882 0 .6513-.275.6513-.774zm5.2706-.501c0 1.1528-.6924 1.8271-1.7786 1.8271-1.0957 0-1.7766-.6743-1.7766-1.8271 0-1.1584.6809-1.8252 1.7766-1.8252 1.0862 0 1.7786.6719 1.7786 1.8252zm-1.0867 0c0-.8693-.237-1.2997-.692-1.2997-.4734 0-.6938.4304-.6938 1.2997 0 .8662.2204 1.299.6939 1.299.467 0 .6919-.4328.6919-1.299zm-7.1313-.0441c0 1.1703-.6534 1.8567-1.5767 1.8567-.4233 0-.8056-.1633-1.0466-.47 0 0-.1082.4264-.6618.4264-.6884 0-.6644-.523-.6644-.523.3868.0165.3758-.2145.3758-.436v-2.8862c0-.3552-.0742-.4795-.4269-.4865.0136-.1072.0777-.5376.6789-.5376.8156 0 .7615.9149.7615.9149v.786c.229-.268.5516-.3942.9905-.3942.9624 0 1.5697.6447 1.5697 1.7495zm-1.0937.0806c0-.8983-.2716-1.3557-.7616-1.3557-.4393 0-.74.3968-.74 1.1047v.3602c0 .7205.3152 1.1168.7631 1.1168.477 0 .7385-.4134.7385-1.226zm-3.2425-.0365c0 1.1528-.688 1.8271-1.7806 1.8271-1.0937 0-1.7726-.6743-1.7726-1.8271 0-1.1584.6789-1.8252 1.7726-1.8252 1.0927 0 1.7806.6719 1.7806 1.8252zm-1.0832 0c0-.8693-.236-1.2997-.6974-1.2997-.467 0-.6874.4304-.6874 1.2997 0 .8662.2205 1.299.6874 1.299.469 0 .6974-.4328.6974-1.299zm-5.9895-2.716c-.268.0782-.7901.0972-1.5516.0972-.925 0-1.5391-.039-1.8543-.039-.5195 0-.7254.1342-.9088.6592.3006-.1017.6729-.1087 1.1353-.1087.3512 0 .4108.0431.4108.2941V18.846c0 .2821.1178.6789.7255.6789.7104 0 .8346-.526.8346-.526-.3552-.007-.4248-.1313-.4248-.4865V15.952c0-.2675.1012-.2795.471-.2795.1252 0 .2094.007.2605.007.545 0 .6883-.1047.9018-.6398zm3.1303 3.962s-.018.523-.6664.523c-.556 0-.6403-.4113-.6403-.4113-.248.2996-.6207.4549-1.0656.4549-.7655 0-1.2996-.5135-1.2996-1.2896 0-.786.557-1.28 1.3993-1.28.3843 0 .7274.1462.9258.4037.0036-.0706.0106-.1362.0106-.1968 0-.5622-.3051-.8127-1.007-.8127-.3382 0-.6669.0486-1.015.1408.1131-.219.1923-.3793.2945-.4574.1293-.0972.4329-.1408.9469-.1408 1.265 0 1.746.4259 1.746 1.4279v1.2024c0 .3161.0276.4359.3708.4359zm-1.3262-.745c0-.4815-.2555-.747-.6378-.747-.4013 0-.6668.2825-.6668.7595 0 .467.279.7615.6513.7615.3893 0 .6533-.275.6533-.774z",
  },
  {
    name: "Shopee",
    bg: "#EE4D2D",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopee.svg",
    path: "M15.9414 17.9633c.229-1.879-.981-3.077-4.1758-4.0969-1.548-.528-2.277-1.22-2.26-2.1719.065-1.056 1.048-1.825 2.352-1.85a5.2898 5.2898 0 0 1 2.8838.89c.116.072.197.06.263-.039.09-.145.315-.494.39-.62.051-.081.061-.187-.068-.281-.185-.1369-.704-.4149-.983-.5319a6.4697 6.4697 0 0 0-2.5118-.514c-1.909.008-3.4129 1.215-3.5389 2.826-.082 1.1629.494 2.1078 1.73 2.8278.262.152 1.6799.716 2.2438.892 1.774.552 2.695 1.5419 2.478 2.6969-.197 1.047-1.299 1.7239-2.818 1.7439-1.2039-.046-2.2878-.537-3.1278-1.19l-.141-.11c-.104-.08-.218-.075-.287.03-.05.077-.376.547-.458.67-.077.108-.035.168.045.234.35.293.817.613 1.134.775a6.7097 6.7097 0 0 0 2.8289.727 4.9048 4.9048 0 0 0 2.0759-.354c1.095-.465 1.8029-1.394 1.9449-2.554zM11.9986 1.4009c-2.068 0-3.7539 1.95-3.8329 4.3899h7.6657c-.08-2.44-1.765-4.3899-3.8328-4.3899zm7.8516 22.5981-.08.001-15.7843-.002c-1.074-.04-1.863-.91-1.971-1.991l-.01-.195L1.298 6.2858a.459.459 0 0 1 .45-.494h4.9748C6.8448 2.568 9.1607 0 11.9996 0c2.8388 0 5.1537 2.5689 5.2757 5.7898h4.9678a.459.459 0 0 1 .458.483l-.773 15.5883-.007.131c-.094 1.094-.979 1.9769-2.0709 2.0059z",
  },
  {
    name: "TikTok Shop",
    bg: "#010101",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/tiktok.svg",
    path: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07",
  },
  {
    name: "Lazada",
    bg: "#0F146D",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/lazada.svg",
    mark: "La",
    markSize: 10,
  },
  {
    name: "速卖通",
    bg: "#FF4747",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/aliexpress.svg",
    path: "M5.166 9.096a.022.022 0 0 0-.022.021c0 .396-.32.717-.713.717a.021.021 0 0 0-.021.022c0 .012.01.021.021.021.394 0 .713.322.713.718 0 .012.01.021.022.021.011 0 .021-.01.021-.021A.717.717 0 0 1 5.9 9.88a.021.021 0 0 0 0-.043.716.716 0 0 1-.713-.718v-.002a.021.021 0 0 0-.006-.015.022.022 0 0 0-.015-.006zm-3.693.526L0 13.462h.48l.355-.922h1.782l.354.922h.481L1.98 9.622zm2.264.002v3.838h.491V9.624zm2.375 0v3.838h2.413v-.502H6.613v-1.19H8.19v-.477H6.613v-1.166h1.773v-.502zm-4.386.592l.698 1.82H1.028zm14.689.402a1.466 1.466 0 0 0-.966.366V10.7h-.491v2.763h.49c.002-.477 0-.955.002-1.433a.969.969 0 0 1 .965-.918zm4.18.007c-.053 0-.105.003-.158.01-.315.031-.606.175-.753.377a.689.689 0 0 0-.14.465c.007.2.066.357.233.496.184.147.42.2.657.259.311.067.426.095.546.186.08.07.133.127.136.27 0 .25-.221.372-.42.41a.89.89 0 0 1-.894-.344l-.371.288c.33.382.777.505 1.09.5.54-.01.891-.217 1.029-.534.066-.153.063-.309.063-.38a.677.677 0 0 0-.267-.545c-.228-.177-.583-.228-.636-.242-.437-.078-.658-.196-.697-.341-.043-.192.102-.35.297-.411a.76.76 0 0 1 .857.277l.367-.247a1.166 1.166 0 0 0-.939-.494zm2.387 0c-.052 0-.105.003-.157.01-.316.031-.607.175-.753.377a.689.689 0 0 0-.14.465c.006.2.065.357.233.496.183.147.42.2.657.259.31.067.426.095.545.186.081.07.134.127.136.27.001.25-.221.372-.42.41a.89.89 0 0 1-.894-.344l-.371.288c.33.382.777.505 1.09.5.541-.01.891-.217 1.03-.534.065-.153.062-.309.062-.38a.677.677 0 0 0-.267-.545c-.227-.177-.583-.228-.636-.242-.437-.078-.658-.196-.696-.341-.043-.192.101-.35.297-.411a.76.76 0 0 1 .857.277l.367-.247a1.167 1.167 0 0 0-.94-.494zm-9.84.002a1.461 1.461 0 0 0-1.42 1.117 1.305 1.305 0 0 0-.041.327v2.833h.491v-1.813c.17.18.487.42.96.454a1.447 1.447 0 0 0 1.208-.627 1.457 1.457 0 0 0-1.199-2.292zm4.804 0a1.448 1.448 0 0 0-1.288 2.08c.255.53.811.87 1.412.833a1.452 1.452 0 0 0 1.012-.51l-.363-.291a.968.968 0 0 1-1.106.273 1.01 1.01 0 0 1-.602-.69h2.239l.002-.427a1.295 1.295 0 0 0-1.306-1.268zm-9.2.08l1.062 1.377-1.062 1.378h.581l.779-1.01.778 1.01h.581l-1.062-1.378 1.062-1.378h-.581l-.778 1.01-.779-1.01zm-3.825.015v2.74h.49v-2.74zm8.233.37a.96.96 0 0 1 .95.993.963.963 0 0 1-.863.998.962.962 0 0 1-1.034-.739c-.074-.382 0-.746.307-1.019a.959.959 0 0 1 .64-.233zm4.79.015a.823.823 0 0 1 .819.755h-1.76a.964.964 0 0 1 .94-.755z",
  },
  {
    name: "eBay",
    bg: "#E53238",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/ebay.svg",
    path: "M6.056 12.132v-4.92h1.2v3.026c.59-.703 1.402-.906 2.202-.906 1.34 0 2.828.904 2.828 2.855 0 .233-.015.457-.06.668.24-.953 1.274-1.305 2.896-1.344.51-.018 1.095-.018 1.56-.018v-.135c0-.885-.556-1.244-1.53-1.244-.72 0-1.245.3-1.305.81h-1.275c.136-1.29 1.5-1.62 2.686-1.62 1.064 0 1.995.27 2.415 1.02l-.436-.84h1.41l2.055 4.125 2.055-4.126H24l-3.72 7.305h-1.346l1.07-2.04-2.33-4.38c.13.255.2.555.2.93v2.46c0 .346.01.69.04 1.005H16.8a6.543 6.543 0 01-.046-.765c-.603.734-1.32.96-2.32.96-1.48 0-2.272-.78-2.272-1.695 0-.15.015-.284.037-.405-.3 1.246-1.36 2.086-2.767 2.086-.87 0-1.694-.315-2.2-.93 0 .24-.015.494-.04.734h-1.18c.02-.39.04-.855.04-1.245v-1.05h-4.83c.065 1.095.818 1.74 1.853 1.74.718 0 1.355-.3 1.568-.93h1.24c-.24 1.29-1.61 1.725-2.79 1.725C.95 15.009 0 13.822 0 12.232c0-1.754.982-2.91 3.116-2.91 1.688 0 2.93.886 2.94 2.806v.005zm9.137.183c-1.095.034-1.77.233-1.77.95 0 .465.36.97 1.305.97 1.26 0 1.935-.69 1.935-1.814v-.13c-.45 0-.99.006-1.484.022h.012zm-6.06 1.875c1.11 0 1.876-.806 1.876-2.02s-.768-2.02-1.893-2.02c-1.11 0-1.89.806-1.89 2.02s.765 2.02 1.875 2.02h.03zm-4.35-2.514c-.044-1.125-.854-1.546-1.725-1.546-.944 0-1.694.474-1.815 1.546",
  },
  {
    name: "Shopify",
    bg: "#96BF48",
    iconSrc: "https://engintel-assets.oss-cn-beijing.aliyuncs.com/platform-icons/shopify.svg",
    path: "M15.337 23.979l7.216-1.561s-2.604-17.613-2.625-17.73c-.018-.116-.114-.192-.211-.192s-1.929-.136-1.929-.136-1.275-1.274-1.439-1.411c-.045-.037-.075-.057-.121-.074l-.914 21.104h.023zM11.71 11.305s-.81-.424-1.774-.424c-1.447 0-1.504.906-1.504 1.141 0 1.232 3.24 1.715 3.24 4.629 0 2.295-1.44 3.76-3.406 3.76-2.354 0-3.54-1.465-3.54-1.465l.646-2.086s1.245 1.066 2.28 1.066c.675 0 .975-.545.975-.932 0-1.619-2.654-1.694-2.654-4.359-.034-2.237 1.571-4.416 4.827-4.416 1.257 0 1.875.361 1.875.361l-.945 2.715-.02.01zM11.17.83c.136 0 .271.038.405.135-.984.465-2.064 1.639-2.508 3.992-.656.213-1.293.405-1.889.578C7.697 3.75 8.951.84 11.17.84V.83zm1.235 2.949v.135c-.754.232-1.583.484-2.394.736.466-1.777 1.333-2.645 2.085-2.971.193.501.309 1.176.309 2.1zm.539-2.234c.694.074 1.141.867 1.429 1.755-.349.114-.735.231-1.158.366v-.252c0-.752-.096-1.371-.271-1.871v.002zm2.992 1.289c-.02 0-.06.021-.078.021s-.289.075-.714.21c-.423-1.233-1.176-2.37-2.508-2.37h-.115C12.135.209 11.669 0 11.265 0 8.159 0 6.675 3.877 6.21 5.846c-1.194.365-2.063.636-2.16.674-.675.213-.694.232-.772.87-.075.462-1.83 14.063-1.83 14.063L15.009 24l.927-21.166z",
  },
];

// ── Nav ───────────────────────────────────────────────────────────────────────
function NavBar({ onPricingClick }: { onPricingClick: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  const isMobile = useIsMobile();
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", h);
    return () => window.removeEventListener("scroll", h);
  }, []);

  return (
    <nav style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: isMobile ? "0 16px" : "0 48px", height: 56,
      background: scrolled ? "rgba(6,6,18,0.95)" : "transparent",
      backdropFilter: scrolled ? "blur(16px)" : "none",
      borderBottom: scrolled ? "1px solid rgba(var(--et-ink-rgb),0.06)" : "none",
      transition: "all 0.3s", fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <LogoMark size={32} />
        <LogoWordmark fontSize={15} color="var(--et-text)" letterSpacing={1.5} />
      </div>

      {!isMobile && (
        <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
          {[["首页","#hero"],["核心功能","#features"],["AI工具","#tools"]].map(([l,h]) => (
            <a key={l} href={h} style={{ fontSize: 14, color: "rgba(var(--et-ink-rgb),0.65)", textDecoration: "none" }}
              onMouseEnter={e => (e.currentTarget.style.color="#fff")}
              onMouseLeave={e => (e.currentTarget.style.color="rgba(var(--et-ink-rgb),0.65)")}>{l}</a>
          ))}
          <button onClick={onPricingClick} style={{ fontSize: 14, color: "rgba(var(--et-ink-rgb),0.65)", background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}
            onMouseEnter={e => (e.currentTarget.style.color="#fff")}
            onMouseLeave={e => (e.currentTarget.style.color="rgba(var(--et-ink-rgb),0.65)")}>版本定价</button>
        </div>
      )}

      {/* DEFAULT: white + soft blue-purple glow halo · HOVER: lift + stronger glow · PRESSED: near-black */}
      <Link href="/login" style={{
        padding: isMobile ? "8px 18px" : "8px 24px",
        background: "var(--et-surface)",
        borderRadius: 8, color: "var(--et-text)", fontSize: 14, fontWeight: 700,
        textDecoration: "none",
        boxShadow: "0 0 0 1px var(--et-border-strong), 0 6px 22px rgba(var(--et-accent-rgb),0.22)",
        transition: "transform 0.22s ease, box-shadow 0.22s ease, background 0.22s ease, color 0.22s ease",
        willChange: "transform",
      }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = "translateY(-1px)";
          e.currentTarget.style.boxShadow = "0 0 0 1px var(--et-border-strong), 0 8px 26px rgba(var(--et-accent-rgb),0.32)";
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.background = "var(--et-surface)";
          e.currentTarget.style.color = "var(--et-text)";
          e.currentTarget.style.boxShadow = "0 0 0 1px var(--et-border-strong), 0 6px 22px rgba(var(--et-accent-rgb),0.22)";
        }}
        onMouseDown={e => {
          e.currentTarget.style.background = "#0c0c0f";
          e.currentTarget.style.color = "#fff";
          e.currentTarget.style.transform = "translateY(0) scale(0.97)";
          e.currentTarget.style.boxShadow = "0 0 0 1px var(--et-border-strong), 0 4px 16px rgba(var(--et-accent-rgb),0.16)";
        }}
        onMouseUp={e => {
          e.currentTarget.style.background = "var(--et-surface)";
          e.currentTarget.style.color = "var(--et-text)";
          e.currentTarget.style.transform = "translateY(-1px)";
          e.currentTarget.style.boxShadow = "0 0 0 1px var(--et-border-strong), 0 8px 26px rgba(var(--et-accent-rgb),0.32)";
        }}
      >登录</Link>
    </nav>
  );
}

// ── Hero ──────────────────────────────────────────────────────────────────────
function HeroSection() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [input, setInput] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;

    type Node = { x: number; y: number; vx: number; vy: number; r: number; baseR: number; pulsePhase: number; isHub: boolean; color: string };
    type Packet = { fromIdx: number; toIdx: number; progress: number; speed: number; color: string };

    let nodes: Node[] = [];
    let packets: Packet[] = [];

    const HUB_COLORS = ["var(--et-accent)", "var(--et-accent-soft)", "#00D8FF", "#7DF9FF"];
    const DOT_COLORS = ["rgba(var(--et-ink-rgb),0.85)", "rgba(196,181,255,0.75)", "rgba(125,249,255,0.65)", "rgba(var(--et-accent-rgb),0.7)"];
    const MAX_DIST = 160;

    const setup = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const W = canvas.width, H = canvas.height;
      const count = Math.min(200, Math.floor((W * H) / 5500));
      nodes = Array.from({ length: count }, (_, i) => {
        const isHub = i < count * 0.15;
        return {
          x: Math.random() * W, y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5,
          baseR: isHub ? 3.5 + Math.random() * 2.5 : 1.2 + Math.random() * 1.4,
          r: 0, pulsePhase: Math.random() * Math.PI * 2,
          isHub, color: isHub ? HUB_COLORS[Math.floor(Math.random() * HUB_COLORS.length)] : DOT_COLORS[Math.floor(Math.random() * DOT_COLORS.length)],
        };
      });
      nodes.forEach(n => { n.r = n.baseR; });
      packets = [];
    };

    let t = 0;
    const draw = () => {
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      t += 0.008;

      for (const n of nodes) {
        n.x += n.vx; n.y += n.vy;
        if (n.x < 0 || n.x > W) n.vx *= -1;
        if (n.y < 0 || n.y > H) n.vy *= -1;
        if (n.isHub) n.r = n.baseR + Math.sin(t * 2 + n.pulsePhase) * 1;
      }

      const activeEdges: { ai: number; bi: number }[] = [];
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < MAX_DIST) {
            const alpha = (1 - dist / MAX_DIST);
            const isHot = a.isHub || b.isHub;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = isHot ? `rgba(var(--et-accent-rgb),${alpha * 0.55})` : `rgba(125,249,255,${alpha * 0.2})`;
            ctx.lineWidth = isHot ? 1.1 : 0.4;
            ctx.stroke();
            if (isHot) activeEdges.push({ ai: i, bi: j });
          }
        }
      }

      if (Math.random() < 0.08 && activeEdges.length > 0) {
        const e = activeEdges[Math.floor(Math.random() * activeEdges.length)];
        packets.push({ fromIdx: e.ai, toIdx: e.bi, progress: 0, speed: 0.008 + Math.random() * 0.012, color: Math.random() > 0.5 ? "#7DF9FF" : "var(--et-accent-soft)" });
      }

      packets = packets.filter(pk => pk.progress <= 1);
      for (const pk of packets) {
        pk.progress += pk.speed;
        const a = nodes[pk.fromIdx], b = nodes[pk.toIdx];
        const px = a.x + (b.x - a.x) * pk.progress;
        const py = a.y + (b.y - a.y) * pk.progress;
        const grd = ctx.createRadialGradient(px, py, 0, px, py, 5);
        grd.addColorStop(0, pk.color);
        grd.addColorStop(1, "transparent");
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = grd; ctx.fill();
        ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fillStyle = "#fff"; ctx.fill();
      }

      for (const n of nodes) {
        if (n.isHub) {
          const grd = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 5);
          grd.addColorStop(0, n.color + "66");
          grd.addColorStop(1, "transparent");
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 5, 0, Math.PI * 2);
          ctx.fillStyle = grd; ctx.fill();
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = n.color; ctx.shadowBlur = 12; ctx.shadowColor = n.color;
          ctx.fill(); ctx.shadowBlur = 0;
        } else {
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = n.color; ctx.fill();
        }
      }

      animId = requestAnimationFrame(draw);
    };

    setup(); draw();
    const onResize = () => { setup(); };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(animId); window.removeEventListener("resize", onResize); };
  }, []);

  type PlatformEntry = {
    name: string; color: string; bg: string; cx: number; cy: number;
    cardStyle: React.CSSProperties; status: string; ok: boolean; dur: string; begin: string;
    logoPath: string;
  };
  const PLATFORMS: PlatformEntry[] = [
    { name: "小红书",       color: "#FF2442", bg: "rgba(255,36,66,0.14)",  cx: 72,  cy: 58,  cardStyle: { top: 18,    left: 18  }, status: "主图已上线",  ok: true,  dur: "2s",   begin: "0s",   logoPath: MARQUEE_PLATFORMS[0].path! },
    { name: "TikTok Shop", color: "#FF2D55", bg: "rgba(255,45,85,0.11)",  cx: 428, cy: 58,  cardStyle: { top: 18,    right: 18 }, status: "视频生成中",  ok: false, dur: "2.5s", begin: "0.8s", logoPath: MARQUEE_PLATFORMS[3].path! },
    { name: "淘宝",        color: "#FF5000", bg: "rgba(255,80,0,0.14)",   cx: 72,  cy: 402, cardStyle: { bottom: 18, left: 18  }, status: "详情页已上线", ok: true,  dur: "2.2s", begin: "0.4s", logoPath: MARQUEE_PLATFORMS[1].path! },
    { name: "Shopee",      color: "#EE4D2D", bg: "rgba(238,77,45,0.11)",  cx: 428, cy: 402, cardStyle: { bottom: 18, right: 18 }, status: "多语言已上线", ok: true,  dur: "1.8s", begin: "1.2s", logoPath: MARQUEE_PLATFORMS[2].path! },
  ];
  const C = { x: 250, y: 230 };

  return (
    <section id="hero" style={{ position: "relative", width: "100%", height: isMobile ? "auto" : "100vh", overflow: "hidden", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <style>{`
        @keyframes orb1 { 0%,100%{transform:translate(0,0) scale(1);} 50%{transform:translate(-3%,4%) scale(1.1);} }
        @keyframes orb2 { 0%,100%{transform:translate(0,0) scale(1);} 50%{transform:translate(4%,-3%) scale(1.08);} }
        @keyframes orb3 { 0%,100%{transform:translate(0,0) scale(1);} 33%{transform:translate(-2%,3%) scale(1.05);} 66%{transform:translate(3%,-2%) scale(0.96);} }
        @keyframes shimmerText { 0%{background-position:0% center;} 50%{background-position:100% center;} 100%{background-position:0% center;} }
        .hero-shimmer {
          background: linear-gradient(90deg,#7DF9FF 0%,var(--et-accent) 20%,#FF6EC7 40%,#7DF9FF 60%,var(--et-accent) 80%,#FF6EC7 100%);
          background-size:300% auto; -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text;
          animation:shimmerText 5s ease-in-out infinite;
        }
        @keyframes heroScanLine { 0%{top:0%;opacity:0;} 8%{opacity:0.9;} 92%{opacity:0.5;} 100%{top:100%;opacity:0;} }
        @keyframes heroPulse { 0%,100%{box-shadow:0 0 30px rgba(var(--et-accent-rgb),0.2);} 50%{box-shadow:0 0 60px rgba(var(--et-accent-rgb),0.5),0 0 0 10px rgba(var(--et-accent-rgb),0.04);} }
        @keyframes heroDotBlink { 0%,100%{opacity:1;transform:scale(1);} 50%{opacity:0.3;transform:scale(1.6);} }
        @keyframes liveDotPulse { 0%,100%{box-shadow:0 0 0 0 rgba(125,249,255,0.7),0 0 8px rgba(125,249,255,0.8);} 50%{box-shadow:0 0 0 6px rgba(125,249,255,0),0 0 16px rgba(125,249,255,0.9);} }
        @keyframes ctaSheen { 0%{transform:translateX(-130%) skewX(-22deg);} 100%{transform:translateX(260%) skewX(-22deg);} }
        @keyframes cardEdgeGlow { 0%,100%{opacity:0.5;} 50%{opacity:1;} }
        @keyframes pixelPulse { 0%,100%{opacity:0.18;} 50%{opacity:1;} }
        @keyframes iconScan { 0%{top:-10%;opacity:0;} 12%{opacity:1;} 88%{opacity:1;} 100%{top:110%;opacity:0;} }
        @keyframes genProgress { 0%{left:-45%;} 100%{left:100%;} }
        @keyframes imgDecode {
          0%   { opacity: 0; filter: blur(5px) saturate(1.4); transform: scale(0.92); }
          6%   { opacity: 1; filter: blur(0) saturate(1); transform: scale(1); }
          28%  { opacity: 1; filter: blur(0) saturate(1); transform: scale(1); }
          33%  { opacity: 0; filter: blur(2px) saturate(1.2); transform: scale(1.04); }
          100% { opacity: 0; filter: blur(2px) saturate(1.2); transform: scale(1.04); }
        }
      `}</style>

      {/* Base */}
      <div style={{ position: "absolute", inset: 0, background: "#050510" }} />
      {/* Dot grid */}
      <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, rgba(var(--et-accent-rgb),0.22) 1px, transparent 1px)", backgroundSize: "44px 44px" }} />
      {/* Orb 1 — purple left */}
      <div style={{ position: "absolute", top: "-25%", left: "-20%", width: "75%", height: "85%", background: "radial-gradient(ellipse, rgba(var(--et-accent-rgb),0.4) 0%, rgba(80,50,200,0.15) 45%, transparent 70%)", filter: "blur(70px)", animation: "orb1 14s ease-in-out infinite" }} />
      {/* Orb 2 — cyan right */}
      <div style={{ position: "absolute", top: "-15%", right: "-15%", width: "65%", height: "75%", background: "radial-gradient(ellipse, rgba(0,216,255,0.3) 0%, rgba(0,120,200,0.1) 50%, transparent 70%)", filter: "blur(80px)", animation: "orb2 18s ease-in-out infinite" }} />
      {/* Orb 3 — pink center */}
      <div style={{ position: "absolute", top: "20%", left: "30%", width: "40%", height: "40%", background: "radial-gradient(ellipse, rgba(var(--et-accent-rgb),0.2) 0%, transparent 70%)", filter: "blur(50px)", animation: "orb3 22s ease-in-out infinite" }} />
      {/* Neural network canvas */}
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      {/* Bottom fade */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, transparent 50%, rgba(6,6,18,0.7) 80%, var(--et-bg) 100%)" }} />

      {/* Layout */}
      <div style={{ position: "relative", zIndex: 10, width: "100%", height: isMobile ? "auto" : "100%", display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "center", paddingTop: isMobile ? 80 : 60, paddingBottom: isMobile ? 48 : 0 }}>

        {/* Left / Top: headline + input */}
        <div style={{ flex: isMobile ? "none" : "0 0 48%", display: "flex", flexDirection: "column", justifyContent: "center", padding: isMobile ? "0 24px" : "0 40px 0 min(9%, 100px)", width: isMobile ? "100%" : undefined }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 10,
            background: "linear-gradient(135deg, rgba(125,249,255,0.06), rgba(var(--et-accent-rgb),0.06))",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(var(--et-ink-rgb),0.12)",
            borderRadius: 999, padding: "6px 14px 6px 10px",
            marginBottom: 22, alignSelf: "flex-start",
            boxShadow: "inset 0 1px 0 rgba(var(--et-ink-rgb),0.08)",
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: "50%",
              background: "#7DF9FF", display: "inline-block",
              animation: "liveDotPulse 1.8s ease-in-out infinite", flexShrink: 0,
            }} />
            <span style={{
              fontSize: 10, color: "rgba(125,249,255,0.85)", fontWeight: 700,
              letterSpacing: 1.6,
              fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
            }}>LIVE</span>
            <span style={{ width: 1, height: 10, background: "rgba(var(--et-ink-rgb),0.18)", display: "inline-block" }} />
            <span style={{ fontSize: 12, color: "rgba(var(--et-ink-rgb),0.92)", fontWeight: 600, letterSpacing: 0.2 }}>
              GPT Image 2 + Veo3 驱动
            </span>
          </div>

          <h1 style={{ fontSize: isMobile ? "clamp(28px,8vw,40px)" : "clamp(34px,3.8vw,60px)", fontWeight: 700, lineHeight: 1.15, color: "var(--et-text)", margin: "0 0 14px", letterSpacing: -0.8 }}>
            <span style={{ textShadow: "0 0 28px rgba(var(--et-ink-rgb),0.18)" }}>零门槛出图提效</span><br/>
            <span className="hero-shimmer">跨境电商生产力</span>
          </h1>

          {/* Razer-style accent line */}
          <div style={{
            width: 56, height: 2, marginBottom: 18,
            background: "linear-gradient(90deg, #7DF9FF, var(--et-accent) 50%, transparent)",
            borderRadius: 2,
            boxShadow: "0 0 12px rgba(var(--et-accent-rgb),0.5)",
          }} />

          <p style={{ fontSize: isMobile ? 14 : 15, color: "rgba(var(--et-ink-rgb),0.6)", marginBottom: 26, lineHeight: 1.75 }}>
            一键生成主图、详情页、爆款视频<br/>支持小红书、淘宝、Shopee、TikTok Shop
          </p>

          <div style={{
            position: "relative",
            display: "flex", gap: 0, alignItems: "center",
            background: "linear-gradient(180deg, rgba(var(--et-ink-rgb),0.07), rgba(var(--et-ink-rgb),0.04))",
            backdropFilter: "blur(14px)",
            border: "1px solid rgba(var(--et-ink-rgb),0.12)",
            borderRadius: 14, padding: "8px 8px 8px 16px",
            maxWidth: isMobile ? "100%" : 480,
            boxShadow: "inset 0 1px 0 rgba(var(--et-ink-rgb),0.06), 0 8px 32px rgba(0,0,0,0.35)",
          }}>
            {/* Top edge accent — Razer/Apple interface highlight */}
            <div style={{
              position: "absolute", top: -1, left: 16, right: 16, height: 1,
              background: "linear-gradient(90deg, transparent, rgba(125,249,255,0.5), rgba(var(--et-accent-rgb),0.5), transparent)",
              pointerEvents: "none",
            }} />
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && router.push("/login")}
              placeholder={isMobile ? "输入产品，AI来创作" : "输入产品名称和卖点，如：无线耳机，主动降噪"}
              style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#fff", fontSize: 14, fontFamily: "'Noto Sans SC', sans-serif", minWidth: 0 }}
            />
            <button
              onClick={() => router.push("/login")}
              style={{
                position: "relative", overflow: "hidden",
                background: "linear-gradient(135deg, #7A5EFF 0%, var(--et-accent) 55%, #5A3FE5 100%)",
                color: "#fff", border: "none", borderRadius: 10,
                padding: "11px 20px", fontSize: 14, fontWeight: 700, letterSpacing: 0.3,
                cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
                boxShadow: "0 6px 20px rgba(var(--et-accent-rgb),0.45), inset 0 1px 0 rgba(var(--et-ink-rgb),0.22), inset 0 -1px 0 rgba(0,0,0,0.18)",
              }}
            >
              <span style={{ position: "relative", zIndex: 2 }}>去创作 →</span>
              {/* Sheen sweep */}
              <span style={{
                position: "absolute", top: 0, bottom: 0, width: "30%",
                background: "linear-gradient(90deg, transparent, rgba(var(--et-ink-rgb),0.35), transparent)",
                animation: "ctaSheen 3.4s ease-in-out infinite",
                pointerEvents: "none",
              }} />
            </button>
          </div>

          {/* Mobile hero trust strip — SZYQAI purple/black generative cards */}
          {isMobile && (() => {
            const PURPLE = "var(--et-accent)";
            const PURPLE_LT = "var(--et-accent-soft)";
            const CYAN = "#7DF9FF";
            return (
            <div style={{ marginTop: 26, display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 10 }}>
              {PLATFORMS.map((p, idx) => (
                <div key={p.name} style={{
                  position: "relative", overflow: "hidden",
                  background: "linear-gradient(135deg, rgba(var(--et-accent-rgb),0.10) 0%, rgba(10,8,24,0.7) 60%, rgba(6,6,18,0.85) 100%)",
                  border: `1px solid ${PURPLE}33`,
                  borderRadius: 12, padding: "12px 12px 11px 12px",
                  backdropFilter: "blur(10px)",
                  boxShadow: `inset 0 1px 0 rgba(var(--et-ink-rgb),0.04), 0 4px 14px rgba(0,0,0,0.4)`,
                }}>
                  {/* Top neon edge */}
                  <div style={{
                    position: "absolute", top: 0, left: 12, right: 12, height: 1,
                    background: `linear-gradient(90deg, transparent, ${PURPLE_LT}, transparent)`,
                    animation: "cardEdgeGlow 2.6s ease-in-out infinite",
                    animationDelay: `${idx * 0.3}s`,
                    pointerEvents: "none",
                  }} />

                  {/* Subtle dot-grid background */}
                  <div style={{
                    position: "absolute", inset: 0,
                    backgroundImage: `radial-gradient(${PURPLE} 0.8px, transparent 0.8px)`,
                    backgroundSize: "10px 10px",
                    opacity: 0.07,
                    pointerEvents: "none",
                  }} />

                  {/* HUD corner brackets */}
                  <svg style={{ position: "absolute", top: 5, left: 5, opacity: 0.55, pointerEvents: "none" }} width="9" height="9" viewBox="0 0 9 9" fill="none">
                    <path d="M0 4 L0 0 L4 0" stroke={PURPLE_LT} strokeWidth="1.1" strokeLinecap="round" />
                  </svg>
                  <svg style={{ position: "absolute", bottom: 5, right: 5, opacity: 0.55, pointerEvents: "none" }} width="9" height="9" viewBox="0 0 9 9" fill="none">
                    <path d="M9 5 L9 9 L5 9" stroke={PURPLE_LT} strokeWidth="1.1" strokeLinecap="round" />
                  </svg>

                  {/* Monospace index */}
                  <span style={{
                    position: "absolute", top: 7, right: 14,
                    fontSize: 8.5, fontWeight: 700, letterSpacing: 1.4,
                    color: `${PURPLE_LT}cc`,
                    fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
                    pointerEvents: "none",
                  }}>
                    0{idx + 1}
                  </span>

                  {/* Card body */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, position: "relative", zIndex: 2 }}>
                    {/* Generative tile — pixel mosaic + cycling decoded images + scan line */}
                    <div style={{
                      position: "relative", flexShrink: 0,
                      width: 36, height: 36, borderRadius: 9,
                      background: "rgba(0,0,0,0.6)",
                      border: `1px solid ${PURPLE}77`,
                      overflow: "hidden",
                      boxShadow: `0 0 14px ${PURPLE}55, inset 0 0 10px rgba(0,0,0,0.6)`,
                    }}>
                      {/* 5x5 pixel grid — visible during decode transitions */}
                      <div style={{
                        position: "absolute", inset: 2,
                        display: "grid",
                        gridTemplateColumns: "repeat(5, 1fr)",
                        gridTemplateRows: "repeat(5, 1fr)",
                        gap: 1,
                      }}>
                        {Array.from({ length: 25 }).map((_, i) => (
                          <div key={i} style={{
                            background: i % 7 === 0 ? CYAN : PURPLE_LT,
                            borderRadius: 1,
                            opacity: 0.35,
                            animation: "pixelPulse 2.4s ease-in-out infinite",
                            animationDelay: `${(((i * 73) + idx * 31) % 240) / 100}s`,
                          }} />
                        ))}
                      </div>

                      {/* 2 cycling generated images — decode/hold/fade */}
                      {[0, 1].map(slot => {
                        const src = GALLERY_IMGS[(slot + idx) % GALLERY_IMGS.length];
                        return (
                          <img
                            key={slot}
                            src={src}
                            alt=""
                            style={{
                              position: "absolute", inset: 0,
                              width: "100%", height: "100%",
                              objectFit: "cover",
                              animation: "imgDecode 9s ease-in-out infinite",
                              animationDelay: `${slot * 3 + idx * 0.4}s`,
                              animationFillMode: "both",
                              opacity: 0,
                              pointerEvents: "none",
                            }}
                          />
                        );
                      })}

                      {/* Slot 2: Platform logo — fades in after the product images finish scanning */}
                      <div
                        style={{
                          position: "absolute", inset: 0,
                          display: "flex", alignItems: "center", justifyContent: "center",
                          background: p.color,
                          animation: "imgDecode 9s ease-in-out infinite",
                          animationDelay: `${2 * 3 + idx * 0.4}s`,
                          animationFillMode: "both",
                          opacity: 0,
                          pointerEvents: "none",
                          zIndex: 2,
                        }}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff">
                          <path d={p.logoPath} />
                        </svg>
                      </div>

                      {/* Purple tint overlay — unifies with site palette */}
                      <div style={{
                        position: "absolute", inset: 0,
                        background: `linear-gradient(135deg, ${PURPLE}33, transparent 70%)`,
                        mixBlendMode: "screen",
                        pointerEvents: "none",
                      }} />

                      {/* Horizontal scan line — cyan laser */}
                      <div style={{
                        position: "absolute", left: 0, right: 0, height: 1,
                        background: `linear-gradient(90deg, transparent, ${CYAN}, transparent)`,
                        boxShadow: `0 0 4px ${CYAN}`,
                        animation: "iconScan 3s linear infinite",
                        animationDelay: `${idx * 0.4}s`,
                        pointerEvents: "none",
                        zIndex: 3,
                      }} />
                    </div>

                    {/* Text column */}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#fff", marginBottom: 5, letterSpacing: 0.1 }}>{p.name}</div>

                      {/* Generative progress bar */}
                      <div style={{
                        position: "relative",
                        height: 2.5, borderRadius: 2,
                        background: "rgba(var(--et-ink-rgb),0.05)",
                        overflow: "hidden",
                        marginBottom: 6,
                      }}>
                        <span style={{
                          position: "absolute", top: 0, bottom: 0, width: "45%",
                          background: `linear-gradient(90deg, transparent, ${PURPLE_LT}, transparent)`,
                          boxShadow: `0 0 4px ${PURPLE}`,
                          animation: "genProgress 2.4s ease-in-out infinite",
                          animationDelay: `${idx * 0.3}s`,
                        }} />
                      </div>

                      <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span style={{
                          width: 5, height: 5, borderRadius: "50%",
                          background: p.ok ? "#4ade80" : CYAN,
                          boxShadow: `0 0 6px ${p.ok ? "#4ade80" : CYAN}`,
                          flexShrink: 0,
                          animation: "heroDotBlink 1.6s ease-in-out infinite",
                          animationDelay: `${idx * 0.25}s`,
                        }} />
                        <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.6)", whiteSpace: "nowrap", letterSpacing: 0.2 }}>{p.status}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            );
          })()}
        </div>

        {/* Right: orbital diagram — hidden on mobile */}
        {!isMobile && <div style={{ flex: "0 0 52%", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <div style={{ position: "relative", width: "min(500px, 44vw)", height: "min(460px, 40vw)" }}>

            {/* Ambient glow */}
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 380, height: 380, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(var(--et-accent-rgb),0.13) 0%, transparent 70%)", filter: "blur(36px)", pointerEvents: "none" }} />

            {/* SVG: rings + lines + dots */}
            <svg viewBox="0 0 500 460" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
              <defs>
                {PLATFORMS.map(p => (
                  <path key={p.name} id={`hp-${p.name.replace(/\s+/g, "")}`} d={`M${C.x},${C.y} L${p.cx},${p.cy}`} />
                ))}
              </defs>
              {/* Dashed outer ring */}
              <circle cx={C.x} cy={C.y} r="180" fill="none" stroke="rgba(99,102,241,0.1)" strokeWidth="1" strokeDasharray="3 10" />
              {/* Spinning arc */}
              <circle cx={C.x} cy={C.y} r="180" fill="none" stroke="rgba(99,102,241,0.4)" strokeWidth="1.5" strokeDasharray="55 260">
                <animateTransform attributeName="transform" type="rotate" from={`0 ${C.x} ${C.y}`} to={`360 ${C.x} ${C.y}`} dur="10s" repeatCount="indefinite" />
              </circle>
              {/* Inner ring */}
              <circle cx={C.x} cy={C.y} r="118" fill="none" stroke="rgba(99,102,241,0.06)" strokeWidth="1" />
              {/* Lines */}
              {PLATFORMS.map(p => (
                <line key={`l-${p.name}`} x1={C.x} y1={C.y} x2={p.cx} y2={p.cy} stroke="rgba(99,102,241,0.2)" strokeWidth="0.8" />
              ))}
              {/* Traveling dots */}
              {PLATFORMS.map(p => (
                <circle key={`d-${p.name}`} r="3.5" fill={p.color} style={{ filter: `drop-shadow(0 0 5px ${p.color})` }}>
                  <animateMotion dur={p.dur} repeatCount="indefinite" begin={p.begin}>
                    <mpath href={`#hp-${p.name.replace(/\s+/g, "")}`} />
                  </animateMotion>
                </circle>
              ))}
            </svg>

            {/* Center product card */}
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 130, zIndex: 10, background: "rgba(10,8,24,0.95)", border: "1px solid rgba(var(--et-accent-rgb),0.45)", borderRadius: 18, backdropFilter: "blur(20px)", overflow: "hidden", animation: "heroPulse 3s ease-in-out infinite" }}>
              <div style={{ position: "relative", height: 148, overflow: "hidden" }}>
                <img src={GALLERY_IMGS[0]} alt="product" fetchPriority="high" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                <div style={{ position: "absolute", left: 0, right: 0, height: 2, background: "linear-gradient(90deg,transparent,rgba(var(--et-accent-rgb),0.9),rgba(125,249,255,0.6),transparent)", animation: "heroScanLine 3s linear infinite" }} />
                <div style={{ position: "absolute", top: 7, right: 7, background: "rgba(var(--et-accent-rgb),0.92)", borderRadius: 5, padding: "2px 7px", fontSize: 10, fontWeight: 800, color: "#fff" }}>AI</div>
              </div>
              <div style={{ padding: "9px 10px 12px", textAlign: "center" }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--et-accent)", display: "inline-block", animation: "heroDotBlink 1.5s ease-in-out infinite" }} />
                  <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.5)", letterSpacing: 1 }}>AI 生成中...</span>
                </div>
              </div>
            </div>

            {/* Platform cards */}
            {PLATFORMS.map(p => (
              <div key={p.name} style={{ position: "absolute", ...p.cardStyle, zIndex: 8 }}>
                <div style={{ width: 118, background: p.bg, border: `1px solid ${p.color}28`, borderRadius: 14, padding: "12px 12px 10px", backdropFilter: "blur(12px)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 9, background: p.color, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: `0 3px 10px ${p.color}55` }}>
                      <span style={{ fontSize: 14, fontWeight: 900, color: "#fff" }}>{p.name[0]}</span>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#fff", lineHeight: 1.2 }}>{p.name}</span>
                  </div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(0,0,0,0.35)", borderRadius: 999, padding: "3px 9px" }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: p.ok ? "#4ade80" : "#60a5fa", display: "inline-block", flexShrink: 0 }} />
                    <span style={{ fontSize: 10, color: "rgba(var(--et-ink-rgb),0.65)", whiteSpace: "nowrap" }}>{p.status}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>}
      </div>

      {/* Scroll hint — desktop only */}
      {!isMobile && <div style={{ position: "absolute", bottom: 28, left: "50%", transform: "translateX(-50%)" }}>
        <div style={{ width: 1, height: 48, background: "linear-gradient(to bottom,rgba(var(--et-accent-rgb),0.8),transparent)" }} />
      </div>}
    </section>
  );
}

// ── Platform marquee ───────────────────────────────────────────────────────────
function MarqueeSection() {
  // Duplicate for seamless infinite loop
  const items = [...MARQUEE_PLATFORMS, ...MARQUEE_PLATFORMS];
  return (
    <div style={{
      overflow: "hidden",
      borderBottom: "1px solid rgba(var(--et-ink-rgb),0.05)",
      padding: "14px 0",
      background: "rgba(var(--et-ink-rgb),0.015)",
    }}>
      <style>{`
        @keyframes marqueeScroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
      <div style={{
        display: "flex",
        width: "max-content",
        animation: "marqueeScroll 22s linear infinite",
      }}>
        {items.map((plat, i) => (
          <span key={i} style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            padding: "0 24px", fontSize: 13, fontWeight: 600,
            color: "rgba(var(--et-ink-rgb),0.55)",
            fontFamily: "'Noto Sans SC', sans-serif",
            whiteSpace: "nowrap",
          }}>
            {plat.iconSrc ? (
              <img
                src={plat.iconSrc}
                width={22}
                height={22}
                style={{ borderRadius: 6, display: "block", objectFit: "cover", flexShrink: 0 }}
                alt={plat.name}
              />
            ) : (
              <span style={{
                width: 22, height: 22, borderRadius: 6,
                background: plat.bg,
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
              }}>
                {plat.mark ? (
                  <span style={{
                    fontSize: plat.markSize ?? 11,
                    fontWeight: 800,
                    color: "#fff",
                    lineHeight: 1,
                    fontFamily: "system-ui, sans-serif",
                  }}>{plat.mark}</span>
                ) : plat.path ? (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="white">
                    <path d={plat.path} />
                  </svg>
                ) : null}
              </span>
            )}
            {plat.name}
            <span style={{ width: 3, height: 3, borderRadius: "50%", background: "rgba(var(--et-accent-rgb),0.4)", display: "inline-block", flexShrink: 0, marginLeft: 16 }} />
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Stats bar (animated counters) ─────────────────────────────────────────────
function StatsBar() {
  const isMobile = useIsMobile();
  const [counts, setCounts] = useState(STATS_DATA.map(() => 0));
  const startedRef = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || startedRef.current) return;
      startedRef.current = true;
      STATS_DATA.forEach((stat, idx) => {
        const duration = 1600;
        const startTime = performance.now();
        const tick = (now: number) => {
          const elapsed = now - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setCounts(prev => {
            const next = [...prev];
            next[idx] = Math.round(stat.target * eased);
            return next;
          });
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{
      background: "rgba(var(--et-ink-rgb),0.03)", borderBottom: "1px solid rgba(var(--et-ink-rgb),0.06)",
      display: "grid",
      gridTemplateColumns: isMobile ? "repeat(2,1fr)" : `repeat(${STATS_DATA.length},auto)`,
      justifyContent: "center", justifyItems: "center",
      columnGap: isMobile ? 16 : 80, rowGap: isMobile ? 18 : 0,
      padding: isMobile ? "26px 20px" : "28px 0",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      {STATS_DATA.map((s, i) => (
        <div key={s.label} style={{ textAlign: "center" }}>
          <div className="shimmer-rgb" style={{ fontSize: isMobile ? 22 : 26, fontWeight: 800, letterSpacing: -0.5 }}>
            {counts[i].toLocaleString()}{s.suffix}
          </div>
          <div style={{ fontSize: isMobile ? 11 : 12, color: "rgba(var(--et-ink-rgb),0.45)", marginTop: 5 }}>{s.label}</div>
        </div>
      ))}
    </div>
  );
}

// ── Content demos ─────────────────────────────────────────────────────────────
function ContentSection() {
  const isMobile = useIsMobile();
  const [active, setActive] = useState("电商内容");
  const demo = CONTENT_DEMOS[active];
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  }, [active]);

  return (
    <section id="features" style={{
      padding: isMobile ? "64px 20px" : "96px 48px", maxWidth: 1100, margin: "0 auto",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <p style={{ fontSize: 12, color: "var(--et-accent-soft)", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>两大核心模块</p>
      <h2 style={{ fontSize: isMobile ? 28 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: isMobile ? "0 0 32px" : "0 0 48px", letterSpacing: -0.5 }}>
        满足全场景AI创作需求
      </h2>

      {/* Tab row */}
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 32 }}>
        {Object.keys(CONTENT_DEMOS).map(tab => (
          <button key={tab} onClick={() => setActive(tab)} style={{
            padding: "9px 24px", borderRadius: 999,
            background: active === tab ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
            border: `1px solid ${active === tab ? "var(--et-accent)" : "rgba(var(--et-ink-rgb),0.1)"}`,
            color: active === tab ? "#fff" : "rgba(var(--et-ink-rgb),0.55)",
            fontSize: 14, fontWeight: active === tab ? 700 : 400,
            cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
          }}>{tab}</button>
        ))}
      </div>

      {/* Section label under tab */}
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.45)", marginBottom: 12 }}>
          {active === "电商内容"
            ? "AI智能生成产品主图、详情页、A+页面、多语言翻译，提升转化率"
            : "AI生产视频工具、营销创意、社媒广告矩阵，多平台适配"}
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
          {demo.tags.map(tag => (
            <span key={tag} style={{
              fontSize: 12, color: "rgba(var(--et-ink-rgb),0.6)",
              background: "rgba(var(--et-accent-rgb),0.1)", border: "1px solid rgba(var(--et-accent-rgb),0.2)",
              borderRadius: 6, padding: "4px 12px",
            }}>{tag}</span>
          ))}
        </div>
      </div>

      {/* Demo media card */}
      <div style={{
        borderRadius: isMobile ? 14 : 20, overflow: "hidden",
        border: "1px solid var(--et-border)",
        background: "var(--et-surface)",
        position: "relative", minHeight: isMobile ? 220 : 400,
      }}>
        {demo.video ? (
          <video
            ref={videoRef}
            key={active}
            autoPlay muted loop playsInline
            style={{ width: "100%", display: "block", maxHeight: isMobile ? 380 : 520, objectFit: "cover" }}
          >
            <source src={demo.video} type="video/mp4" />
          </video>
        ) : (
          <img src={demo.img} alt={active} style={{ width: "100%", display: "block", objectFit: "cover" }} />
        )}
        {/* Bottom overlay with CTA */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "linear-gradient(to top,rgba(6,6,18,0.95) 0%,transparent 100%)",
          padding: isMobile ? "32px 16px 18px" : "40px 32px 28px",
          display: "flex", flexDirection: isMobile ? "column" : "row",
          alignItems: isMobile ? "stretch" : "flex-end",
          justifyContent: "space-between", gap: isMobile ? 12 : 0,
        }}>
          <div style={{ fontSize: isMobile ? 12 : 13, color: "rgba(var(--et-ink-rgb),0.55)" }}>
            {active === "电商内容" ? "输入产品信息，智能生成商品主图" : "输入创意简报，自动生成广告内容"}
          </div>
          <Link href="/login" style={{
            padding: isMobile ? "11px 22px" : "9px 22px",
            background: "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))",
            borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none",
            textAlign: "center",
          }}>去创作</Link>
        </div>
      </div>
    </section>
  );
}

// ── AI Tools section ──────────────────────────────────────────────────────────
function ToolsSection() {
  const isMobile = useIsMobile();
  const [active, setActive] = useState("智能延展");
  const demoSrc = TOOL_DEMOS[active] ?? Object.values(TOOL_DEMOS)[0];

  return (
    <section id="tools" style={{
      padding: isMobile ? "64px 20px" : "96px 48px",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FF6EC7", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>AI工具</p>
        <h2 style={{ fontSize: isMobile ? 28 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: "0 0 8px", letterSpacing: -0.5 }}>
          专业 AI <span style={{ background: "linear-gradient(90deg,var(--et-accent),#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>创作工具</span>
        </h2>
        <p style={{ textAlign: "center", color: "rgba(var(--et-ink-rgb),0.45)", fontSize: isMobile ? 13 : 15, marginBottom: isMobile ? 28 : 40 }}>
          适配小红书、淘宝、Shopee等电商平台
        </p>

        {/* Tool tab strip */}
        <div style={{ display: "flex", justifyContent: "center", gap: 6, flexWrap: "wrap", marginBottom: 36 }}>
          {AI_TOOLS.map(tool => {
            const isCS = COMING_SOON_TOOLS.has(tool);
            return (
              <button key={tool} onClick={() => setActive(tool)} style={{
                padding: "8px 18px", borderRadius: 999, position: "relative",
                background: active === tool ? "rgba(var(--et-accent-rgb),0.2)" : "rgba(var(--et-ink-rgb),0.04)",
                border: `1px solid ${active === tool ? "var(--et-accent)" : "rgba(var(--et-ink-rgb),0.08)"}`,
                color: active === tool ? "#fff" : "rgba(var(--et-ink-rgb),0.5)",
                fontSize: 13, fontWeight: active === tool ? 600 : 400,
                cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
                opacity: isCS ? 0.7 : 1,
              }}>
                {tool}
                {isCS && (
                  <span style={{
                    position: "absolute", top: -6, right: -4,
                    background: "rgba(var(--et-accent-rgb),0.9)",
                    color: "#fff", fontSize: 9, fontWeight: 700,
                    padding: "1px 5px", borderRadius: 999,
                    letterSpacing: 0.3,
                  }}>即将上线</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Demo preview */}
        <div style={{
          borderRadius: 20, overflow: "hidden",
          border: "1px solid var(--et-border)",
          background: "var(--et-surface)",
          minHeight: 320,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          {COMING_SOON_TOOLS.has(active) ? (
            <div style={{ textAlign: "center", padding: "64px 32px" }}>
              <div style={{
                width: 72, height: 72, borderRadius: "50%",
                background: "rgba(var(--et-accent-rgb),0.12)",
                border: "1px solid rgba(var(--et-accent-rgb),0.3)",
                display: "flex", alignItems: "center", justifyContent: "center",
                margin: "0 auto 20px",
              }}>
                <svg width="32" height="32" fill="none" stroke="#8f7cff" strokeWidth="1.5" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <p style={{ fontSize: 18, fontWeight: 700, color: "var(--et-text)", marginBottom: 8, fontFamily: "'Noto Sans SC', sans-serif" }}>
                {active} — 即将上线
              </p>
              <p style={{ fontSize: 13, color: "rgba(var(--et-ink-rgb),0.35)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                该功能正在紧张开发中，敬请期待
              </p>
            </div>
          ) : demoSrc ? (
            <img
              key={demoSrc}
              src={demoSrc}
              alt={active}
              loading="lazy"
              decoding="async"
              style={{ width: "100%", display: "block", maxHeight: 560, objectFit: "contain", background: "var(--et-surface)" }}
            />
          ) : (
            <div style={{ textAlign: "center", padding: "64px 32px" }}>
              <div style={{
                width: 72, height: 72, borderRadius: "50%",
                background: "rgba(var(--et-ink-rgb),0.04)",
                display: "flex", alignItems: "center", justifyContent: "center",
                margin: "0 auto 20px",
              }}>
                <svg width="32" height="32" fill="none" stroke="rgba(var(--et-ink-rgb),0.2)" strokeWidth="1.5" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
              <p style={{ fontSize: 14, color: "rgba(var(--et-ink-rgb),0.25)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                示例图片即将添加
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ── Gallery ───────────────────────────────────────────────────────────────────
function GallerySection() {
  const isMobile = useIsMobile();
  const [category, setCategory] = useState("饰品配件");
  return (
    <section style={{
      padding: isMobile ? "64px 20px" : "96px 48px",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FFD700", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>案例</p>
        <h2 style={{ fontSize: isMobile ? 26 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: "0 0 4px", letterSpacing: -0.5 }}>
          AI全链路赋能
        </h2>
        <h3 style={{ fontSize: isMobile ? 26 : 40, fontWeight: 700, textAlign: "center", margin: isMobile ? "0 0 24px" : "0 0 36px", letterSpacing: -0.5,
          background: "linear-gradient(90deg,var(--et-accent),#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
        }}>生成专业级商品内容</h3>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: isMobile ? 24 : 36, flexWrap: "wrap" }}>
          <input
            readOnly value={`生成${category}的详情页`}
            style={{
              padding: "10px 20px", borderRadius: 10, border: "1px solid var(--et-border)",
              background: "var(--et-surface-3)", color: "var(--et-text)", fontSize: 13,
              fontFamily: "'Noto Sans SC', sans-serif", outline: "none",
              width: isMobile ? "100%" : 220, maxWidth: isMobile ? 320 : undefined,
            }}
          />
          <button
            onClick={() => {}}
            style={{
              padding: "10px 18px", borderRadius: 10, border: "1px solid rgba(var(--et-accent-rgb),0.4)",
              background: "transparent", color: "var(--et-accent-soft)", fontSize: 13,
              cursor: "pointer", fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >+ 更换类目</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: isMobile ? 14 : 16, alignItems: "start" }}>
          {GALLERY_IMGS.map((src, i) => (
            <div key={i} style={{
              borderRadius: 16, overflow: "hidden",
              border: "1px solid rgba(var(--et-accent-rgb),0.18)",
              boxShadow: "0 0 32px rgba(var(--et-accent-rgb),0.08), 0 8px 32px rgba(0,0,0,0.5)",
              background: "var(--et-bg)",
            }}>
              <img src={src} alt={`案例${i+1}`} loading="lazy" decoding="async" style={{ width: "100%", display: "block" }} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Tech section ──────────────────────────────────────────────────────────────
function TechSection() {
  const isMobile = useIsMobile();
  return (
    <section style={{
      padding: isMobile ? "64px 20px" : "96px 48px",
      background: "var(--et-surface)",
      borderTop: "1px solid var(--et-border)",
      borderBottom: "1px solid var(--et-border)",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", gap: isMobile ? 40 : 80, alignItems: "center", flexDirection: isMobile ? "column" : "row" }}>
        {/* Left: text */}
        <div style={{ flex: 1, width: isMobile ? "100%" : undefined }}>
          <p style={{ fontSize: 12, color: "var(--et-accent-soft)", fontWeight: 700, letterSpacing: 3, marginBottom: 12, textAlign: isMobile ? "center" : "left" }}>核心技术</p>
          <h2 style={{ fontSize: isMobile ? 24 : 36, fontWeight: 700, color: "var(--et-text)", lineHeight: 1.25, margin: "0 0 28px", textAlign: isMobile ? "center" : "left", letterSpacing: -0.3 }}>
            基于GPT Image 2<br/>垂直行业模型<br/>
            <span style={{ background: "linear-gradient(90deg,var(--et-accent),#FF6EC7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
              深度理解商品卖点逻辑
            </span>
          </h2>

          {[
            { title: "顶级模型（精准可控生成）", desc: "GPT Image 2 + Veo3 双引擎，确保产品主体一致性，强大的画面控制，生成即卖货" },
            { title: "专业知识体系（垂直电商飞轮）", desc: "内置多平台视觉规则，模型不仅懂画面，更懂「卖货逻辑」" },
            { title: "实时热点RAG（高转化）", desc: "AI搜索Amazon/TikTok实时数据，生成内容自动命中当季热搜关键词" },
          ].map((item, i) => (
            <div key={i} style={{ display: "flex", gap: 16, marginBottom: 24 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8, background: "rgba(var(--et-accent-rgb),0.2)",
                border: "1px solid rgba(var(--et-accent-rgb),0.3)", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 13, color: "var(--et-accent-soft)", fontWeight: 700,
              }}>{i+1}</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", marginBottom: 4 }}>{item.title}</div>
                <div style={{ fontSize: 13, color: "var(--et-text-subtle)", lineHeight: 1.6 }}>{item.desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Right: model diagram */}
        <div style={{ width: isMobile ? "100%" : 360, flexShrink: 0, display: isMobile ? "flex" : "block", justifyContent: "center" }}>
          <div style={{
            position: "relative", width: 320, height: 320, margin: "0 auto",
          }}>
            {/* Center circle */}
            <div style={{
              position: "absolute", top: "50%", left: "50%",
              transform: "translate(-50%,-50%)",
              width: 110, height: 110, borderRadius: "50%",
              background: "var(--et-surface-2)",
              border: "2px solid rgba(var(--et-accent-rgb),0.6)",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              boxShadow: "0 0 40px rgba(var(--et-accent-rgb),0.3)",
              zIndex: 2,
            }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "var(--et-text)" }}>GPT</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "var(--et-accent-soft)" }}>IMAGE 2</div>
            </div>
            {/* Orbit ring */}
            <div style={{
              position: "absolute", top: "50%", left: "50%",
              transform: "translate(-50%,-50%)",
              width: 280, height: 280, borderRadius: "50%",
              border: "1px solid rgba(var(--et-accent-rgb),0.15)",
            }} />
            {/* Satellite nodes */}
            {[
              { label: "LORA微调", angle: 320 },
              { label: "ControlNet", angle: 200 },
              { label: "NLP引擎", angle: 60 },
              { label: "电商知识库", angle: 130 },
            ].map(node => {
              const rad = (node.angle * Math.PI) / 180;
              const r = 130;
              const x = 160 + r * Math.cos(rad) - 48;
              const y = 160 + r * Math.sin(rad) - 16;
              return (
                <div key={node.label} style={{
                  position: "absolute", left: x, top: y,
                  background: "rgba(var(--et-accent-rgb),0.15)", border: "1px solid rgba(var(--et-accent-rgb),0.3)",
                  borderRadius: 8, padding: "5px 12px",
                  fontSize: 12, color: "var(--et-accent-soft)", fontWeight: 600, whiteSpace: "nowrap",
                }}>{node.label}</div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Advantages (glassmorphism cards) ──────────────────────────────────────────
function AdvantagesSection() {
  const isMobile = useIsMobile();
  return (
    <section style={{ padding: isMobile ? "64px 20px" : "96px 48px", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <style>{`
        @keyframes glowPulse {
          0%, 100% { box-shadow: 0 0 20px rgba(var(--et-accent-rgb),0.15), inset 0 0 20px rgba(var(--et-accent-rgb),0.03); }
          50% { box-shadow: 0 0 32px rgba(var(--et-accent-rgb),0.3), inset 0 0 24px rgba(var(--et-accent-rgb),0.06); }
        }
        .glass-card {
          background: var(--et-surface);
          border: 1px solid var(--et-border);
          border-radius: 14px;
          padding: 24px 18px;
          text-align: center;
          transition: border-color 0.25s, transform 0.25s, box-shadow 0.25s;
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          cursor: default;
        }
        .glass-card:hover {
          border-color: rgba(var(--et-accent-rgb),0.55);
          transform: translateY(-3px);
          animation: glowPulse 2s ease-in-out infinite;
        }
      `}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#00D4AA", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>核心优势</p>
        <h2 style={{ fontSize: isMobile ? 28 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: "0 0 8px", letterSpacing: -0.5 }}>10W+ 用户</h2>
        <p style={{ textAlign: "center", color: "rgba(var(--et-ink-rgb),0.45)", fontSize: isMobile ? 13 : 15, marginBottom: isMobile ? 32 : 48 }}>
          使用 ENGINTEL 来提升店铺转化率
        </p>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(5,1fr)", gap: isMobile ? 12 : 16 }}>
          {ADVANTAGES.map((a, i) => (
            <div key={i} className="glass-card">
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--et-text)", marginBottom: 6 }}>{a.title}</div>
              <div style={{ fontSize: 12, color: "var(--et-text-subtle)", lineHeight: 1.5 }}>{a.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Reviews ───────────────────────────────────────────────────────────────────
function ReviewsSection() {
  const isMobile = useIsMobile();
  return (
    <section style={{
      padding: isMobile ? "56px 20px" : "80px 48px",
      background: "var(--et-surface)",
      borderTop: "1px solid var(--et-border)",
      fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: isMobile ? 14 : 20 }}>
        {REVIEWS.map((r, i) => (
          <div key={i} style={{
            background: "var(--et-surface-2)", border: "1px solid var(--et-border)",
            borderRadius: 16, padding: isMobile ? "22px 18px" : "28px 24px",
          }}>
            <p style={{ fontSize: 14, color: "var(--et-text-muted)", lineHeight: 1.7, margin: "0 0 16px" }}>
              &ldquo;{r.text}&rdquo;
            </p>
            <div style={{ fontSize: 13, color: "var(--et-accent-soft)", fontWeight: 600 }}>{r.author}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Video demo section ────────────────────────────────────────────────────────
const VIDEO_SRC = "https://engintel-assets.oss-cn-beijing.aliyuncs.com/demo-video.mp4";

function VideoSection() {
  const isMobile = useIsMobile();
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  function handlePlay() {
    if (VIDEO_SRC && videoRef.current) {
      videoRef.current.play();
      setPlaying(true);
    }
  }

  return (
    <section style={{
      padding: isMobile ? "64px 20px" : "96px 48px",
      fontFamily: "'Noto Sans SC', sans-serif",
      borderTop: "1px solid rgba(var(--et-ink-rgb),0.05)",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "var(--et-accent-soft)", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>用户实测</p>
        <h2 style={{ fontSize: isMobile ? 26 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: "0 0 8px", letterSpacing: -0.5 }}>看看真实卖家如何用它</h2>
        <p style={{ textAlign: "center", color: "rgba(var(--et-ink-rgb),0.4)", fontSize: isMobile ? 13 : 15, marginBottom: isMobile ? 32 : 52 }}>
          从描述产品到生成专业图片，全程不到 30 秒
        </p>

        {/* Video player */}
        <div style={{ position: "relative", maxWidth: 820, margin: isMobile ? "0 auto 32px" : "0 auto 52px", borderRadius: isMobile ? 14 : 20, overflow: "hidden", boxShadow: "0 0 80px rgba(var(--et-accent-rgb),0.2), 0 24px 60px rgba(0,0,0,0.7)", border: "1px solid rgba(var(--et-accent-rgb),0.2)" }}>
          {VIDEO_SRC ? (
            <>
              <video
                ref={videoRef}
                src={VIDEO_SRC}
                style={{ width: "100%", display: "block", background: "var(--et-surface)" }}
                controls={playing}
                playsInline
                muted
                preload="none"
                onPause={() => setPlaying(false)}
              />
              {!playing && (
                <div
                  onClick={handlePlay}
                  style={{
                    position: "absolute", inset: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    background: "rgba(6,6,18,0.55)", cursor: "pointer",
                  }}
                >
                  <div style={{
                    width: 72, height: 72, borderRadius: "50%",
                    background: "rgba(var(--et-accent-rgb),0.9)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    boxShadow: "0 0 32px rgba(var(--et-accent-rgb),0.6)",
                    transition: "transform 0.15s",
                  }}>
                    <svg width="28" height="28" fill="#fff" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Placeholder — swap out once you have a video URL */
            <div style={{
              width: "100%", aspectRatio: "16/9",
              background: "var(--et-surface)",
              display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center", gap: 20,
            }}>
              {/* Simulated screen content */}
              <div style={{
                width: "78%", height: "62%",
                background: "rgba(var(--et-accent-rgb),0.06)",
                border: "1px solid rgba(var(--et-accent-rgb),0.18)",
                borderRadius: 12,
                display: "flex", alignItems: "center", justifyContent: "center",
                position: "relative", overflow: "hidden",
              }}>
                {/* Fake image grid */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8, padding: 16, width: "60%" }}>
                  {[0,1,2,3].map(i => (
                    <div key={i} style={{
                      aspectRatio: "1", borderRadius: 8,
                      background: `linear-gradient(135deg, rgba(var(--et-accent-rgb),${0.12 + i*0.04}), rgba(var(--et-accent-rgb),${0.08 + i*0.03}))`,
                      border: "1px solid rgba(var(--et-accent-rgb),0.15)",
                    }} />
                  ))}
                </div>
                {/* Fake typing indicator */}
                <div style={{
                  position: "absolute", bottom: 16, left: 16,
                  background: "rgba(var(--et-accent-rgb),0.15)", border: "1px solid rgba(var(--et-accent-rgb),0.3)",
                  borderRadius: 8, padding: "6px 14px",
                  fontSize: 11, color: "var(--et-accent-soft)",
                }}>AI 生成中... ✦</div>
              </div>
              {/* Play button overlay */}
              <div style={{
                position: "absolute",
                width: 72, height: 72, borderRadius: "50%",
                background: "rgba(var(--et-accent-rgb),0.85)",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: "0 0 32px rgba(var(--et-accent-rgb),0.5)",
                cursor: "default", opacity: 0.6,
              }}>
                <svg width="28" height="28" fill="#fff" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3" /></svg>
              </div>
              <p style={{ position: "absolute", bottom: 20, fontSize: 12, color: "rgba(var(--et-ink-rgb),0.25)", fontFamily: "'Noto Sans SC', sans-serif" }}>
                用户实测视频即将上线
              </p>
            </div>
          )}
        </div>

        {/* Stats row below video */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: isMobile ? 12 : 20, maxWidth: 680, margin: "0 auto" }}>
          {[
            { num: "< 30秒", label: "从描述到成图" },
            { num: "35%+", label: "平均转化率提升" },
            { num: "98%", label: "用户满意度" },
          ].map((s, i) => (
            <div key={i} style={{
              textAlign: "center",
              background: "var(--et-surface)",
              border: "1px solid var(--et-border)",
              borderRadius: 14, padding: isMobile ? "18px 16px" : "24px 16px",
            }}>
              <div style={{ fontSize: isMobile ? 24 : 32, fontWeight: 800, color: "var(--et-accent-soft)", marginBottom: 4 }}>{s.num}</div>
              <div style={{ fontSize: 13, color: "var(--et-text-subtle)" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Pricing section (for scroll-to from nav) ──────────────────────────────────
const PLANS = [
  { id:"basic", name:"基础版", badge:"7.9折", price:1980, originalPrice:2500, accentColor:"var(--et-accent-soft)", popular:false,
    features:["获得 25,000 算力","可生成约 2,500 张图片","团队 5 个席位","5 个品牌模型","同时进行 3 个任务","GPT Image 2 图片生成","套餐到期算力封存，续费继续使用"] },
  { id:"pro", name:"专业版", badge:"最受欢迎", price:4980, originalPrice:6550, accentColor:"var(--et-accent)", popular:true,
    features:["获得 65,500 算力","可生成约 6,550 张图片","团队 20 个席位","15 个品牌模型","同时进行 8 个任务","GPT Image 2 + Veo3 视频生成","套餐到期算力封存，续费继续使用"] },
  { id:"enterprise", name:"旗舰版", badge:"6.9折", price:9980, originalPrice:14460, accentColor:"#FF6EC7", popular:false,
    features:["获得 144,600 算力","可生成约 14,460 张图片","团队 50 个席位","30 个品牌模型","同时进行 20 个任务","全模型支持 + 优先队列","套餐到期算力封存，续费继续使用"] },
];

function PricingSection({ innerRef }: { innerRef?: React.RefObject<HTMLElement | null> }) {
  const isMobile = useIsMobile();
  return (
    <section ref={innerRef} id="pricing" style={{ padding: isMobile ? "64px 20px" : "96px 48px", fontFamily: "'Noto Sans SC', sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <p style={{ fontSize: 12, color: "#FFD700", fontWeight: 700, letterSpacing: 3, textAlign: "center", marginBottom: 12 }}>版本定价</p>
        <h2 style={{ fontSize: isMobile ? 28 : 40, fontWeight: 700, color: "var(--et-text)", textAlign: "center", margin: "0 0 8px", letterSpacing: -0.5 }}>灵活的VIP会员套餐</h2>
        <p style={{ textAlign: "center", color: "var(--et-text-subtle)", fontSize: isMobile ? 13 : 15, marginBottom: isMobile ? 32 : 52 }}>满足个人与团队需求，套餐到期算力封存，续费可继续使用</p>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: isMobile ? 14 : 20 }}>
          {PLANS.map(plan => (
            <div key={plan.id} style={{
              background: plan.popular ? "linear-gradient(135deg,rgba(var(--et-accent-rgb),0.15),rgba(var(--et-accent-rgb),0.05))" : "var(--et-surface-2)",
              border: `1px solid ${plan.popular ? "rgba(var(--et-accent-rgb),0.5)" : "var(--et-border)"}`,
              borderRadius: 20, padding: isMobile ? "26px 22px" : "32px 28px", display: "flex", flexDirection: "column",
            }}>
              <span style={{
                display:"inline-block", background: plan.popular ? "var(--et-accent)" : "var(--et-surface-3)",
                color: plan.popular ? "#fff" : "var(--et-text-subtle)",
                fontSize:11, fontWeight:700, borderRadius:6, padding:"3px 10px", marginBottom:16, alignSelf:"flex-start",
              }}>{plan.badge}</span>
              <h3 style={{ fontSize:20, fontWeight:800, color:"var(--et-text)", margin:"0 0 12px" }}>{plan.name}</h3>
              <div style={{ display:"flex", alignItems:"baseline", gap:4, marginBottom:4 }}>
                <span style={{ fontSize:13, color:"var(--et-text-subtle)" }}>¥</span>
                <span style={{ fontSize:40, fontWeight:800, lineHeight:1, color:"var(--et-text)" }}>{plan.price.toLocaleString()}</span>
                <span style={{ fontSize:13, color:"var(--et-text-faint)" }}>/年</span>
              </div>
              <p style={{ fontSize:12, color:"var(--et-text-faint)", textDecoration:"line-through", margin:"0 0 16px" }}>¥{plan.originalPrice.toLocaleString()} /年</p>
              <div style={{ height:1, background:"var(--et-border)", margin:"0 0 16px" }} />
              <ul style={{ listStyle:"none", padding:0, margin:"0 0 24px", display:"flex", flexDirection:"column", gap:9, flex:1 }}>
                {plan.features.map((f,i) => (
                  <li key={i} style={{ display:"flex", alignItems:"flex-start", gap:9, fontSize:13, color:"var(--et-text-muted)" }}>
                    <span style={{ color:plan.accentColor, flexShrink:0 }}>✓</span>{f}
                  </li>
                ))}
              </ul>
              <Link href={`/login?redirect=/pricing&plan=${plan.id}`} style={{
                display:"block", width:"100%", padding:"13px", borderRadius:10, boxSizing:"border-box",
                border: plan.popular ? "none" : "1px solid rgba(var(--et-accent-rgb),0.35)",
                background: plan.popular ? "linear-gradient(135deg,var(--et-accent),var(--et-accent-soft))" : "transparent",
                color:"#fff", fontSize:14, fontWeight:700, cursor:"pointer",
                textDecoration:"none", textAlign:"center", fontFamily:"'Noto Sans SC', sans-serif",
              }}>订阅 {plan.name}</Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────
function Footer() {
  const isMobile = useIsMobile();
  return (
    <footer style={{
      borderTop: "1px solid var(--et-border)",
      padding: isMobile ? "32px 20px" : "40px 48px", fontFamily: "'Noto Sans SC', sans-serif",
    }}>
      <div style={{
        maxWidth: 1100, margin: "0 auto",
        display: "flex", alignItems: "center",
        justifyContent: isMobile ? "center" : "space-between",
        flexDirection: isMobile ? "column" : "row",
        gap: isMobile ? 16 : 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <LogoMark size={28} />
          <LogoWordmark fontSize={14} color="var(--et-text)" letterSpacing={1.4} />
        </div>
        <div style={{ display: "flex", gap: isMobile ? 18 : 24 }}>
          {["隐私政策","服务条款","帮助中心"].map(l => (
            <a key={l} href="#" style={{ fontSize: 13, color: "var(--et-text-faint)", textDecoration: "none" }}>{l}</a>
          ))}
        </div>
        <p style={{ fontSize: isMobile ? 12 : 13, color: "var(--et-text-faint)", margin: 0 }}>© 2025 ENGINTEL. 保留所有权利。</p>
      </div>
    </footer>
  );
}

// ── Root export ───────────────────────────────────────────────────────────────
export default function LandingPage() {
  const pricingRef = useRef<HTMLElement | null>(null);

  return (
    <div style={{ background: "transparent", minHeight: "100vh", width: "100%", color: "var(--et-text)" }}>
      <NavBar onPricingClick={() => pricingRef.current?.scrollIntoView({ behavior: "smooth" })} />
      <HeroSection />
      <MarqueeSection />
      <StatsBar />
      <ContentSection />
      <ToolsSection />
      <GallerySection />
      <TechSection />
      <AdvantagesSection />
      <ReviewsSection />
      <VideoSection />
      <PricingSection innerRef={pricingRef} />
      <Footer />
    </div>
  );
}
