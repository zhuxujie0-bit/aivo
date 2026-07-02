// Pass 3 EXTENSION — ProductShowcase 托管方案 sub-tabs.
// Fills blank slots inside DetailMockup for 视频托管 and 种草配套 tabs.
//   - Slot A: 视频托管 left card video-shoot phone thumb (1 new)
//             视频托管 right card icon — REUSE v3-reuse-video.jpg (no gen)
//   - Slot B: 种草配套 left card 3 small note tiles (3 new)
//             种草配套 right card icon — REUSE v3-reuse-note.jpg (no gen)
//
// Total fal.ai calls: 4. Saves to public/enterprise/v3-host-*.jpg.

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

// Phone-style vertical video frame — 9:16 to read as a phone preview.
// DOM render is small (~140px tall), so subject must read at small scale.
const PHONE = { width: 1024, height: 1024 };
// Tiny XHS note tiles — square, render at ~40-50px in 2x2 grid.
const NOTE = { width: 1024, height: 1024 };

const TASKS = [
  // ── Slot A: 视频托管 — retry with 1024x1536 (768x1344 was rejected) ─────
  {
    name: "v3-host-video-shoot.jpg",
    size: PHONE,
    prompt:
      "Premium 9:16 vertical phone video frame composition shown inside a square crop: a deep purple silk camisole on an invisible mannequin at center catching warm softbox glow from the side, blurred warm studio background, very shallow depth of field, a vertical phone-style framing implied by dark side bars on left and right of the square, deep navy and violet color palette with magenta accent, looks like a still from a premium TikTok-style fashion BTS shoot, ultra sharp on fabric texture, no people, no faces, no readable text, no watermark, no logos, no UI overlays, square 1:1.",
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
