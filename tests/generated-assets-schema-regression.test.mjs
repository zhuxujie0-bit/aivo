import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("server startup creates generated assets before the capture sweeper starts", async () => {
  const instrumentation = await read("src/instrumentation.node.ts");
  const schema = await read("src/lib/generated-assets-schema.ts");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS generated_assets/i);
  assert.match(schema, /ALTER TABLE generated_assets[\s\S]*ADD COLUMN IF NOT EXISTS user_id TEXT/i);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS charge_reason TEXT/i);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS prompt_preview TEXT/i);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS meta JSONB/i);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ/i);
  assert.match(schema, /idx_generated_assets_user/);
  assert.match(schema, /idx_generated_assets_pending/);
  assert.match(instrumentation, /ensureGeneratedAssetsSchema/);
  assert.ok(instrumentation.indexOf("await ensureGeneratedAssetsSchema") < instrumentation.indexOf("started = true"));
});

test("homepage generation and asset gallery share the generated assets store", async () => {
  const generate = await read("src/app/api/generate-stream/route.ts");
  const galleryApi = await read("src/app/api/generations/route.ts");
  const assetPage = await read("src/app/agent/asset/page.tsx");
  assert.match(generate, /createPending/);
  assert.match(generate, /markDone/);
  assert.match(galleryApi, /listForUser/);
  assert.match(assetPage, /fetch\("\/api\/generations"\)/);
});
