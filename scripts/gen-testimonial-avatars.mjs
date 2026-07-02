// Generate 3 East-Asian e-commerce seller portraits for TrustSection
// testimonials. Using fal.ai gpt-image-2 because Unsplash auto-pick
// doesn't reliably return East-Asian portraits and the testimonials
// (女装 / 3C / 家居) need to read culturally accurate.
//
// Avatars target square 512x512 — small file size, perfect for circular crop.

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

const SQUARE = { width: 1024, height: 1024 };

const AVATARS = [
  {
    // 01 — 女装电商品牌 — Asian woman, mid-20s, fashion buyer aesthetic
    name: "v2-avatar-01.jpg",
    prompt:
      "Professional headshot portrait of a young East Asian woman in her late twenties, soft natural smile, gentle warm studio light, wearing a cream linen blazer over a simple top, soft cream and dusty pink background, professional photography, ultra sharp on the face, shallow depth of field, looking slightly off-camera, calm confident expression, magazine quality, no text, no watermark. Square 1:1, head and shoulders framing, centered.",
  },
  {
    // 02 — 3C 数码卖家 — Asian man, early 30s, tech entrepreneur vibe
    name: "v2-avatar-02.jpg",
    prompt:
      "Professional headshot portrait of an East Asian man in his early thirties, light stubble, friendly slight smile, wearing a minimal dark grey t-shirt, soft cool studio light, deep navy background with subtle violet rim light, modern tech entrepreneur aesthetic, ultra sharp on the face, professional photography, magazine quality, no text, no watermark. Square 1:1, head and shoulders framing, centered.",
  },
  {
    // 03 — 家居电商品牌 — Asian woman, 30s, warm lifestyle / home brand vibe
    name: "v2-avatar-03.jpg",
    prompt:
      "Professional headshot portrait of an East Asian woman in her early thirties, soft natural smile, shoulder-length straight hair, wearing a cream knit sweater, warm afternoon window light, soft beige and dusty pink background, lifestyle brand aesthetic, ultra sharp on the face, professional photography, calm confident warm expression, magazine quality, no text, no watermark. Square 1:1, head and shoulders framing, centered.",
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
  for (let i = 0; i < AVATARS.length; i++) {
    const t = AVATARS[i];
    console.log(`[${i + 1}/${AVATARS.length}] ${t.name}`);
    try {
      const r = await fal.subscribe("openai/gpt-image-2", {
        input: {
          prompt: t.prompt,
          image_size: SQUARE,
          num_images: 1,
          quality: "medium",
          output_format: "jpeg",
        },
      });
      const url = r.data?.images?.[0]?.url;
      if (!url) throw new Error("no image url");
      const bytes = await downloadAndSave(url, join(OUT_DIR, t.name));
      console.log(`  saved -> ${t.name} (${(bytes / 1024).toFixed(0)} KB)\n`);
    } catch (e) {
      console.error(`  FAILED: ${e.message}\n`);
    }
  }
}

run().catch(console.error);
