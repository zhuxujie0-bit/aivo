import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("LLM provider defaults use GPT-5.5 as the primary OpenAI model", async () => {
  const source = await read("src/lib/llm-config.ts");
  const baseMigration = await read("supabase/migrations/0013_admin_llm_v2.sql");
  const repairMigration = await read("supabase/migrations/0024_llm_provider_openai_default.sql");
  const page = await read("src/app/admin/llm-config/page.tsx");

  for (const text of [source]) {
    assert.match(text, /openai-local/);
    assert.match(text, /OpenAI Local/);
    assert.match(text, /https:\/\/api\.openai\.com\/v1/);
    assert.match(text, /gpt-5\.5/);
    assert.match(text, /OPENAI_API_KEY/);
  }

  for (const text of [baseMigration, repairMigration]) {
    assert.match(text, /openai-local/);
    assert.match(text, /OpenAI Local/);
    assert.match(text, /https:\/\/api\.openai\.com\/v1/);
    assert.match(text, /OPENAI_API_KEY/);
  }

  assert.doesNotMatch(source, /deepseek-v4-pro/);
  assert.doesNotMatch(baseMigration, /deepseek-v4-pro/);

  assert.match(page, /OpenAI Local/);
  assert.match(page, /https:\/\/api\.openai\.com\/v1/);
  assert.match(page, /gpt-5\.5/);
  assert.match(page, /OPENAI_API_KEY/);
});
