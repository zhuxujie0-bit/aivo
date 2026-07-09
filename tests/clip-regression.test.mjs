import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("clip submit route creates deployable local highlight/remix jobs", async () => {
  const source = await read("src/app/api/clip/route.ts");

  assert.match(source, /const localJobId = `deferred-clip-\$\{randomUUID\(\)\}`/);
  assert.match(source, /type: "local-highlights"/);
  assert.match(source, /type: "local-multi-remix"/);
  assert.match(source, /provider: "local"/);

  assert.doesNotMatch(source, /submitAiClipping/);
  assert.doesNotMatch(source, /submitClipJob/);
  assert.doesNotMatch(source, /HEYGEN_CLIP_MODEL/);
  assert.doesNotMatch(source, /LOCAL_OPENAI_CLIP_MODEL/);
  assert.doesNotMatch(source, /saveLocalClipJob/);
  assert.doesNotMatch(source, /local-openai-clip/);
});

test("clip status route uses the new local highlight and remix generators", async () => {
  const source = await read("src/app/api/clip-status/route.ts");

  assert.match(source, /generateLocalClipPack/);
  assert.match(source, /generateLocalRemixClipPack/);
  assert.match(source, /generateDeferredHighlights/);
  assert.match(source, /generateDeferredMultiRemix/);
  assert.match(source, /title:\s*ctx\.title\?\.trim\(\)\s*\|\|\s*"多短视频混剪"/);
  assert.match(source, /used local smart highlight fallback/);

  assert.doesNotMatch(source, /generateOpenAIHighlightClips/);
  assert.doesNotMatch(source, /generateOpenAIMultiRemixClips/);
  assert.doesNotMatch(source, /getLocalClipJob/);
  assert.doesNotMatch(source, /markLocalClipJobDone/);
  assert.doesNotMatch(source, /markLocalClipJobFailed/);
  assert.doesNotMatch(source, /updateLocalClipJobProgress/);
  assert.doesNotMatch(source, /local-openai-clip/);
});

test("local clip pack exports the newer remix scorer pipeline", async () => {
  const source = await read("src/lib/local-clip-pack.ts");

  assert.match(source, /export interface GenerateLocalRemixClipPackArgs/);
  assert.match(source, /export async function generateLocalRemixClipPack/);
  assert.match(source, /gpt-4o-mini-transcribe/);
  assert.match(source, /chatCompletionWithFallback/);
  assert.match(source, /HighlightSnippet/);
  assert.match(source, /analyzeSource/);
});
