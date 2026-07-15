import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

async function loadTypeScriptModule(relativePath) {
  const source = await read(relativePath);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: relativePath,
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, "utf8").toString("base64")}#${Date.now()}-${Math.random()}`;
  return import(moduleUrl);
}

test("motion control maps Aivo inputs to Kling 3.0", async () => {
  const { buildMotionControlInput, KLING_MOTION_MODEL } =
    await loadTypeScriptModule("src/lib/viral-video-motion.ts");

  assert.equal(KLING_MOTION_MODEL, "fal-ai/kling-video/v3/standard/motion-control");
  assert.deepEqual(buildMotionControlInput({
    imageUrl: "https://v3.fal.media/person.png",
    videoUrl: "https://v3.fal.media/motion.mp4",
    orientation: "video",
    keepOriginalSound: true,
    prompt: "  keep a natural expression  ",
  }), {
    image_url: "https://v3.fal.media/person.png",
    video_url: "https://v3.fal.media/motion.mp4",
    character_orientation: "video",
    keep_original_sound: true,
    prompt: "keep a natural expression",
  });
});

test("viral video duration and cost use server billing rules", async () => {
  const { validateMotionDuration, viralVideoCost } =
    await loadTypeScriptModule("src/lib/viral-video-motion.ts");

  assert.equal(validateMotionDuration(3), 3);
  assert.equal(validateMotionDuration(30), 30);
  assert.throws(() => validateMotionDuration(2.99), /3-30/);
  assert.throws(() => validateMotionDuration(30.01), /3-30/);
  assert.equal(viralVideoCost(12.1), 260);
});
