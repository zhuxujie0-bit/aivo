import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("AI enhance workspace exposes one Seedream-only enhancement flow", async () => {
  const page = await read("src/app/agent/aiTool/upscale/page.tsx");

  assert.match(page, /Seedream 5\.0 Pro/);
  assert.match(page, /body:\s*JSON\.stringify\(\{ imageUrl \}\)/);
  assert.doesNotMatch(page, /enhanceMode/);
  assert.doesNotMatch(page, /保真超清/);
});

test("canvas AI enhance submits the Seedream enhancement route without a preserve mode", async () => {
  const page = await read("src/app/agent/inspiration/page.tsx");

  assert.match(page, /label: "AI超清"[\s\S]{0,500}\{ imageUrl: img\.url \}/);
  assert.doesNotMatch(page, /label: "质感增强"/);
});

test("AI enhance prepares alpha images for Seedream instead of silently bypassing the model", async () => {
  const route = await read("src/app/api/ai-tool/enhance/route.ts");

  assert.match(route, /prepareSeedreamReference/);
  assert.match(route, /flatten\(\{ background: "#ffffff" \}\)/);
  assert.doesNotMatch(route, /detectHighRiskProduct/);
  assert.match(route, /await enhanceWithSeedream\(seedreamReferenceUrl\)/);
  assert.doesNotMatch(route, /parseEnhanceMode/);
  assert.doesNotMatch(route, /preserveResponse/);
});
