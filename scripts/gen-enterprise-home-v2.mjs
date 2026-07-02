// Pass 2 — enterprise home imagery.
// Fills bare image slots that pass 1 left untouched:
//   - SolutionsGrid (6 archetype cards, use-case oriented)
//   - ProductShowcase DetailMockup garment silhouette
//   - FinalCTA premium product hero accent
// Saves all outputs to public/enterprise/v2-*.jpg
//
// Testimonial avatars + capabilities backgrounds are sourced from Unsplash
// (handled outside this script — see polish-enterprise-home-imagery-v2.md).
//
// Dogfood: still openai/gpt-image-2 via fal.ai (same model the SZYQ AI product uses).

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

// Landscape 16:9 — fits a top banner strip on a solution card cleanly.
const BANNER = { width: 1536, height: 1024 };
// Square — for the DetailMockup garment silhouette replacement.
const SQUARE = { width: 1024, height: 1024 };
// Portrait — final CTA accent (optional, see spec).
const PORTRAIT = { width: 1024, height: 1536 };

const TASKS = [
  // ── Solutions archetypes (6 cards in SolutionsGrid) ───────────────────────
  // Each card maps to a workflow, not a product category. Imagery depicts
  // the USE CASE (what the team is doing), not random products.
  {
    name: "v2-solution-shelf.jpg", // 01 货架电商 — main-image / PDP focus
    size: BANNER,
    prompt:
      "Premium e-commerce flat-lay overhead shot of a clean studio shoot in progress: a single pink silk camisole on a soft pastel paper sweep, professional ring-light reflection on a glass surface, a smartphone tripod just visible in one corner, color palette pale lavender and dusty pink, ultra sharp commercial photography, soft cinematic light, no text, no watermark, no human face.",
  },
  {
    name: "v2-solution-video.jpg", // 02 短视频直播 — live commerce setup
    size: BANNER,
    prompt:
      "Premium behind-the-scenes shot of a Chinese live-streaming e-commerce setup, soft purple LED ring light glowing, a smartphone mounted on a stabilizer pointed at a product display table with skincare bottles, a small clip-on microphone, blurred bokeh, deep navy and purple color palette with magenta accents, cinematic depth of field, ultra sharp on the phone screen which shows a faint live overlay, no faces, no text overlay, no logos, photorealistic.",
  },
  {
    name: "v2-solution-cross-border.jpg", // 03 跨境电商 — multi-platform / global
    size: BANNER,
    prompt:
      "Premium overhead flat-lay of a marketplace seller workspace: a tablet showing a Shopee-style product page, a laptop edge with TikTok Shop style interface peeking, a passport, a small globe paperweight, packaging tape and a kraft mailer with airmail markings, deep purple and cream color palette with teal accents, soft directional window light, ultra sharp commercial photography, no faces, no real brand logos, no readable text.",
  },
  {
    name: "v2-solution-mcn.jpg", // 04 MCN 机构 — creator factory floor
    size: BANNER,
    prompt:
      "Premium wide shot of a modern Chinese creator studio with three parallel filming stations, each with soft purple LED ring lights and tripod-mounted smartphones, hanging garment racks in the back, polished concrete floor, deep evening mood with violet rim light, cinematic commercial photography, no faces visible, no text, no logos, ultra sharp.",
  },
  {
    name: "v2-solution-agency.jpg", // 05 代运营机构 — operations dashboard
    size: BANNER,
    prompt:
      "Premium overhead shot of a sleek dark agency workspace: two laptops side by side showing minimal dashboards with abstract purple data charts, a coffee cup, a notebook with handwritten notes (illegible), an iPad with a content calendar grid, soft pendant lamp light from above, dark navy and deep purple color palette with subtle violet glow, no faces, no readable text, ultra sharp commercial photography.",
  },
  {
    name: "v2-solution-dropship.jpg", // 06 无货源商家 — batch product showcase
    size: BANNER,
    prompt:
      "Premium overhead grid layout of 9 different e-commerce product photos arranged like a Pinterest moodboard on a clean dark surface: a perfume bottle, a phone case, a beauty cream jar, a watch, a leather wallet, a candle, a pair of earbuds, a tote bag handle, a notebook — each shot studio-style with soft pink and purple lighting, deep navy background, all images crisp and identically lit, cinematic, no text, no logos, ultra sharp commercial photography.",
  },

  // ── ProductShowcase DetailMockup garment (replaces the SVG silhouette) ──
  // Currently lines 757-762 in ProductShowcase.tsx render a purple SVG dress
  // shape. Replace with a real fashion product shot.
  {
    name: "v2-detail-garment.jpg",
    size: SQUARE,
    prompt:
      "Premium e-commerce product detail shot: a deep purple silk slip dress photographed against a moody dark velvet backdrop, soft rim light from the upper right, fabric draped showing texture and shimmer, deep purple and violet color palette with cream highlights, ultra sharp commercial photography, no model, 1:1 square, no text, no watermark.",
  },

  // ── Final CTA accent product (optional background tile) ─────────────────
  // FinalCTA is currently pure-CSS; this gives frontend-dev an optional
  // background-image tile to anchor the section if Winston wants it later.
  // Marked optional in the spec — frontend-dev will not wire by default.
  {
    name: "v2-final-cta-accent.jpg",
    size: PORTRAIT,
    prompt:
      "Premium minimalist hero shot: a single floating violet silk ribbon caught mid-air against a deep midnight-navy gradient background, soft purple bloom light, cinematic studio photography, fabric movement frozen mid-frame, deep navy to violet color palette, ultra sharp, magazine quality, no text, no watermark.",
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
