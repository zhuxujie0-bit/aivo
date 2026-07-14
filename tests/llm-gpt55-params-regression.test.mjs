import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const llmUrl = new URL("../src/lib/llm.ts", import.meta.url);

test("gpt-5.5 requests omit custom temperature and use max_completion_tokens", async () => {
  const llm = await readFile(llmUrl, "utf8");

  assert.match(llm, /function isGpt55Model/);
  assert.match(llm, /delete normalized\.temperature/);
  assert.match(llm, /normalized\.max_completion_tokens = normalized\.max_tokens/);
  assert.match(llm, /delete normalized\.max_tokens/);
  assert.match(llm, /normalizeParamsForModel\(params, p\.model, isOpenAIHost\)/);
});
