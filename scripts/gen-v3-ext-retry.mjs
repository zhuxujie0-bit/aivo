// Retry single asset: v3-host-video-shoot.jpg with portrait_16_9 supported size.
import { fal } from "@fal-ai/client";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "enterprise");

const prompt =
  "Vertical 9:16 phone video frame: behind-the-scenes shot of a young Asian model wearing a deep purple silk camisole, soft natural side lighting, blurred warm studio background with hints of softbox glow, shot from chest-up angle, no face visible (cropped at chin), shallow depth of field, deep navy and violet color palette, looks like a still from a premium TikTok/Douyin fashion shoot, ultra sharp on fabric texture, no text, no watermark, no logos, no UI overlays.";

async function run() {
  console.log("Retrying v3-host-video-shoot.jpg with portrait_16_9");
  const r = await fal.subscribe("openai/gpt-image-2", {
    input: {
      prompt,
      image_size: { width: 1024, height: 1536 },
      num_images: 1,
      quality: "medium",
      output_format: "jpeg",
    },
  });
  const url = r.data?.images?.[0]?.url;
  if (!url) throw new Error("no image url");
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(join(OUT_DIR, "v3-host-video-shoot.jpg"), buf);
  console.log(`  saved (${(buf.length / 1024).toFixed(0)} KB)`);
}
run().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
