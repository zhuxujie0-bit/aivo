import assert from "node:assert/strict";
import test from "node:test";
import { access, readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("my assets keeps the current creation groups and routes outputs into them", async () => {
  const source = await read("src/app/agent/asset/page.tsx");

  assert.match(source, /type AssetTab = "creative" \| "aiTool" \| "digitalHuman" \| "clip"/);
  assert.match(source, /t\("创意", "Creative"\)/);
  assert.match(source, /t\("AI工具", "AI Tools"\)/);
  assert.match(source, /t\("数字人", "Digital Human"\)/);
  assert.match(source, /t\("视频剪辑", "Video Editing"\)/);
  assert.match(source, /agent-aiTool-product-image-translate/);
  assert.match(source, /agent-spokesperson/);
});

test("creative histories provide direct responsive creation entries", async () => {
  const source = await read("src/app/agent/asset/page.tsx");

  assert.match(source, /const openCreativeWorkspace = \(mode: CreativeFilter\) => \{\s*router\.push\(`\/agent\/inspiration\?from=create&mode=\$\{mode\}`\);/);
  assert.match(source, /t\("产品图", "Product Image"\)/);
  assert.match(source, /t\("产品视频", "Product Video"\)/);
  assert.match(source, /aspectRatio:\s*"1 \/ 1"/);
  assert.match(source, /\{renderCreativeEntry\(\)\}/);
  assert.match(source, /href="\/agent\/create"/);
  assert.match(source, /openCreativeWorkspace\("video"\)/);
});

test("creative project history uses the shared asset-project collector", async () => {
  await access(new URL("src/lib/asset-projects.ts", root));
  const source = await read("src/app/agent/asset/page.tsx");

  assert.match(source, /collectProjectAssets/);
  assert.match(source, /projectHasMedia/);
  assert.match(source, /legacyGenerationToProjectData/);
});
