// Import inspiration videos into the knowledge base using fal-ai/marlin
// Usage: node scripts/import-videos.mjs
//
// For each video: uploads to fal.ai storage → Marlin analyzes highlights →
// GPT-4o synthesizes a reusable video style prompt → saves to KB under "视频"

import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fal } from "@fal-ai/client";
import OpenAI from "openai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

// Load .env.local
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
const VIDEOS_DIR = path.join(ROOT, "inspiration/十个电商");
const VIDEO_EXTS = new Set([".mp4", ".mov", ".avi", ".webm", ".mkv"]);

async function readKB() {
  try {
    const raw = await fs.readFile(KB_PATH, "utf-8");
    return JSON.parse(raw);
  } catch { return {}; }
}

async function writeKB(kb) {
  await fs.writeFile(KB_PATH, JSON.stringify(kb, null, 2), "utf-8");
}

async function findVideos(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...await findVideos(fullPath));
    } else if (VIDEO_EXTS.has(path.extname(entry.name).toLowerCase())) {
      results.push(fullPath);
    }
  }
  return results;
}

async function uploadToFal(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".avi": "video/x-msvideo", ".mkv": "video/x-matroska" };
  const mime = mimeMap[ext] ?? "video/mp4";
  const buffer = await fs.readFile(filePath);
  const blob = new Blob([buffer], { type: mime });
  return await fal.storage.upload(blob);
}

async function analyzeWithMarlin(videoUrl) {
  const result = await fal.subscribe("fal-ai/marlin", {
    input: {
      video_url: videoUrl,
      prompt: "Describe the visual style, camera movements, lighting, product presentation techniques, color palette, pacing, and key highlight moments of this e-commerce product video ad.",
    },
    pollInterval: 3000,
  });
  return result.data;
}

async function synthesizeStylePrompt(marlinOutput, filename, productCategory) {
  const scene = marlinOutput?.scene ?? "";
  const events = (marlinOutput?.events ?? [])
    .map(e => `[${e.start.toFixed(1)}s-${e.end.toFixed(1)}s] ${e.text}`)
    .join("\n");

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: `You are a Chinese e-commerce video creative director. Based on a video analysis, write a concise English style prompt (60-100 words) describing the VIDEO STYLE and COMPOSITION TECHNIQUES that could be reused for future product video ads. Focus on: camera movement patterns, lighting style, product reveal techniques, pacing, color grading, scene transitions, and overall ad aesthetic. Do NOT describe the specific product — describe the STYLE only. Output only the prompt.`,
      },
      {
        role: "user",
        content: `Product category: ${productCategory}\nFilename: ${filename}\n\nMarlin scene analysis:\n${scene}\n\nKey moments:\n${events}`,
      },
    ],
    max_tokens: 200,
  });

  return response.choices[0]?.message?.content?.trim() ?? "";
}

async function main() {
  console.log("Reading existing knowledge base...");
  const kb = await readKB();

  console.log("Scanning videos...");
  const allVideos = await findVideos(VIDEOS_DIR);
  console.log(`Found ${allVideos.length} videos\n`);

  let processed = 0;
  let errors = 0;

  for (const videoPath of allVideos) {
    const filename = path.basename(videoPath);
    const parentFolder = path.basename(path.dirname(videoPath));
    const productCategory = parentFolder.replace(/^\d+/, "").trim();

    process.stdout.write(`[${processed + errors + 1}/${allVideos.length}] ${parentFolder}/${filename.slice(0, 40)}...\n  Uploading...`);

    try {
      const videoUrl = await uploadToFal(videoPath);
      process.stdout.write(" Analyzing with Marlin...");

      const marlinOutput = await analyzeWithMarlin(videoUrl);
      process.stdout.write(" Synthesizing style...");

      const stylePrompt = await synthesizeStylePrompt(marlinOutput, filename, productCategory);
      if (!stylePrompt) { console.log(" EMPTY"); errors++; continue; }

      if (!kb["视频"]) kb["视频"] = [];
      if (!kb["视频"].includes(stylePrompt)) {
        kb["视频"] = [stylePrompt, ...kb["视频"]].slice(0, 50);
      }

      await writeKB(kb);
      console.log(` OK\n  → ${stylePrompt.slice(0, 80)}...`);
      processed++;
    } catch (err) {
      console.log(` ERROR: ${err.message}`);
      errors++;
    }

    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`\nDone. Processed: ${processed}, Errors: ${errors}`);
  console.log("KB 视频 total:", kb["视频"]?.length ?? 0);
}

main().catch(console.error);
