// Pass 3 — enterprise home imagery.
// Fills 3 remaining blank-purple-square slots inside Hero.tsx mockups:
//   - Slot 1: ToolkitMockup — 8 tool thumbnails (6 new + 2 reused)
//   - Slot 2: RepurposeMockup — center + 4 output thumbs (3 reused + 2 new)
//   - Slot 3: VideoEditorMockup — storyboard preview frame (1 new)
//
// Total fal.ai calls: 9. Saves to public/enterprise/v3-*.{jpg,png}.

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

// Tool thumbnails — small, render at ~28-56px, square 1:1
const THUMB = { width: 1024, height: 1024 };
// Storyboard preview — 16:10 aspect, fits VideoEditor preview pane
const PREVIEW = { width: 1536, height: 1024 };

const TASKS = [
  // ── Slot 1: ToolkitMockup tool thumbnails ─────────────────────────────────
  // Each shows the OUTPUT or characteristic effect of the tool.
  // Cards are tiny (~80px in DOM), so each thumbnail must be visually
  // unambiguous at small size — bold subject, minimal detail.
  {
    name: "v3-tool-upscale.jpg", // 超清放大
    size: THUMB,
    prompt:
      "Ultra-crisp macro close-up of a single dewdrop on a deep purple silk petal, hyper-sharp focus showing tiny pollen grains and fiber texture, dramatic shallow depth of field, deep navy and violet color palette with crisp white highlights, premium product photography, square 1:1, no text, no watermark.",
  },
  {
    name: "v3-tool-inpaint.jpg", // 局部重绘
    size: THUMB,
    prompt:
      "Premium overhead macro of a deep purple silk fabric square with a single perfectly clean rectangular patch in the center being seamlessly painted in by AI, soft violet glow at the edges of the patch, deep navy and purple color palette, ultra sharp, square 1:1, no text, no logos, no watermark.",
  },
  {
    name: "v3-tool-outpaint.jpg", // 智能延展
    size: THUMB,
    prompt:
      "Premium overhead shot of a small deep purple silk square at center with its boundaries softly extending and dissolving into a larger expanding purple gradient frame around it, glowing violet boundary expansion effect, deep navy and purple color palette, ultra sharp center, square 1:1, no text, no logos.",
  },
  {
    name: "v3-tool-scene.jpg", // 场景替换
    size: THUMB,
    prompt:
      "Premium product shot of a perfume bottle floating at the exact center, half its background showing a clean white studio cyc and the other half showing a moody dark velvet boudoir scene, smooth gradient seam between the two backgrounds, deep purple and cream color palette, ultra sharp commercial photography, square 1:1, no text, no logos.",
  },
  {
    name: "v3-tool-translate.jpg", // 图片翻译
    size: THUMB,
    prompt:
      "Premium flat-lay overhead of a Chinese skincare product box with its label visibly morphing between Chinese hanzi characters and abstract Roman-letter shapes, soft purple glow indicating active translation, deep navy and purple color palette, ultra sharp, square 1:1, no readable text, no watermark, no logos.",
  },
  {
    name: "v3-tool-unwatermark.jpg", // 去水印
    size: THUMB,
    prompt:
      "Premium overhead shot of a clean deep purple silk fabric square with a faint translucent watermark stamp in the center being lifted away as if peeled by AI, soft violet glow where the watermark used to be, deep navy and purple color palette, ultra sharp, square 1:1, no readable text, no logos.",
  },

  // ── Slot 2: RepurposeMockup output thumbnails ────────────────────────────
  // Reuse for 源素材, 主图, 详情页. Generate 2 new for 短视频 + 种草笔记.
  {
    name: "v3-reuse-video.jpg", // 短视频 — vertical video frame
    size: THUMB,
    prompt:
      "Premium 9:16 vertical TikTok-style video frame composition shown inside a square crop: a young Asian fashion influencer's purple silk camisole at center, dynamic overhead ring light, a subtle play-progress bar at the bottom edge, deep navy and purple color palette with magenta accent, soft motion blur on edges, cinematic short-form video aesthetic, no face visible, no readable text, ultra sharp commercial photography, square 1:1.",
  },
  {
    name: "v3-reuse-note.jpg", // 种草笔记 — Xiaohongshu card aesthetic
    size: THUMB,
    prompt:
      "Premium Xiaohongshu-style 3-image grid arranged in a square crop: top-left a purple silk dress flat-lay, top-right a hand holding a skincare bottle against a soft pink wall, bottom a wide overhead of a curated lifestyle moodboard with petals and a notebook, deep navy and lavender color palette with rose accents, soft natural light, ultra sharp commercial photography, no faces, no readable text, no logos, square 1:1.",
  },

  // ── Slot 3: VideoEditorMockup storyboard preview ─────────────────────────
  {
    name: "v3-video-storyboard.jpg", // 分镜脚本生成中 preview
    size: PREVIEW,
    prompt:
      "Premium 16:10 cinematic video frame: a high-end behind-the-scenes shot of a model's purple silk camisole catching soft purple LED ring light, very shallow depth of field, glowing bokeh, deep navy background with violet rim light, looks like a still from a luxury fashion short-film, ultra sharp on fabric texture, no face visible, no text, no logos, no watermark, 16:10 cinematic aspect.",
  },
];

async function downloadAndSave(url, outPath) {
  const res = await fetch(url);
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  await writeFile(outPath, buf);
  return buf.length;
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Output dir: ${OUT_DIR}\n`);
  const results = [];
  for (let i = 0; i < TASKS.length; i++) {
    const t = TASKS[i];
    console.log(`[${i + 1}/${TASKS.length}] ${t.name}  ${t.size.width}x${t.size.height}`);
    try {
      const r = await fal.subscribe("openai/gpt-image-2", {
        input: {
          prompt: t.prompt,
          image_size: t.size,
          num_images: 1,
          quality: "medium",
          output_format: "jpeg",
        },
      });
      const url = r.data?.images?.[0]?.url;
      if (!url) throw new Error("no image url in response");
      const bytes = await downloadAndSave(url, join(OUT_DIR, t.name));
      console.log(`  saved -> ${t.name} (${(bytes / 1024).toFixed(0)} KB)\n`);
      results.push({ name: t.name, bytes });
    } catch (e) {
      console.error(`  FAILED: ${e.message}\n`);
      results.push({ name: t.name, error: e.message });
    }
  }
  console.log("=== SUMMARY ===");
  results.forEach((r) => {
    if (r.error) console.log(`  X  ${r.name}  (${r.error})`);
    else console.log(`  OK ${r.name}  (${(r.bytes / 1024).toFixed(0)} KB)`);
  });
}

run().catch(console.error);
