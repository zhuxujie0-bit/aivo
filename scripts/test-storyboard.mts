// 本地测试「分镜引擎」(best-of-N 候选 → 评优 → 挑互补的前 K)。
// 只打 LLM(OpenAI/火山 Ark,读 .env.local),不碰 fal、不连 prod、不出图不出视频。
//
// 用法:
//   npx tsx scripts/test-storyboard.mts                          # 默认:宁波大酒店宣传片(自动判题材)
//   npx tsx scripts/test-storyboard.mts "加拿大淡干海参种草"        # 自动判定为电商种草
//   npx tsx scripts/test-storyboard.mts "某五星酒店宣传片" 品牌宣传片 4 2   # 显式题材/候选数/挑几份
//
// 参数: <简报> [题材(可空=自动判)] [候选数=2] [挑几份=1]

import { readFileSync } from "node:fs";

// 手动加载 .env.local(tsx 不会自动读),已存在的 env 不覆盖
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const { generateStoryboards } = await import("@/lib/video-storyboard");

const brief = process.argv[2] || "宁波大酒店宣传片";
const genreId = process.argv[3] || null;
const candidates = Number(process.argv[4]) || 2;
const pick = Number(process.argv[5]) || 1;
const subject = brief.replace(/(宣传片|形象片|品牌片|招商片|种草(短)?视频|短视频(带货)?|视频|带货)$/g, "").trim() || brief;

console.log(`\n简报:「${brief}」  主体:${subject}  题材:${genreId || "自动判定"}  候选:${candidates}  挑:${pick}\n${"─".repeat(60)}`);
const t0 = Date.now();
const batch = await generateStoryboards({
  ctx: { subject, durationS: 0, language: "中文", brief },
  genreId,
  candidates,
  pick,
});

console.log(`判定题材: 【${batch.genre}】   生成候选: ${batch.candidates.length} 份   用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
batch.candidates.forEach((c, i) => {
  const sb = c.storyboard;
  console.log(`\n── 候选${i + 1}「${c.angle}」  钩子:${sb.hook} | 调性:${sb.tone} | ${sb.totalDurationS}s/${sb.shots.length}镜`);
  sb.shots.forEach((s, j) =>
    console.log(`   镜${j + 1} (${s.durationS}s ${s.camera}) ${s.scene}${s.dialogue ? `  旁白:${s.dialogue}` : ""}${s.caption ? `  字幕:${s.caption}` : ""}`),
  );
});

if (batch.judge) {
  console.log(`\n${"─".repeat(60)}\n★ 评优挑出: 候选 ${batch.judge.top.join("、")}`);
  if (batch.judge.why) console.log(`  理由: ${batch.judge.why}`);
  if (batch.judge.reviews?.length)
    batch.judge.reviews.forEach((r) => console.log(`  候选${r.cand} 总分${r.total} — ${r.comment}`));
} else {
  console.log(`\n(候选数 ≤ 挑选数,跳过评优,直接返回)`);
}
console.log(`\n✅ 最终 top ${batch.top.length} 份分镜已就绪(下一阶段会把它做成可逐镜审改的 UI 卡片)\n`);
