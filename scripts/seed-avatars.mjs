// scripts/seed-avatars.mjs
// Seed PRESET_AVATARS by uploading licensed host portraits to fal.storage.
//
// The hotel-promo host (and the spokesperson still-image path) needs preset
// avatar `imageUrl`s that are fal.media CDN urls — NOT /public paths — because
// the render stage's SSRF allowlist only accepts fal hosts. This tool reads a
// few local portrait files, fal.storage.upload()s each, and prints the
// resulting fal.media urls so you can paste them into PRESET_AVATARS in
// src/lib/avatar-library.ts (with ratio:"16:9"). It does NOT touch
// avatar-library.ts — presets need real licensed portraits, sourced separately.
//
// Drop your licensed 16:9 portraits into scripts/seed-portraits/ first
// (jpg/jpeg/png/webp), then run from the worktree root:
//   node scripts/seed-avatars.mjs
// Requires FAL_KEY in .env.local (read below; never printed).

import { fal } from "@fal-ai/client";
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

// Folder of local licensed portraits to upload. Create it and drop files in.
const SRC_DIR = path.resolve(process.cwd(), "scripts/seed-portraits");
if (!fs.existsSync(SRC_DIR)) {
  fs.mkdirSync(SRC_DIR, { recursive: true });
  console.error(`No portraits found. Created ${SRC_DIR} — drop licensed 16:9 portrait files (jpg/png/webp) there, then re-run.`);
  process.exit(1);
}

const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const files = fs
  .readdirSync(SRC_DIR)
  .filter((f) => Object.prototype.hasOwnProperty.call(MIME, path.extname(f).toLowerCase()))
  .sort();

if (files.length === 0) {
  console.error(`No portrait files in ${SRC_DIR} (need jpg/jpeg/png/webp). Aborting.`);
  process.exit(1);
}

async function uploadOne(name, i) {
  const ext = path.extname(name).toLowerCase();
  const type = MIME[ext];
  console.log(`[${i + 1}/${files.length}] uploading ${name} …`);
  const bytes = fs.readFileSync(path.join(SRC_DIR, name));
  const file = new File([bytes], name, { type });
  const url = await fal.storage.upload(file);
  console.log(`  ✓ ${url}`);
  return { name, url };
}

async function run() {
  const out = [];
  // Sequential — keeps within fal rate limits and makes failures obvious.
  for (let i = 0; i < files.length; i++) {
    try {
      out.push(await uploadOne(files[i], i));
    } catch (e) {
      console.error(`  ✗ ${files[i]} failed:`, e.message);
    }
  }

  if (out.length === 0) {
    console.log("\nNo uploads succeeded.");
    return;
  }

  // Print a ready-to-paste PRESET_AVATARS skeleton (fill in name/gender/voice).
  console.log("\n// Paste into PRESET_AVATARS in src/lib/avatar-library.ts:");
  out.forEach((o, i) => {
    const id = `preset-${String(i + 1).padStart(2, "0")}`;
    console.log(
      `  { id: "${id}", name: "${o.name}", imageUrl: "${o.url}", gender: "female", ratio: "16:9" },`
    );
  });
  console.log("done.");
}

run();
