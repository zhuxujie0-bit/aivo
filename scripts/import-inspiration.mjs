// Import inspiration images into the knowledge base
// Usage: node scripts/import-inspiration.mjs
//
// Scans inspiration/十个电商, uploads each image to fal.ai storage,
// analyzes with GPT-4o, saves prompt descriptions to src/lib/knowledge-base-user.json

import { createReadStream, promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fal } from "@fal-ai/client";
import OpenAI from "openai";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

// Load .env.local manually without dotenv
const envPath = path.join(ROOT, ".env.local");
try {
  const envContent = await fs.readFile(envPath, "utf-8");
  for (const line of envContent.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim();
  }
} catch { /* no .env.local */ }

fal.config({ credentials: process.env.FAL_KEY });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const KB_PATH = path.join(ROOT, "src/lib/knowledge-base-user.json");
const IMAGES_DIR = path.join(ROOT, "inspiration/十个电商");

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

// Detect deliverable type from filename or parent folder name
function detectDeliverable(filename, parentFolder) {
  const name = filename + " " + parentFolder;
  if (/详情页|详情图|副图/.test(name)) return "详情图";
  if (/主图/.test(name)) return "主图";
  if (/白底/.test(name)) return "白底";
  if (/视频|视频/.test(name)) return "视频";
  // UUIDs and unknown files — treat as 主图 (main image)
  return "主图";
}

async function readKB() {
  try {
    const raw = await fs.readFile(KB_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeKB(kb) {
  await fs.writeFile(KB_PATH, JSON.stringify(kb, null, 2), "utf-8");
}

async function uploadToFal(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
  const mime = mimeMap[ext] ?? "image/jpeg";

  const buffer = await fs.readFile(filePath);
  const blob = new Blob([buffer], { type: mime });
  const url = await fal.storage.upload(blob);
  return url;
}

async function analyzeImage(imageUrl, filename, productCategory) {
  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "system",
        content: `You are a Chinese e-commerce creative director. Analyze this product ad image and write a detailed English prompt description capturing: visual composition, lighting style, color palette, background scene, product placement, any text/graphic elements, typography style, and overall aesthetic mood. Write as a reusable prompt that captures the STYLE and COMPOSITION — not the specific product. Be specific and concise. Output only the prompt, 60-100 words, no explanation.`,
      },
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: imageUrl } },
          { type: "text", text: `Product category: ${productCategory}. Describe this ad image as a style prompt.` },
        ],
      },
    ],
    max_tokens: 200,
  });
  return response.choices[0]?.message?.content?.trim() ?? "";
}

async function findImages(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await findImages(fullPath);
      results.push(...sub);
    } else if (IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      results.push(fullPath);
    }
  }
  return results;
}

async function main() {
  console.log("Reading existing knowledge base...");
  const kb = await readKB();

  console.log("Scanning images...");
  const allImages = await findImages(IMAGES_DIR);
  console.log(`Found ${allImages.length} images\n`);

  let processed = 0;
  let skipped = 0;
  let errors = 0;

  for (const imgPath of allImages) {
    const filename = path.basename(imgPath);
    const parentFolder = path.basename(path.dirname(imgPath));
    const deliverable = detectDeliverable(filename, parentFolder);
    // Use folder name as product category (strip leading numbers)
    const productCategory = parentFolder.replace(/^\d+/, "").trim();

    process.stdout.write(`[${processed + skipped + errors + 1}/${allImages.length}] ${parentFolder}/${filename.slice(0, 40)}... `);

    try {
      // Upload to fal.ai storage
      const imageUrl = await uploadToFal(imgPath);

      // Analyze with GPT-4o
      const description = await analyzeImage(imageUrl, filename, productCategory);
      if (!description) { console.log("EMPTY"); skipped++; continue; }

      // Save to KB
      if (!kb[deliverable]) kb[deliverable] = [];
      if (!kb[deliverable].includes(description)) {
        kb[deliverable] = [description, ...kb[deliverable]].slice(0, 100);
      }

      // Write after each image so progress is saved
      await writeKB(kb);

      console.log(`OK → ${deliverable}`);
      processed++;
    } catch (err) {
      console.log(`ERROR: ${err.message}`);
      errors++;
    }

    // Small delay to avoid rate limits
    await new Promise(r => setTimeout(r, 300));
  }

  console.log(`\nDone. Processed: ${processed}, Skipped: ${skipped}, Errors: ${errors}`);
  console.log("KB totals:", Object.fromEntries(Object.entries(kb).map(([k, v]) => [k, v.length])));
}

main().catch(console.error);
