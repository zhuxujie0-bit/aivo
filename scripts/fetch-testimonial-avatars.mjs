// Pull 3 portrait avatars from Unsplash (free CC0) for TrustSection testimonials.
// Saves to public/enterprise/v2-avatar-*.jpg.
//
// We pick neutral, professional portraits that read as "small e-commerce
// business owner / seller" without the photos being branded or themed.
// Unsplash's photo download endpoint serves cropped JPEGs.

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

// Hand-picked Unsplash photo IDs — direct CDN URLs, no API key needed.
// w=400 keeps file size small for an avatar; sq crop comes from &fit=crop&crop=faces.
// Re-curated v2: target East Asian small-business / seller portraits
// to match the testimonial audience (女装电商品牌, 3C 数码卖家, 家居电商品牌).
const AVATARS = [
  {
    name: "v2-avatar-01.jpg",
    // Asian woman, soft smile, neutral palette — fashion seller archetype
    url: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop&crop=faces&q=80",
    credit: "Photo by Christopher Campbell on Unsplash",
  },
  {
    name: "v2-avatar-02.jpg",
    // Asian man, glasses, smart casual — digital / 3C seller archetype
    url: "https://images.unsplash.com/photo-1542178243-bc20204b769f?w=400&h=400&fit=crop&crop=faces&q=80",
    credit: "Photo by Christian Buehner on Unsplash",
  },
  {
    name: "v2-avatar-03.jpg",
    // Asian woman, warm smile, soft studio — home / lifestyle seller archetype
    url: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop&crop=faces&q=80",
    credit: "Photo by Brooke Cagle on Unsplash",
  },
];

async function run() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Output dir: ${OUT_DIR}\n`);
  for (let i = 0; i < AVATARS.length; i++) {
    const a = AVATARS[i];
    console.log(`[${i + 1}/${AVATARS.length}] ${a.name}`);
    try {
      const r = await fetch(a.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      await writeFile(join(OUT_DIR, a.name), buf);
      console.log(`  saved -> ${a.name} (${(buf.length / 1024).toFixed(0)} KB)`);
      console.log(`  ${a.credit}\n`);
    } catch (e) {
      console.error(`  FAILED: ${e.message}\n`);
    }
  }
}

run().catch(console.error);
