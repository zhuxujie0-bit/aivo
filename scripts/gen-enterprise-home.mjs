// Generates premium product imagery for the enterprise homepage mockups.
// Dogfood: every image is produced by SZYQ AI's own pipeline (openai/gpt-image-2 via fal.ai).
// Outputs land in public/enterprise/ with v1-* prefixes.

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

const PORTRAIT = { width: 1024, height: 1536 };
const SQUARE = { width: 1024, height: 1024 };
const LANDSCAPE = { width: 1536, height: 1024 };

const TASKS = [
  {
    // Hero StudioMockup — the centered card behind the purple detection frame.
    // 3:4 portrait — matches the existing aspect-ratio: 3/4 wrapper.
    name: "v1-hero-product.jpg",
    size: PORTRAIT,
    prompt:
      "Premium e-commerce hero product photo: a soft pink silk camisole top floating in mid-air against a blush-pink seamless studio background, professional commercial photography, perfectly centered, gentle directional rim light, fabric flowing naturally, photorealistic, ultra sharp, magazine quality, color palette of dusty pink, peach, cream. Square crop into vertical 3:4 frame, soft pastel mood, minimal styling, no model, no text, no watermark.",
  },
  {
    // ProductShowcase StudioMockup — left frame: raw "as uploaded" look.
    // 1:1 square for the dual-frame layout. Slightly mundane / unedited.
    name: "v1-showcase-studio-raw.jpg",
    size: SQUARE,
    prompt:
      "Plain unedited iPhone product photo: a women's silk camisole top photographed flat on a beige carpet under uneven indoor lighting, slight shadows, ordinary smartphone snapshot quality, slightly desaturated, amateur composition, no styling, no model, single subject centered. Realistic, no text, no watermark.",
  },
  {
    // ProductShowcase StudioMockup — right frame: AI-finished main image.
    // 1:1 square. Clean, premium, ready-for-PDP.
    name: "v1-showcase-studio-final.jpg",
    size: SQUARE,
    prompt:
      "Premium e-commerce main image: the same pink silk camisole top floating against a clean gradient studio background of soft lavender to pale pink, professional commercial photography, cinematic rim light, fabric softly draped showing texture, ultra sharp, polished color grading, magazine quality, 1:1 square, no model, no text, no watermark.",
  },
  {
    // ProductShowcase StudioMockup — 场景图 (lifestyle/scene) variant.
    name: "v1-showcase-studio-scene.jpg",
    size: SQUARE,
    prompt:
      "Premium lifestyle product photography: a pink silk camisole top laid elegantly across a marble vanity surface beside soft natural light through a sheer curtain, dried roses and a vintage perfume bottle in the background slightly out of focus, warm afternoon mood, cinematic depth of field, ultra sharp on the garment, magazine editorial style, 1:1 square, no model, no text, no watermark.",
  },
  {
    // ProductShowcase VideoMockup — preview pane background.
    // 16:10 landscape feel; will sit behind the play button overlay.
    name: "v1-showcase-video-preview.jpg",
    size: LANDSCAPE,
    prompt:
      "Cinematic e-commerce product video still: a model's hands gently lifting a folded pink silk camisole from a marble surface, soft afternoon window light from the left, shallow depth of field, motion blur on the hands, warm peach and cream color palette, professional commercial videography, ultra sharp on the fabric, 16:9 landscape, no faces, no text, no watermark.",
  },
];

async function downloadAndSave(url, outputPath) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Fetch failed: ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  await writeFile(outputPath, buf);
  return buf.length;
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Output dir: ${OUT_DIR}\n`);

  const results = [];

  for (let i = 0; i < TASKS.length; i++) {
    const t = TASKS[i];
    console.log(`[${i + 1}/${TASKS.length}] ${t.name}`);
    console.log(`  size: ${t.size.width}x${t.size.height}`);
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
      results.push({ name: t.name, url, bytes });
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
