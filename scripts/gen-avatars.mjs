// scripts/gen-avatars.mjs
// Generate 8 premium, on-brand preset avatars via fal.ai GPT Image 2.
//
// Brand-locked: purple-leaning (#6B4EFF) on a dark (#0d0d1a) ground, abstract
// geometric / gradient marks, one consistent flat-vector style, perfectly
// square. Output → public/avatars/preset-01.png … preset-08.png (1:1, 512px).
//
// Run from the worktree root:  node scripts/gen-avatars.mjs
// Requires FAL_KEY in .env.local (read below; never printed).

import { fal } from "@fal-ai/client";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

// ── Load FAL_KEY from .env.local (no dotenv dep) ─────────────────────────────
function loadEnvLocal() {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}
loadEnvLocal();

if (!process.env.FAL_KEY) {
  console.error("FAL_KEY missing (set it in .env.local). Aborting.");
  process.exit(1);
}
fal.config({ credentials: process.env.FAL_KEY });

const OUT_DIR = path.resolve(process.cwd(), "public/avatars");
fs.mkdirSync(OUT_DIR, { recursive: true });

// One shared style spine so all 8 read as a coherent set.
const STYLE =
  "Flat vector avatar icon, centered, perfectly symmetrical, simple bold geometric shapes, " +
  "smooth gradients in the violet/purple family (#6B4EFF primary, indigo and magenta accents), " +
  "on a very dark near-black background (#0d0d1a), subtle inner glow, premium minimal app-avatar aesthetic, " +
  "no text, no letters, no watermark, no photorealism, crisp clean edges, high contrast, square 1:1 composition.";

const SUBJECTS = [
  "a glowing abstract origami fox mascot, friendly and modern",
  "a minimal geometric mountain-and-moon emblem",
  "a soft rounded robot mascot face with a single calm eye",
  "concentric hexagon rings forming a radiant gem",
  "an abstract phoenix made of triangular facets, rising",
  "a smooth fluid blob droplet with a gentle gradient sheen",
  "a constellation of stars connected into a sparkle mark",
  "an abstract blooming lotus made of layered petals",
];

async function genOne(i) {
  const idx = String(i + 1).padStart(2, "0");
  const prompt = `${SUBJECTS[i]}. ${STYLE}`;
  console.log(`[${i + 1}/8] generating preset-${idx} …`);
  const r = await fal.subscribe("openai/gpt-image-2", {
    input: {
      prompt,
      image_size: "square_hd", // GPT Image 2 enum (1024×1024 square)
      quality: "high",
      num_images: 1,
      output_format: "png",
    },
  });
  const url = r?.data?.images?.[0]?.url;
  if (!url) throw new Error(`no image url for preset-${idx}`);

  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  // Force a clean 512×512 square PNG (cover-crop guards against any off-ratio).
  const out = await sharp(buf)
    .resize(512, 512, { fit: "cover", position: "centre" })
    .png({ quality: 90, compressionLevel: 9 })
    .toBuffer();
  const dest = path.join(OUT_DIR, `preset-${idx}.png`);
  fs.writeFileSync(dest, out);
  console.log(`  ✓ saved ${dest} (${(out.length / 1024).toFixed(0)} KB)`);
}

async function run() {
  // Sequential — keeps within fal rate limits and makes failures obvious.
  for (let i = 0; i < SUBJECTS.length; i++) {
    try {
      await genOne(i);
    } catch (e) {
      console.error(`  ✗ preset-${String(i + 1).padStart(2, "0")} failed:`, e.message);
    }
  }
  console.log("done.");
}

run();
