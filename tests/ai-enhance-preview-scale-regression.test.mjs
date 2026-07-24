import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const page = fs.readFileSync(
  path.join(process.cwd(), "src/app/agent/aiTool/upscale/page.tsx"),
  "utf8",
);

test("AI enhance result preview is bounded without reducing downloads", () => {
  assert.match(page, /maxWidth:\s*isMobile \? "90%" : "75%"/);
  assert.match(page, /maxHeight:\s*isMobile \? "90%" : "75%"/);
  assert.match(page, /objectFit:\s*"contain"/);
  assert.match(page, /downloadGeneratedImage\(\{\s*url:\s*result/);
});
