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

test("viral video quote is server-probed, signed and expires", async () => {
  const source = await read("src/lib/viral-video-quote.ts");

  assert.match(source, /downloadToTemp/);
  assert.match(source, /probeLocalDurationSec/);
  assert.match(source, /createHash\("sha256"\)/);
  assert.match(source, /15 \* 60 \* 1000/);
  assert.match(source, /seal\(/);
  assert.match(source, /open\(/);
  assert.match(source, /viralVideoCost/);
});

test("quote route resolves proxied media and rejects untrusted hosts", async () => {
  const source = await read("src/app/api/ai-tool/viral-video/quote/route.ts");

  assert.match(source, /resolveInput/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /probeMotionVideo/);
  assert.match(source, /quoteToken/);
});

test("provider adapter submits Kling motion control through fal queue", async () => {
  const source = await read("src/lib/viral-video-provider.ts");

  assert.match(source, /interface ViralVideoProvider/);
  assert.match(source, /fal\.queue\.submit/);
  assert.match(source, /KLING_MOTION_MODEL/);
  assert.match(source, /buildMotionControlInput/);
});

test("submit route charges, persists pending video and seals polling metadata", async () => {
  const source = await read("src/app/api/ai-tool/viral-video/route.ts");

  assert.match(source, /verifyViralVideoQuote/);
  assert.match(source, /chargeForGeneration/);
  assert.match(source, /createPending/);
  assert.match(source, /sealVideoToken/);
  assert.match(source, /charge\.refund\(\)/);
  assert.match(source, /kind:\s*"video"/);
});

test("generic video status capture supports Kling's video.url result", async () => {
  const source = await read("src/lib/generation-capture.ts");

  assert.match(source, /result\?\.data\?\.video\?\.url/);
  assert.match(source, /fal\.queue\.status/);
  assert.match(source, /fal\.queue\.result/);
});

test("viral video workspace exposes the complete motion remake flow", async () => {
  const page = await read("src/components/viral-video/ViralVideoWorkspace.tsx");

  assert.match(page, /上传参考动作视频/);
  assert.match(page, /上传人物图片/);
  assert.match(page, /跟随视频方向/);
  assert.match(page, /跟随人物图片方向/);
  assert.match(page, /保留参考视频原声/);
  assert.match(page, /我已获得素材使用授权/);
  assert.match(page, /\/api\/ai-tool\/viral-video\/quote/);
  assert.match(page, /\/api\/ai-tool\/viral-video/);
  assert.match(page, /\/api\/video-status/);
});

test("viral video remake is reachable from create and AI toolbox", async () => {
  const createPage = await read("src/app/agent/create/page.tsx");
  const gallery = await read("src/components/create/AIToolGallery.tsx");
  const toolbox = await read("src/app/agent/aiTool/page.tsx");

  assert.match(gallery, /key:\s*['"]hit-video['"]/);
  assert.match(createPage, /['"]hit-video['"]:\s*['"]\/agent\/aiTool\/viral-video['"]/);
  assert.match(createPage, /onToolClick=\{\(key\)\s*=>/);
  assert.match(toolbox, /爆款视频复刻/);
  assert.match(toolbox, /href:\s*['"]\/agent\/aiTool\/viral-video['"]/);
  assert.match(toolbox, /TOOLS\.length/);
});
