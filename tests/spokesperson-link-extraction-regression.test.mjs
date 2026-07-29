import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Douyin links bind resolved media to the job before transcription", async () => {
  const [page, extractVideo, extractScript, jobs] = await Promise.all([
    read("src/app/agent/spokesperson/page.tsx"),
    read("src/app/api/extract-video/route.ts"),
    read("src/app/api/extract-script/route.ts"),
    read("src/lib/spokesperson-jobs.ts"),
  ]);

  assert.match(page, /postJSON<\{ videoUrl: string \}>\("\/api\/extract-video", \{\s*url: link\.trim\(\),\s*jobId,/s);
  assert.match(page, /postSpokespersonStageUntilReady<\{ script: string \}>\(\s*"\/api\/extract-script"/s);
  assert.doesNotMatch(page, /链接解析后的素材暂不支持直接识别/);
  assert.match(page, /label: t\("🔗 抖音链接", "🔗 Douyin link"\)/);

  assert.match(extractVideo, /resolveActiveUserSession\(req\)/);
  assert.match(extractVideo, /if \(!jobId\)/);
  assert.match(extractVideo, /bindSpokespersonSourceMedia\(jobId, session\.userId, raw, videoUrl\)/);

  assert.match(extractScript, /job\.inputs\.sourceMediaUrl/);
  assert.match(jobs, /sourceMediaUrl\?: string/);
  assert.match(jobs, /export async function bindSpokespersonSourceMedia/);
});
