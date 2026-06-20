// Generates the blooming-flower hero video for /official (Veldara-style
// scroll-scrub background). Text-to-video via fal.ai Veo3.1, downloaded to
// public/videos/official-bloom.mp4. Run: node scripts/gen-official-bloom.mjs
import { fal } from "@fal-ai/client";
import { readFileSync, mkdirSync, createWriteStream } from "node:fs";
import { Readable } from "node:stream";

// Load FAL_KEY from .env.local (KEY=VALUE lines).
try {
  const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  for (const line of env.split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

if (!process.env.FAL_KEY) {
  console.error("FAL_KEY missing (expected in .env.local).");
  process.exit(1);
}
fal.config({ credentials: process.env.FAL_KEY });

const PROMPT =
  "Cinematic macro time-lapse of a single ethereal peony flower slowly blooming, " +
  "translucent luminous petals in icy blue, white and faint violet, unfurling one by one " +
  "from a tight bud to full bloom, set against a pure deep-black background with soft floating " +
  "dust particles and a gentle glow at the center. Dreamy, elegant, minimal, slow graceful motion, " +
  "soft volumetric light, shallow depth of field, premium and otherworldly. No text, no watermark, no people.";

const MODEL = "fal-ai/veo3.1"; // text-to-video

console.log("[bloom] submitting to", MODEL, "…");
const result = await fal.subscribe(MODEL, {
  input: {
    prompt: PROMPT,
    aspect_ratio: "16:9",
    duration: "8s",
    resolution: "720p",
    generate_audio: false,
  },
  logs: true,
  onQueueUpdate: (u) => {
    if (u.status === "IN_PROGRESS") (u.logs || []).forEach((l) => console.log("[bloom]", l.message));
    else console.log("[bloom] status:", u.status);
  },
});

const url = result?.data?.video?.url || result?.video?.url;
if (!url) {
  console.error("[bloom] no video url in result:", JSON.stringify(result).slice(0, 500));
  process.exit(1);
}
console.log("[bloom] video url:", url);

mkdirSync(new URL("../public/videos/", import.meta.url), { recursive: true });
const out = new URL("../public/videos/official-bloom.mp4", import.meta.url);
const res = await fetch(url);
if (!res.ok) {
  console.error("[bloom] download failed:", res.status);
  process.exit(1);
}
await new Promise((resolve, reject) => {
  const file = createWriteStream(out);
  Readable.fromWeb(res.body).pipe(file);
  file.on("finish", resolve);
  file.on("error", reject);
});
console.log("[bloom] saved → public/videos/official-bloom.mp4");
