import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("clip deployment no longer depends on the legacy local python pipeline", async () => {
  const clipRoute = await readFile("src/app/api/clip/route.ts", "utf8");
  const clipStatusRoute = await readFile("src/app/api/clip-status/route.ts", "utf8");
  const clipPack = await readFile("src/lib/local-clip-pack.ts", "utf8");
  const ignoreFile = await readFile(".vercelignore", "utf8");

  const activeIgnoreRules = ignoreFile
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

  assert.doesNotMatch(
    clipRoute,
    /local-openai-clip|saveLocalClipJob|LOCAL_OPENAI_CLIP_MODEL|local_clip_pipeline\.py|submitClipJob|submitAiClipping|HEYGEN_CLIP_MODEL/,
    "clip submit route must use the deployable local/highlight pipeline instead of legacy python or provider submit runners",
  );

  assert.match(
    clipRoute,
    /type: "local-highlights"/,
    "single-video clip jobs must be persisted as local highlight jobs",
  );

  assert.match(
    clipRoute,
    /type: "local-multi-remix"/,
    "multi-video clip jobs must be persisted as local remix jobs",
  );

  assert.doesNotMatch(
    clipStatusRoute,
    /generateOpenAIHighlightClips|generateOpenAIMultiRemixClips|getLocalClipJob|markLocalClipJobDone|markLocalClipJobFailed|local_clip_pipeline\.py/,
    "clip status route must not depend on legacy local-openai job state or the python pipeline",
  );

  assert.match(
    clipStatusRoute,
    /generateLocalClipPack/,
    "clip status route must keep the local smart highlight fallback",
  );

  assert.match(
    clipStatusRoute,
    /generateDeferredHighlights/,
    "clip status route must generate single-video local highlight jobs",
  );

  assert.match(
    clipStatusRoute,
    /generateLocalRemixClipPack/,
    "clip status route must use the new local remix generator for multi-video jobs",
  );

  assert.match(
    clipPack,
    /generateLocalRemixClipPack/,
    "the deployable local clip pack library must include the remix generator",
  );

  assert.ok(
    !activeIgnoreRules.includes("/scripts/") && !activeIgnoreRules.includes("scripts/"),
    ".vercelignore may keep scripts/, but clip deployment must no longer require local_clip_pipeline.py to exist in production",
  );
});
