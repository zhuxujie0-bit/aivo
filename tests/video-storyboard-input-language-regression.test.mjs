import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("video storyboard derives its script language from the customer brief", async () => {
  const route = await read("src/app/api/video-storyboard/route.ts");

  assert.match(route, /import\s*\{\s*detectLang\s*\}\s*from\s*["']@\/lib\/lang["']/);
  assert.match(route, /const scriptLanguage = detectLang\(brief\)/);
  assert.match(route, /language:\s*scriptLanguage/);
  assert.doesNotMatch(route, /language:\s*asStr\(body\.language\)/);
});

test("video output language does not overwrite the storyboard script language", async () => {
  const page = await read("src/app/agent/inspiration/page.tsx");

  assert.match(page, /handleGenerateStoryboard[\s\S]{0,1800}language:\s*detectLang\(userText\)/);
  assert.doesNotMatch(
    page,
    /label="语言"[\s\S]{0,1100}setOutputLang\(langMap\[val\]\s*\?\?\s*"中文"\)/,
  );
});
