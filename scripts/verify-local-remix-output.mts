import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [firstSource, secondSource] = process.argv.slice(2);
if (!firstSource || !secondSource) {
  throw new Error("Usage: node --import tsx scripts/verify-local-remix-output.mts <video-one> <video-two>");
}

// This script is intentionally offline: the render must be valid before any
// production task can spend provider credits uploading or generating media.
delete process.env.OPENAI_AUDIO_API_KEY;
delete process.env.OPENAI_API_KEY;

const { generateLocalRemixClipPack } = await import("@/lib/local-clip-pack");
const { probeLocalDurationSec, runFfmpeg } = await import("@/lib/ffmpeg-core");

const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "aivo-remix-verify-"));
const copiedOutputs: string[] = [];
const progressEvents: Array<{ progress: number; phase: string; message: string }> = [];

try {
  const clips = await generateLocalRemixClipPack({
    videoUrls: [],
    localSourcePaths: [firstSource, secondSource],
    clipCount: 2,
    durationType: "30",
    aspectRatio: "portrait",
    title: "本地混剪验证",
    onProgress: (event) => {
      progressEvents.push(event);
      process.stdout.write(`[${event.progress}%] ${event.phase}: ${event.message}\n`);
    },
    uploadFile: async (file) => {
      const target = path.join(outputDir, `clip-${copiedOutputs.length + 1}.mp4`);
      await fs.copyFile(file, target);
      copiedOutputs.push(target);
      return pathToFileURL(target).toString();
    },
  });

  assert.equal(clips.length, 2, "must produce exactly two requested clips");
  assert.equal(copiedOutputs.length, 2, "must save two local output files");
  assert.ok(progressEvents.some((event) => event.phase === "rendering"), "must report rendering progress");
  assert.ok(progressEvents.some((event) => event.phase === "validating"), "must report validation progress");
  assert.ok(
    progressEvents.every((event, index) => index === 0 || event.progress >= progressEvents[index - 1].progress),
    "progress must never move backwards while a clip pack is rendering",
  );

  const fingerprints: string[] = [];
  for (let index = 0; index < copiedOutputs.length; index += 1) {
    const output = copiedOutputs[index];
    const duration = await probeLocalDurationSec(output);
    assert.ok(duration && duration >= 29, `clip ${index + 1} must be a real 30-second video`);
    const decoded = await runFfmpeg(["-v", "error", "-i", output, "-map", "0:v:0", "-frames:v", "1", "-f", "null", "-"]);
    assert.equal(decoded.code, 0, `clip ${index + 1} must be decodable`);

    const frame = path.join(outputDir, `clip-${index + 1}-middle.jpg`);
    const frameResult = await runFfmpeg([
      "-y", "-loglevel", "error", "-ss", "15", "-i", output,
      "-frames:v", "1", "-q:v", "2", frame,
    ]);
    assert.equal(frameResult.code, 0, `clip ${index + 1} must have a readable middle frame`);

    const data = await fs.readFile(output);
    fingerprints.push(createHash("sha256").update(data).digest("hex"));
    process.stdout.write(`CLIP_${index + 1}=${output}\nFRAME_${index + 1}=${frame}\nDURATION_${index + 1}=${duration.toFixed(2)}\n`);
  }

  assert.notEqual(fingerprints[0], fingerprints[1], "two requested variants must not be identical files");
  process.stdout.write(`OUTPUT_DIR=${outputDir}\nRESULT=PASS\n`);
} catch (error) {
  process.stderr.write(`OUTPUT_DIR=${outputDir}\nRESULT=FAIL\n${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
}
