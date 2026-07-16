import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function loadTypeScriptModule(path) {
  const source = await read(path);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  const encoded = Buffer.from(transpiled.outputText, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}#${Date.now()}-${Math.random()}`);
}

test("Fal Qwen voice handles are encrypted, authenticated, and host checked", async () => {
  const source = await read("src/lib/fal-qwen-voice.ts");

  assert.match(source, /FAL_QWEN_VOICE_PREFIX\s*=\s*"fal-qwen:"/);
  assert.match(source, /seal\(embeddingUrl\)/);
  assert.match(source, /open\(token\)/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /isAllowedConfiguredMediaUrl/);
  assert.doesNotMatch(source, /Buffer\.from\(embeddingUrl\).*base64url/s);
});

test("voice-handle encryption rejects a tampered token", async () => {
  process.env.MEDIA_PROXY_SECRET = "qwen-voice-handle-regression-secret";
  const { seal, open } = await loadTypeScriptModule("src/lib/seal.ts");
  const token = seal("https://fal.media/example/voice.safetensors");

  assert.equal(open(token), "https://fal.media/example/voice.safetensors");
  const index = Math.floor(token.length / 2);
  const replacement = token[index] === "A" ? "B" : "A";
  const tampered = `${token.slice(0, index)}${replacement}${token.slice(index + 1)}`;
  assert.equal(open(tampered), null);
});
