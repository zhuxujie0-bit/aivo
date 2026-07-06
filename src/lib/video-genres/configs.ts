// ── 视频题材配置 ────────────────────────────────────────────────────────────────
// 已验证(2026-06-26):电商种草(海参)、品牌宣传片(宁波大酒店)各跑过 best-of-4+评优。
// 加题材 = 加一份配置;改规则 = 改这里(或先改 电商平台SOP/视频生成SOP/<题材>/ 再同步过来)。

import {
  type VideoGenre, type ScreenwriterCtx,
  CAMERA_METHODOLOGY, REALISM_RULE, COMPLIANCE_RULE, CHARS_PER_SECOND, pacingNote, presenterDirective,
} from "./_shared";
import { normalizeOutputLang, promptLangLabel } from "@/lib/lang";
// 酒店/空间宣传片的「专业商业导演」知识:客旅动线 + 每类空间的卖点与画面风格。
import { HOSPITALITY_SCENE_ORDER, SCENE_TYPE_DEFINITIONS } from "@/lib/hospitality/hospitality-playbook";
// 视频知识库蒸馏:爆款 few-shot 范例 + 开场钩子库(注进编剧 prompt,类比图片侧 PLATFORM_EXAMPLES)。
import { renderFewshotBlock, renderHooksBlock } from "./video-knowledge";

// 拼一段「素材/外观」上下文(供编剧锚定真实主体)。
function subjectBlock(ctx: ScreenwriterCtx): string {
  const parts = [`主体:${ctx.subject}`];
  if (ctx.appearance?.trim()) parts.push(`真实外观/素材:${ctx.appearance.trim()}`);
  if (ctx.sellingPoints?.length) parts.push(`客观卖点(只用真实事实):${ctx.sellingPoints.join("、")}`);
  if (ctx.assetLabels?.length) parts.push(`可用真实素材空间(每个尽量配一镜):${ctx.assetLabels.join("、")}`);
  if (ctx.platform) parts.push(`平台:${ctx.platform}`);
  return parts.join("\n");
}

function storyboardLanguageRule(ctx: ScreenwriterCtx): string {
  const normalized = normalizeOutputLang(ctx.language) ?? "中文";
  const label = promptLangLabel(normalized);
  return (
    `【输出语言铁律】本次分镜的输出语言固定为 ${label}。` +
    `hook、tone、scene、camera、dialogue、caption、firstFramePrompt、anchorHint 等所有 JSON 字段值都必须严格使用 ${label}。` +
    `除非所选语言本身就是 English，否则严禁输出英文句子、英文标题、英文运镜词、英文旁白，也不要中英混写。`
  );
}

// ── 电商种草 ────────────────────────────────────────────────────────────────────
const ecomSeeding: VideoGenre = {
  id: "电商种草",
  aliases: ["电商种草", "种草", "带货", "产品视频", "卖货", "电商视频", "短视频带货"],
  label: "电商种草短视频",
  groundingMode: "product",
  defaultDurationS: 20,
  shotRange: [4, 6],
  angles: [
    { name: "痛点共鸣开场", brief: "以真实痛点/顾虑开场,再用产品化解" },
    { name: "产品高光沉浸", brief: "以产品最震撼的高光镜头开场,纯沉浸质感种草" },
    { name: "真人场景种草", brief: "真人在生活场景里自然使用/品尝,口播式种草" },
    { name: "测评对比信任", brief: "测评/对比口吻,用看得见的差异建立信任(只对比市面普通款)" },
  ],
  judgeDimensions: ["钩子", "叙事", "产品", "运镜", "台词", "合规", "平台"],
  buildScreenwriterPrompt(ctx, angle) {
    const ang = angle ? `本次创意角度:【${angle.name}】——${angle.brief}。请围绕它设计,与其它角度明显不同。\n` : "";
    return (
      `你是资深电商短视频【导演+编剧】,为产品做种草短视频【分镜脚本】,对标即梦/可灵的多镜头导演流程。\n${ang}` +
      `${subjectBlock(ctx)}\n` +
      `${storyboardLanguageRule(ctx)}\n` +
      `${presenterDirective(ctx.presenter ?? "product", ctx)}` +
      `【结构】总时长${ctx.durationS}秒,拆约${ctx.targetShots ?? `${this.shotRange[0]}-${this.shotRange[1]}`}镜(每镜2-6秒,镜头数×每镜时长≈总时长,镜数越多每镜越短)。第1镜=强钩子(2秒内),末镜=CTA/品牌收口,中间起承转合。\n` +
      `${CAMERA_METHODOLOGY} ${pacingNote(ctx.durationS, ctx.language)} caption简短;${REALISM_RULE} ${COMPLIANCE_RULE}\n` +
      `【产品锁定】全程真实产品「${ctx.subject}」,以真实外观为准,绝不画成该品类刻板印象。${ctx.presenter && ctx.presenter !== "product" ? "有真人出镜时,产品仍是核心、真实外观锁定,真人自然展示/使用它。" : "每镜firstFramePrompt=首帧图提示(产品为绝对主体、还原真实外观、电商质感、贴合平台)。"}\n` +
      renderFewshotBlock(this.id) +
      renderHooksBlock(this.id) +
      `只输出JSON(各字段值要短):{"hook":"≤20字","tone":"≤24字","shots":[{"durationS":数,"camera":"≤14字","scene":"≤34字","dialogue":"旁白≤14字,无则空","caption":"≤10字,无则空","firstFramePrompt":"≤60字","anchorHint":"该镜适合的产品角度/状态"}]}`
    );
  },
};

// ── 品牌宣传片 ──────────────────────────────────────────────────────────────────
const brandFilm: VideoGenre = {
  id: "品牌宣传片",
  aliases: ["品牌宣传片", "宣传片", "品牌片", "形象片", "企业宣传片", "酒店宣传片", "城市宣传片", "招商片"],
  label: "品牌形象宣传片",
  groundingMode: "venue",
  defaultDurationS: 45,
  shotRange: [6, 12],
  angles: [
    { name: "大气地标开场", brief: "以航拍/地标/环境空镜大气开场,奠定高端基调" },
    { name: "体验沉浸", brief: "以一位主角/宾客的视角串联各核心空间,沉浸式体验流" },
    { name: "核心场景盛景", brief: "以最具代表性的场景与匠心细节为主线,展现实力与待客之道" },
    { name: "人文情感", brief: "以服务细节与人文温度讲情感,'宾至如归/匠心'类情绪片" },
  ],
  judgeDimensions: ["气势", "调性", "情感", "镜头", "旁白", "可执行", "格调"],
  buildScreenwriterPrompt(ctx, angle) {
    const ang = angle ? `本片创意主线:【${angle.name}】——${angle.brief}。请围绕它设计,与其它版本明显不同。\n` : "";
    const assetNote = ctx.assetLabels?.length
      ? `请尽量让每个【可用真实素材空间】都出现在一个镜头里(素材驱动排镜),顺序排成大气开场→空间品质→人文情感→品牌收口的弧线。\n`
      : "";
    return (
      `你是资深品牌宣传片【导演+编剧】,为「${ctx.subject}」创作高端【${this.label}】(品牌形象片,非带货、不喊"下单/购买",用电影级镜头语言传达品质、格调与情感)。\n${ang}` +
      `${subjectBlock(ctx)}\n${assetNote}` +
      `${storyboardLanguageRule(ctx)}\n` +
      `${presenterDirective(ctx.presenter ?? "product", ctx)}` +
      `【结构】总时长${ctx.durationS}秒,拆约${ctx.targetShots ?? `${this.shotRange[0]}-${this.shotRange[1]}`}镜(每镜3-6秒,镜头数×每镜时长≈总时长)。大气开场(地标/环境空镜)→空间与品质展示→服务与人文温度→情感升华→品牌收口(名/slogan/定格)。\n` +
      `${CAMERA_METHODOLOGY} ${pacingNote(ctx.durationS, ctx.language)} 旁白为品牌文案调性(凝练有格调、可少可无、主动留白);caption一句品牌短句或空;${REALISM_RULE} ${COMPLIANCE_RULE}\n` +
      `【画面锁定】主体始终是「${ctx.subject}」的真实空间与体验(有上传素材就锚定它,绝不改成另一家/另一处)。每镜firstFramePrompt=电影级"升级"该真实空间的意图(打光/构图/氛围/画质,不改变空间本身)。\n` +
      renderFewshotBlock(this.id) +
      renderHooksBlock(this.id) +
      `只输出JSON(各字段值要短):{"hook":"≤24字","tone":"≤24字","shots":[{"durationS":数,"camera":"≤14字","scene":"≤34字","dialogue":"旁白≤16字,无则空","caption":"≤10字,无则空","firstFramePrompt":"≤60字","anchorHint":"该镜锚定的空间/素材标签"}]}`
    );
  },
};

// ── 数字人宣传片 ────────────────────────────────────────────────────────────────
// 主播(数字人/真人)穿插口播 + 空间空镜 b-roll 的交替结构宣传片(酒店/场所最适用)。
// 结构:host(开场)→ 1-2 space → host → … → host(收口);首末镜必为 host。
// host 镜:kind:"host",dialogue=口播台词(图生视频时驱动口型),无 anchorHint。
// space 镜:kind:"space",dialogue 留空(静音 b-roll),anchorHint=某个上传素材标签,运镜=电影级。
const digitalHostFilm: VideoGenre = {
  id: "数字人宣传片",
  aliases: ["数字人宣传片", "主持人宣传片", "数字人讲解片"],
  label: "数字人主播宣传片",
  groundingMode: "venue",
  defaultDurationS: 45,
  shotRange: [6, 12],
  angles: [
    { name: "主播开场导览", brief: "主播开场欢迎、点题,再逐个空间导览串讲,专业亲和" },
    { name: "宾客体验串讲", brief: "主播以一位宾客的体验视角串讲各空间,代入沉浸" },
    { name: "核心卖点讲解", brief: "主播聚焦最具代表性的空间与匠心细节,条理清晰地讲价值" },
    { name: "人文温度叙事", brief: "主播以服务细节与人文温度讲情感,'宾至如归/匠心'类基调" },
  ],
  judgeDimensions: ["主播", "结构", "调性", "镜头", "口播", "可执行", "格调"],
  buildScreenwriterPrompt(ctx, angle) {
    const ang = angle ? `本片创意主线:【${angle.name}】——${angle.brief}。请围绕它设计,与其它版本明显不同。\n` : "";
    const assetNote = ctx.assetLabels?.length
      ? `请尽量让每个【可用真实素材空间】都至少出现在一个 space 空镜里(素材驱动排镜,每个 anchorHint 必须精确等于其中一个标签)。\n`
      : "";
    // 专业商业导演知识:客旅动线(空镜推进顺序)+ 每类空间的卖点与画面风格(来自 hospitality playbook)。
    const journey = HOSPITALITY_SCENE_ORDER.map((s) => s.label).join(" → ");
    const sceneGuide = Object.entries(SCENE_TYPE_DEFINITIONS)
      .map(([k, d]) => `· ${k}:卖点=${d.sellingPoint} 画面=${d.videoPromptStyle}`)
      .join("\n");
    return (
      `你是资深【商业宣传片导演 + 编剧 + 营销策略师】,为「${ctx.subject}」创作一支由数字人主播串讲的高端【${this.label}】(品牌形象口播片,非带货、不喊"下单/购买")。\n${ang}` +
      `${subjectBlock(ctx)}\n${assetNote}` +
      `${storyboardLanguageRule(ctx)}\n` +
      `${presenterDirective(ctx.presenter ?? "digital-host", ctx)}` +
      `【核心原则·讲价值,不要看图说话】每一镜都要回答「观众看到什么 + 为什么重要 + 证明什么卖点」。口播解释价值,不要罗列物件。\n` +
      `  反例:"这是大堂。"  正例:"开阔的大堂,是宾客抵达的第一印象——从踏入那一刻就被尊贵感包裹。"\n` +
      `【两条轨道·严格分离】① firstFramePrompt/camera = 只写画面(场景/构图/运镜/光影/氛围),不含任何台词;② dialogue = 只写要说的话(解释卖点),不含运镜/光影术语。两轨绝不混写。\n` +
      `【客旅动线】space 空镜请沿专业顺序推进、不要乱跳:${journey}(按可用素材取舍,顺序要合理;并说清「为什么下一处值得看」)。\n` +
      `【画面/卖点风格参考——仅用于指导"卖点怎么提、画面怎么拍",下面的英文场景名【绝不可】作为 anchorHint 写进输出】\n${sceneGuide}\n` +
      `【结构·交替】总时长${ctx.durationS}秒,拆约${ctx.targetShots ?? `${this.shotRange[0]}-${this.shotRange[1]}`}镜(每镜3-6秒)。必须【交替排镜】:host(开场点题)→ 1-2 个 space 空镜 → host(承接讲解)→ 1-2 个 space → …… → host(收口+邀请)。【第1镜与最末镜必须 kind:"host"】。\n` +
      `【host 镜(主播口播·Track B)】kind:"host";dialogue=讲价值的口播(口语、专业亲和、有钩子,每镜字数 ≤ 镜头秒数 × ${CHARS_PER_SECOND},偏慢留白);不要 anchorHint;firstFramePrompt=数字人主播出镜画面。\n` +
      `【space 镜(空镜 b-roll·静音·Track A)】kind:"space";dialogue 必须留空("");【anchorHint 必须【精确等于】用户提供的空间标签之一${ctx.assetLabels?.length ? `(只能从:${ctx.assetLabels.join("、")} 里挑)` : "(中文空间名,如 大堂/客房/餐厅)"},严禁写成上面参考表里的英文场景名(如 lobby_checkin)】;camera 用专业运镜词(缓慢推进/云台穿行/轨道横移/微距特写/环绕/俯拍揭示/上摇等);firstFramePrompt=电影级「升级」该真实空间的画面(打光/构图/氛围/画质,不改变空间本身)。\n` +
      `【真实·克制】只呈现素材/简报里真实存在的空间与卖点;严禁编造未提供的设施(如未提供就别出现"无边泳池/天台酒吧");除非用户明确提供,禁用"五星/最佳/第一/获奖/世界级"等无依据夸张词。若某个有用镜头缺对应照片但有助销售,可在 firstFramePrompt 注明「optional_generated_b_roll:…」泛化空镜,不要硬塞不相关照片。\n` +
      `${CAMERA_METHODOLOGY} ${pacingNote(ctx.durationS, ctx.language)} caption一句品牌短句或空;${REALISM_RULE} ${COMPLIANCE_RULE}\n` +
      `【画面锁定】主体始终是「${ctx.subject}」的真实空间与体验(有上传素材就锚定它,绝不改成另一家/另一处)。\n` +
      renderFewshotBlock(this.id) +
      renderHooksBlock(this.id) +
      `⚠️【铁律·首尾必须主播】shots 数组的第一个和最后一个元素必须 kind:"host" 且 dialogue 非空(开场:主播点题欢迎;结尾:主播收口 + 邀请/CTA)。最后一镜【绝不能】是 space 空镜。\n` +
      `只输出JSON(各字段值要短):{"hook":"≤24字","tone":"≤24字","shots":[{"kind":"host"或"space","durationS":数,"camera":"≤14字","scene":"≤34字","dialogue":"host镜=讲价值的口播(按字数预算);space镜=空","caption":"≤10字,无则空","firstFramePrompt":"≤60字","anchorHint":"space镜=精确某个空间标签;host镜留空"}]}`
    );
  },
};

export const VIDEO_GENRES: VideoGenre[] = [ecomSeeding, brandFilm, digitalHostFilm];
