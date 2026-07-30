import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("storyboard video marks stitching errors as retryable SSE failures", async () => {
  const route = await read("src/app/api/storyboard-video/route.ts");

  assert.match(route, /function storyboardStitchError/);
  assert.match(route, /event:\s*"error",\s*stage:\s*"stitching",\s*retryable:\s*true/);
  assert.match(route, /视频片段已生成，但视频拼接服务不可用/);
  assert.match(route, /检查 FFmpeg 配置/);
});

test("storyboard frames retain a stitching failure and expose a retry action", async () => {
  const page = await read("src/app/agent/inspiration/page.tsx");

  assert.match(page, /filmError\?:\s*string/);
  assert.match(page, /filmError:\s*errMsg/);
  assert.match(page, /filmError:\s*undefined/);
  assert.match(page, /拼接失败，请重试/);
  assert.match(page, /重试逐镜出片/);
});
