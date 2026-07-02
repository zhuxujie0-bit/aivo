/**
 * gen-aitool-cards.mjs
 *
 * Generates 5 hero card background images for the AI Tool page
 * (/agent/aiTool/page.tsx). Cards are 350x130px rendered with
 * backgroundSize:cover on a 1024x576 (16:9) source — compositions are
 * center-biased with dark bottom-left to keep white text readable.
 *
 * Output: public/tool-demos/tool-*.jpg
 * Model:  fal-ai/flux-pro  (high quality for permanent hero art)
 */

import { fal } from "@fal-ai/client";
import { createWriteStream } from "fs";
import { mkdir } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "..", "public", "tool-demos");

fal.config({
  credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2",
});

// ─────────────────────────────────────────────
// Image specs
// Card overlay: linear-gradient(to top right, rgba(13,13,26,0.85), transparent 60%)
// is applied in CSS — prompts bias dark bottom-left, light from upper-right.
// ─────────────────────────────────────────────
const IMAGES = [
  {
    filename: "tool-cutout.jpg",
    label: "AI抠图 — background removal",
    prompt:
      "Professional product photography: a luxury glass serum bottle with a crisp, pixel-perfect cutout edge against a pure white studio background. The bottle is center-frame, isolated cleanly from a blurred floral arrangement visible in the background behind it — demonstrating precise AI foreground extraction. Bright center, dark moody shadows in the bottom-left corner. Ultra-sharp bottle edges, photorealistic, 8K commercial product photography.",
  },
  {
    filename: "tool-upscale.jpg",
    label: "无损放大 — 4x lossless upscale",
    prompt:
      "Extreme macro photography of a Swiss watch dial: intricate engraved numerals, guilloché pattern, fine hand-applied indices, micro-bevelled hands — every detail rendered with microscopic precision. Composition horizontally spread, subject centered, dark dramatic shadow in the bottom-left corner, warm light raking from upper-right. Conveys ultra-high resolution and extraordinary fine detail. Studio product photography, photorealistic.",
  },
  {
    filename: "tool-enhance.jpg",
    label: "AI超清 — blur to sharp",
    prompt:
      "Commercial product photography: a sleek matte black skincare bottle in sharp razor focus in the foreground-center, with a creamy bokeh background of soft blurred flowers melting away completely. The bottle surface shows every fine embossed letter and texture. Dark ambient shadow pools in the bottom-left; the bokeh circles glow softly upper-right. Demonstrates depth-of-field clarity. Photorealistic, 8K resolution.",
  },
  {
    filename: "tool-scene.jpg",
    label: "场景替换 — scene replacement",
    prompt:
      "Editorial lifestyle product photography: a minimalist perfume bottle placed on a white marble surface with scattered dried rose petals, warm morning window light streaming in from the upper-right. The scene is rich, aspirational, and premium. The bottle is center-frame; soft shadows fall toward the bottom-left giving a dark anchor for text. High-end magazine editorial style, photorealistic.",
  },
  {
    filename: "tool-recolor.jpg",
    label: "商品换色 — product color variants",
    prompt:
      "E-commerce product photography: five identical minimalist sneakers arranged in a neat horizontal row across the frame — each a different vibrant color: crimson red, cobalt blue, emerald green, sunshine yellow, deep violet. Clean white studio background, sharp shadows beneath each shoe, bright center composition with dark vignette bleeding into the bottom-left corner. Punchy, saturated colors, photorealistic commercial photography.",
  },
];

async function downloadImage(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status} ${url}`);
  const buf = await res.arrayBuffer();
  const { writeFile } = await import("fs/promises");
  await writeFile(dest, Buffer.from(buf));
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true });

  console.log("Generating 5 AI tool card images via fal-ai/flux-pro...\n");

  for (let i = 0; i < IMAGES.length; i++) {
    const { filename, label, prompt } = IMAGES[i];
    const dest = path.join(OUT_DIR, filename);
    console.log(`[${i + 1}/${IMAGES.length}] ${label}`);
    console.log(`  → ${filename}`);

    try {
      const result = await fal.subscribe("fal-ai/flux-pro", {
        input: {
          prompt,
          image_size: "landscape_16_9",
          num_images: 1,
          output_format: "jpeg",
          guidance_scale: 3.5,
          num_inference_steps: 28,
          safety_tolerance: "2",
        },
        logs: false,
      });

      const imageUrl = result.data?.images?.[0]?.url;
      if (!imageUrl) throw new Error("No image URL in response");

      await downloadImage(imageUrl, dest);
      console.log(`  saved: ${dest}\n`);
    } catch (err) {
      console.error(`  FAILED: ${err.message}\n`);
    }
  }

  console.log("Done. Files in public/tool-demos/:\n");
  IMAGES.forEach(({ filename }) => console.log(`  /tool-demos/${filename}`));
}

run().catch(console.error);
