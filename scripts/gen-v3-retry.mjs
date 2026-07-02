// Retry the single failed task — v3-reuse-video.jpg.
// Re-prompt to remove person reference (likely cause of Unprocessable Entity).

import { fal } from "@fal-ai/client";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

const task = {
  name: "v3-reuse-video.jpg",
  size: { width: 1024, height: 1024 },
  prompt:
    "Premium 9:16 vertical short-video frame composition shown inside a square crop: a purple silk camisole on an invisible mannequin at center, dynamic overhead purple ring light, a subtle play-progress bar at the bottom edge, a vertical phone-style framing implied by side bars, deep navy and purple color palette with magenta accent, cinematic short-form video aesthetic, ultra sharp commercial photography, no people, no faces, no readable text, no logos, no watermark, square 1:1.",
};

async function run() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Retrying: ${task.name}`);
  try {
    const r = await fal.subscribe("openai/gpt-image-2", {
      input: {
        prompt: task.prompt,
        image_size: task.size,
        num_images: 1,
        quality: "medium",
        output_format: "jpeg",
      },
    });
    const url = r.data?.images?.[0]?.url;
    if (!url) throw new Error("no image url");
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    await writeFile(join(OUT_DIR, task.name), buf);
    console.log(`  saved -> ${task.name} (${(buf.length / 1024).toFixed(0)} KB)`);
  } catch (e) {
    console.error(`  FAILED: ${e.message}`);
    process.exit(1);
  }
}
run();
