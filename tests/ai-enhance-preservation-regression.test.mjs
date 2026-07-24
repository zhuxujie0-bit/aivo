import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("AI enhance workspace exposes preserve mode as the recommended default and labels Seedream as creative beta", async () => {
  const page = await read("src/app/agent/aiTool/upscale/page.tsx");

  assert.match(page, /enhanceMode/);
  assert.match(page, /保真超清/);
  assert.match(page, /质感增强 Beta/);
  assert.match(page, /mode:\s*enhanceMode/);
  assert.match(page, /产品轮廓.*Logo.*文字/);
});

test("canvas AI enhance remains preserve-first while creative enhancement is explicitly named", async () => {
  const page = await read("src/app/agent/inspiration/page.tsx");

  assert.match(page, /label: "AI超清"[\s\S]{0,500}mode: "preserve"/);
  assert.match(page, /label: "质感增强"[\s\S]{0,500}mode: "creative"/);
});

test("creative enhancement prepares alpha images for Seedream instead of silently bypassing the model", async () => {
  const route = await read("src/app/api/ai-tool/enhance/route.ts");

  assert.match(route, /prepareSeedreamReference/);
  assert.match(route, /flatten\(\{ background: "#ffffff" \}\)/);
  assert.doesNotMatch(route, /detectHighRiskProduct/);
  assert.match(route, /await enhanceWithSeedream\(seedreamReferenceUrl\)/);
});
