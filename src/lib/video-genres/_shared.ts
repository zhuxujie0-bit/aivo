// ── 视频「题材」引擎 · 共享类型 & 方法论 ──────────────────────────────────────────
//
// 配置驱动:一套分镜引擎 + 每个题材一份配置(电商种草 / 品牌宣传片 / …)。题材决定:
//   ① 编剧框架(叙事弧线、口吻)② best-of-N 的创意角度 ③ 评优维度 ④ grounding 策略
//      (产品类→网搜真实外观;场所/品牌类→必须用上传真实素材)⑤ 默认时长/镜头数。
//
// 实测验证(2026-06-26,海参=电商种草、宁波大酒店=品牌宣传片各跑过 best-of-4+评优):同一引擎、
// 不同题材配置 → 产出各题材里地道、高质量、合规的分镜脚本。加题材 = 加一份配置。
// 加/改题材规则的 SOP 放在 电商平台SOP/视频生成SOP/<题材>/。

// ── 分镜脚本结构 ────────────────────────────────────────────────────────────────
export interface StoryboardShot {
  index: number;
  durationS: number;          // 单镜 2-6 秒
  scene: string;              // 画面:主体/场景/动作/氛围
  camera: string;             // 运镜:推/拉/摇/移/环绕/升降/特写/固定
  dialogue?: string;          // 旁白/台词(口播题材必有;品牌片可少可无)
  caption?: string;           // 屏幕字幕(简短或空)
  /** 首帧图意图:有真实素材→电影级"升级"该空间/产品(不改其本身);无→电影级构图描述。 */
  firstFramePrompt: string;
  /** 该镜首帧应锚定的上传素材线索(场所题材:空间标签;产品题材:角度/状态)。 */
  anchorHint?: string;
}

export interface Storyboard {
  genre: string;
  hook: string;
  tone: string;
  totalDurationS: number;
  shots: StoryboardShot[];
}

// ── 编剧上下文 ──────────────────────────────────────────────────────────────────
export interface ScreenwriterCtx {
  /** 产品名 或 主体(如「宁波大酒店」)。 */
  subject: string;
  /** grounding 提炼的真实外观(产品)/素材描述;空=无。 */
  appearance?: string;
  /** 客观卖点(结构/工艺/形态类事实,不含功效与数字)。 */
  sellingPoints?: string[];
  /** 场所题材:用户上传的空间标签(大堂/客房/餐厅…),用于素材驱动排镜。 */
  assetLabels?: string[];
  platform?: string;          // 抖音/小红书/Amazon…(影响比例/调性)
  durationS: number;
  language: string;           // 中文/English…
  brief: string;              // 用户原始简报
}

// 产品类→网搜真实外观可行;场所/品牌(专有名词)→网搜不可靠,必须引导上传真实素材。
export type GroundingMode = "product" | "venue";

export interface VideoGenre {
  id: string;
  aliases: string[];
  label: string;
  groundingMode: GroundingMode;
  defaultDurationS: number;
  shotRange: [number, number]; // [最少, 最多] 镜头
  /** 该题材的创意角度(用于 best-of-N 多样化候选)。 */
  angles: { name: string; brief: string }[];
  /** 评优维度(由题材决定:种草看钩子/卖点,宣传片看气势/格调/情感)。 */
  judgeDimensions: string[];
  /** 该题材的编剧 system prompt(创意框架)。 */
  buildScreenwriterPrompt(ctx: ScreenwriterCtx, angle?: { name: string; brief: string }): string;
}

// ── 共享方法论(所有题材拼用)────────────────────────────────────────────────────
export const CHARS_PER_SECOND = 3.5; // 每秒口播字数预算(留呼吸/停顿),与旧 video-script-pipeline 一致

/** 电影级运镜词库提示。 */
export const CAMERA_METHODOLOGY =
  "运镜像导演:推/拉/摇/移/环绕/升降/跟拍/特写/固定,镜头间有节奏与呼吸,大气克制不炫技。";

/** 真实质感(反 AI 感)。 */
export const REALISM_RULE =
  "实拍原生质感、自然光影、真实非AI感,人物与主体自然不变形,细节经得起放大。";

/** 合规铁律(食品功效/编造数字/认证/竞品)。 */
export const COMPLIANCE_RULE =
  "★合规:不编造认证编号/检测报告/品牌授权/销量/好评率/星级/奖项;价格、含量、面积、星级等任何具体" +
  "数字无真实数据就用氛围表达或留空,绝不编造;对比只用「市面普通款」不出现真实竞品名;食品不夸大功效。";

/** 给定镜头数/时长,生成台词预算说明。 */
export function pacingNote(durationS: number, language: string): string {
  const lang = !language || language === "中文" ? "中文" : language;
  return `台词/旁白语言${lang};每镜台词字数 ≤ 镜头秒数 × ${CHARS_PER_SECOND},口语偏慢有留白,不是每镜都说话。`;
}

// ── 评优(best-of-N → 挑互补的前 K)──────────────────────────────────────────────
export interface JudgeReview {
  cand: number;       // 1-based 候选编号
  total: number;
  dims: Record<string, number>;
  comment: string;
}
export interface JudgeResult {
  reviews: JudgeReview[];
  top: number[];      // 1-based,挑出的若干候选编号(策略互补)
  why: string;
}

/** 评委 system prompt:按题材维度打分,挑出互补的前 K 个。 */
export function buildJudgePrompt(genre: VideoGenre, subject: string, candCount: number, pick: number): string {
  return (
    `你是资深创意总监,评审 ${candCount} 份同一主体(${subject})的【${genre.label}】分镜脚本,挑出最优且【策略互补】的 ${pick} 份给客户选。\n` +
    `评分维度(各1-10):${genre.judgeDimensions.join("、")}。同时把关合规(有编造数字/功效/星级/竞品的扣分)。\n` +
    `挑选时优先选「整体完成度高 + 彼此策略不同」的组合,给客户最大选择空间,并避开有合规风险的候选。\n` +
    `只输出JSON:{"reviews":[{"cand":编号,"total":总分,"dims":{${genre.judgeDimensions.map((d) => `"${d}":分`).join(",")}},"comment":"一句点评"}],"top":[${Array.from({ length: pick }, () => "编号").join(",")}],"why":"为什么这几份最优且互补"}`
  );
}
