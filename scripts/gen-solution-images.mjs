// 生成「解决方案」区 6 张浅色高级场景配图（fal.ai / gpt-image-2）。
// 用法：在 D:\GitHub\engintel 下，先确保有 FAL_KEY，然后运行：
//   FAL_KEY=xxxx node scripts/gen-solution-images.mjs
// 或把 FAL_KEY=xxxx 写进 .env.local 后用： node -r dotenv/config scripts/gen-solution-images.mjs dotenv_config_path=.env.local
// 输出：public/solutions/solution-1.jpg … solution-6.jpg（与解决方案卡片渲染顺序一一对应）。
//
// 生成完成后告诉 Claude，会把图片接进解决方案卡片（卡片顶部图 + 浅色蒙版，统一蓝紫调）。

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const KEY = process.env.FAL_KEY;
if (!KEY) {
  console.error("✗ 缺少 FAL_KEY。请在 .env.local 写入 FAL_KEY=... 或在命令前加 FAL_KEY=...");
  process.exit(1);
}
fal.config({ credentials: KEY });

// 统一风格后缀：浅色、极简、工业科技感、等距微缩、Apple 质感——与官网视觉一致。
const STYLE =
  "isometric miniature scene, ultra-clean white and soft pale-blue palette, " +
  "electric-blue and violet accent lighting only, premium minimal industrial design, " +
  "soft volumetric light, ambient occlusion, subtle bloom, soft shadows, " +
  "Apple-level product render, 3D, highly detailed, no text, no logos, no readable signage, " +
  "no human faces, no cyberpunk, no neon overload, no gaming style";

// 顺序对应 DEFAULT_SITE_CONTENT.solutions.items（货架/短视频/跨境/MCN/代运营/AI曝光）。
const SCENES = [
  { key: "solution-1", prompt: `Neat e-commerce shelves with product boxes and a shopping cart, ${STYLE}` },
  { key: "solution-2", prompt: `A short-video live-streaming studio: smartphone on a tripod with a ring light and props, ${STYLE}` },
  { key: "solution-3", prompt: `Cross-border logistics: a globe surrounded by shipping containers and parcels, ${STYLE}` },
  { key: "solution-4", prompt: `An MCN creator workstation with a microphone and editing monitors, ${STYLE}` },
  { key: "solution-5", prompt: `A multi-brand operations control room with laptops and dashboards, ${STYLE}` },
  { key: "solution-6", prompt: `AI search visibility concept: a magnifier over a network of connected cards and nodes, ${STYLE}` },
];

const outDir = path.resolve("public/solutions");
await mkdir(outDir, { recursive: true });

for (const s of SCENES) {
  process.stdout.write(`· 生成 ${s.key} … `);
  try {
    const res = await fal.subscribe("openai/gpt-image-2", {
      input: {
        prompt: s.prompt,
        image_size: "landscape_4_3",
        quality: "medium", // 背景图 medium 即可；想更精细改 "high"（更慢更贵）
        num_images: 1,
        output_format: "jpeg",
      },
    });
    const url = res?.data?.images?.[0]?.url;
    if (!url) {
      console.log("✗ 无返回图", JSON.stringify(res?.data ?? res).slice(0, 200));
      continue;
    }
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    await writeFile(path.join(outDir, `${s.key}.jpg`), buf);
    console.log(`✓ 已存 public/solutions/${s.key}.jpg`);
  } catch (e) {
    console.log("✗ 失败：", e?.message || e);
  }
}

console.log("\n完成。把这 6 张图确认好后告诉 Claude，会接进解决方案卡片。");
