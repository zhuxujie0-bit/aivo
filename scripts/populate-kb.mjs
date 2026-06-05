/**
 * Knowledge Base Batch Populator
 *
 * Drop ad images into:
 *   reference-ads/Inbox/          ← anything goes here, auto-classified
 *   reference-ads/China/淘宝/      ← or sort manually by platform
 *   reference-ads/Western/Amazon/
 *   etc.
 *
 * Run:  node scripts/populate-kb.mjs
 *
 * What it does:
 *  1. Inbox images → GPT-4o identifies the platform → moves to right folder
 *  2. All platform folders → GPT-4o analyzes each image → saves to knowledge-base-user.json
 *  3. Skips already-processed images automatically
 */

import { readdir, readFile, writeFile, rename, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const KB_PATH = path.join(ROOT, "src/lib/knowledge-base-user.json");
const REF_DIR = path.join(ROOT, "reference-ads");
const TRACKER_PATH = path.join(ROOT, "src/lib/knowledge-base-processed.json");

// Load env
const envPath = path.join(ROOT, ".env.local");
const envRaw = await readFile(envPath, "utf-8");
const env = Object.fromEntries(
  envRaw.split("\n").filter(l => l.includes("=")).map(l => {
    const idx = l.indexOf("=");
    return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
  })
);

const OPENAI_API_KEY = env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) { console.error("Missing OPENAI_API_KEY in .env.local"); process.exit(1); }

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"]);

// All known platforms and which region folder they live in
const PLATFORM_MAP = {
  "淘宝": "China", "京东": "China", "拼多多": "China",
  "1688": "China", "小红书": "China", "抖音": "China",
  "Amazon": "Western", "Temu": "Western", "Shopee": "Western",
  "TikTok": "Western", "AliExpress": "Western", "阿里巴巴": "Western",
  "OZON": "Western", "Lazada": "Western", "DHgate": "Western",
  "Coupang": "Western", "11Street": "Western", "Wayfair": "Western",
  "Etsy": "Western", "Noon": "Western", "eBay": "Western",
};

const ALL_PLATFORMS = Object.keys(PLATFORM_MAP).join(", ");

async function readKB() {
  try { return JSON.parse(await readFile(KB_PATH, "utf-8")); }
  catch { return {}; }
}

async function writeKB(kb) {
  await writeFile(KB_PATH, JSON.stringify(kb, null, 2), "utf-8");
}

async function readProcessed() {
  try { return new Set(JSON.parse(await readFile(TRACKER_PATH, "utf-8"))); }
  catch { return new Set(); }
}

async function saveProcessed(set) {
  await writeFile(TRACKER_PATH, JSON.stringify([...set], null, 2), "utf-8");
}

async function openaiVision(imageBase64, mime, systemPrompt, userPrompt) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${mime};base64,${imageBase64}` } },
            { type: "text", text: userPrompt },
          ],
        },
      ],
      max_tokens: 500,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0]?.message?.content?.trim() ?? "";
}

function getMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Step 1: Process Inbox — classify and move ────────────────────────────────

const inboxDir = path.join(REF_DIR, "Inbox");
let inboxFiles = [];
try { inboxFiles = (await readdir(inboxDir)).filter(f => IMAGE_EXTS.has(path.extname(f).toLowerCase())); }
catch { /* no inbox folder */ }

if (inboxFiles.length > 0) {
  console.log(`\n── Inbox: ${inboxFiles.length} images to classify ──`);

  for (const img of inboxFiles) {
    const filePath = path.join(inboxDir, img);
    process.stdout.write(`  Classifying ${img} ... `);

    try {
      const bytes = await readFile(filePath);
      const b64 = bytes.toString("base64");
      const mime = getMime(filePath);

      const answer = await openaiVision(
        b64, mime,
        `You are an e-commerce platform classifier. Look at this ad image and identify which e-commerce platform it is for.
Choose EXACTLY ONE from this list: ${ALL_PLATFORMS}
If you cannot determine the platform, output: Unknown
Output only the platform name, nothing else.`,
        "Which e-commerce platform is this ad for?"
      );

      const platform = Object.keys(PLATFORM_MAP).find(p => answer.includes(p)) ?? null;

      if (!platform) {
        console.log(`Unknown platform (${answer}) — left in Inbox`);
        await sleep(1000);
        continue;
      }

      const region = PLATFORM_MAP[platform];
      const destDir = path.join(REF_DIR, region, platform);
      await mkdir(destDir, { recursive: true });
      const destPath = path.join(destDir, img);
      await rename(filePath, destPath);
      console.log(`→ ${region}/${platform}/`);
      await sleep(1000);
    } catch (err) {
      console.log(`ERROR: ${err.message}`);
      await sleep(2000);
    }
  }
}

// ── Step 2: Process all platform folders ────────────────────────────────────

async function collectPlatformDirs() {
  const entries = await readdir(REF_DIR);
  const result = [];
  for (const entry of entries) {
    if (entry === "Inbox") continue;
    const entryPath = path.join(REF_DIR, entry);
    const sub = await readdir(entryPath).catch(() => null);
    if (!sub) continue;
    const hasSubDirs = sub.some(f => !IMAGE_EXTS.has(path.extname(f).toLowerCase()) && !f.startsWith("."));
    if (hasSubDirs) {
      for (const platform of sub) {
        if (platform.startsWith(".")) continue;
        result.push({ platform, dir: path.join(entryPath, platform), region: entry });
      }
    } else {
      result.push({ platform: entry, dir: entryPath, region: null });
    }
  }
  return result;
}

const platformDirs = await collectPlatformDirs();
let kb = await readKB();
const processed = await readProcessed();

let totalAdded = 0;
let totalSkipped = 0;
let totalErrors = 0;

for (const { platform, dir, region } of platformDirs) {
  let files;
  try { files = await readdir(dir); }
  catch { continue; }

  const images = files.filter(f => IMAGE_EXTS.has(path.extname(f).toLowerCase()));
  if (images.length === 0) continue;

  const label = region ? `${region}/${platform}` : platform;
  console.log(`\n── ${label} (${images.length} images) ──`);

  if (!kb[platform]) kb[platform] = [];

  for (const img of images) {
    const filePath = path.join(dir, img);
    const trackKey = `${label}/${img}`;

    if (processed.has(trackKey)) {
      console.log(`  SKIP  ${img}`);
      totalSkipped++;
      continue;
    }

    try {
      process.stdout.write(`  → ${img} ... `);

      const bytes = await readFile(filePath);
      const b64 = bytes.toString("base64");
      const mime = getMime(filePath);

      const description = await openaiVision(
        b64, mime,
        "You are an e-commerce creative director. Analyze this ad image and write a detailed English prompt description that captures everything: visual composition, lighting style, color palette, background, product placement, any text or graphic elements, and overall aesthetic mood. Write it as a reusable prompt that could recreate this visual style. Be specific and detailed. Output only the prompt, no explanation.",
        `Platform: ${platform}. Describe this ad image as a detailed visual prompt.`
      );

      if (description && !kb[platform].includes(description)) {
        kb[platform] = [description, ...kb[platform]].slice(0, 50);
        await writeKB(kb);
      }

      processed.add(trackKey);
      await saveProcessed(processed);

      console.log("done");
      totalAdded++;
      await sleep(1200);
    } catch (err) {
      console.log(`ERROR: ${err.message}`);
      totalErrors++;
      await sleep(2000);
    }
  }
}

console.log(`\n✓ Complete. Added: ${totalAdded}  Skipped: ${totalSkipped}  Errors: ${totalErrors}`);
console.log(`Knowledge base: ${KB_PATH}`);
