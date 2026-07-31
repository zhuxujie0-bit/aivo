import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("clip submit route creates deployable local highlight/remix jobs", async () => {
  const source = await read("src/app/api/clip/route.ts");

  assert.match(source, /const localJobId = `deferred-clip-\$\{randomUUID\(\)\}`/);
  assert.match(source, /type: "local-highlights"/);
  assert.match(source, /type: "local-multi-remix"/);
  assert.match(source, /provider: "local"/);

  assert.doesNotMatch(source, /submitAiClipping/);
  assert.doesNotMatch(source, /submitClipJob/);
  assert.doesNotMatch(source, /HEYGEN_CLIP_MODEL/);
  assert.doesNotMatch(source, /LOCAL_OPENAI_CLIP_MODEL/);
  assert.doesNotMatch(source, /saveLocalClipJob/);
  assert.doesNotMatch(source, /local-openai-clip/);
});

test("large private clip uploads create durable jobs without changing legacy sources", async () => {
  const source = await read("src/app/api/clip/route.ts");

  assert.match(source, /clipUploadId/);
  assert.match(source, /clipUploadIds/);
  assert.match(source, /createClipLargeJob/);
  assert.match(source, /getClipUploadForUser/);
  assert.match(source, /assertClipSourceSet/);
  assert.match(source, /large-clip-/);
  assert.match(source, /resolveActiveUserSession/);
  assert.doesNotMatch(source, /importPublicClipVideo/);
  assert.doesNotMatch(source, /queuePublicClipImport/);
});

test("clip status route uses the new local highlight and remix generators", async () => {
  const source = await read("src/app/api/clip-status/route.ts");

  assert.match(source, /generateLocalClipPack/);
  assert.match(source, /generateLocalRemixClipPack/);
  assert.match(source, /generateDeferredHighlights/);
  assert.match(source, /generateDeferredMultiRemix/);
  assert.match(source, /title:\s*ctx\.title\?\.trim\(\)\s*\|\|\s*"多短视频混剪"/);
  assert.match(source, /used local smart highlight fallback/);

  assert.doesNotMatch(source, /generateOpenAIHighlightClips/);
  assert.doesNotMatch(source, /generateOpenAIMultiRemixClips/);
  assert.doesNotMatch(source, /getLocalClipJob/);
  assert.doesNotMatch(source, /markLocalClipJobDone/);
  assert.doesNotMatch(source, /markLocalClipJobFailed/);
  assert.doesNotMatch(source, /updateLocalClipJobProgress/);
  assert.doesNotMatch(source, /local-openai-clip/);
});

test("local clip jobs keep running in development when local Postgres is unavailable", async () => {
  const [submitSource, statusSource, pageSource, runtimeSource] = await Promise.all([
    read("src/app/api/clip/route.ts"),
    read("src/app/api/clip-status/route.ts"),
    read("src/app/agent/clip/page.tsx"),
    read("src/lib/local-clip-runtime.ts"),
  ]);

  // Development needs a runnable fallback when the optional local Postgres
  // process is not running. Production remains database-backed.
  assert.match(submitSource, /isLocalClipRuntimeFallbackEnabled/);
  assert.match(submitSource, /registerLocalClipRuntimeJob/);
  assert.match(statusSource, /getLocalClipRuntimeJob/);
  assert.match(statusSource, /runtimeJob/);
  assert.match(runtimeSource, /process\.env\.NODE_ENV === "development"/);

  // A server error must end the client poll instead of pinning the UI at 8%.
  assert.doesNotMatch(pageSource, /if \(!res\.ok\) return; \/\/ 瞬时错误/);
  assert.match(pageSource, /if \(!res\.ok\) \{[\s\S]*setJobStatus\("failed"\);[\s\S]*stopPolling\(\);/);
});

test("clip polling bounds requests and only fails its active job", async () => {
  const source = await read("src/app/agent/clip/page.tsx");
  const pollSource = source.slice(source.indexOf("const poll = useCallback("), source.indexOf("function startPolling"));

  // A hung status fetch must not hold the interval's in-flight lock forever.
  assert.match(pollSource, /const controller = new AbortController\(\);/);
  assert.match(pollSource, /window\.setTimeout\(\(\) => controller\.abort\(\), 20_000\)/);
  assert.match(pollSource, /fetch\(`\/api\/clip-status\?id=\$\{encodeURIComponent\(id\)\}`, \{ signal: controller\.signal \}\)/);
  assert.match(pollSource, /finally \{[\s\S]*window\.clearTimeout\(timeoutId\);/);

  // An older request must not make the newly submitted job terminal.
  const staleGuard = pollSource.indexOf("if (jobIdRef.current !== id) return;");
  assert.ok(staleGuard >= 0);
  assert.ok(staleGuard < pollSource.indexOf("if (!res.ok)"));

  // Network and timeout failures must visibly fail and end the current poll.
  assert.match(
    pollSource,
    /catch \{[\s\S]*if \(jobIdRef\.current !== id\) return;[\s\S]*setJobStatus\("failed"\);[\s\S]*setJobMessage\([\s\S]*timed out or hit a network error[\s\S]*stopPolling\(\);/,
  );
});

test("local clip pack exports the newer remix scorer pipeline", async () => {
  const source = await read("src/lib/local-clip-pack.ts");

  assert.match(source, /export interface GenerateLocalRemixClipPackArgs/);
  assert.match(source, /export async function generateLocalRemixClipPack/);
  assert.match(source, /gpt-4o-mini-transcribe/);
  assert.match(source, /chatCompletionWithFallback/);
  assert.match(source, /HighlightSnippet/);
  assert.match(source, /analyzeSource/);
});

test("ffmpeg core falls back to the bundled installer binary when ffmpeg-static is absent", async () => {
  const source = await read("src/lib/ffmpeg-core.ts");
  assert.match(source, /@ffmpeg-installer/);
  assert.match(source, /ffmpegInstallerPath/);
  assert.match(source, /process\.platform/);
  assert.doesNotMatch(source, /require\("@ffmpeg-installer\/ffmpeg"\)/);
});

test("background video sweeper leaves local clip jobs to the clip-status runner", async () => {
  const source = await read("src/lib/generation-capture.ts");
  assert.match(source, /local-smart-clip-pack/);
});

test("local clip packs validate rendered media and expose real processing progress", async () => {
  const pack = await read("src/lib/local-clip-pack.ts");
  const status = await read("src/app/api/clip-status/route.ts");
  const page = await read("src/app/agent/clip/page.tsx");

  assert.match(pack, /validateRenderedClip/, "a rendered file must be validated before it can be uploaded");
  assert.match(pack, /onProgress\?:/, "the renderer must expose real work-stage progress to the job route");
  assert.match(status, /const onProgress = \(event: ClipProgressEvent\)/, "the deferred job must forward renderer progress");
  assert.match(status, /generateDeferredMultiRemix\(args\.ctx, args\.requestedClipCount, onProgress\)/);
  assert.doesNotMatch(
    page,
    /setProgress\(\(current\) => Math\.max\(current, 8\)\)/,
    "the browser must not invent an 8% processing progress value",
  );
  assert.match(pack, /const clipStart = 38 \+ \(index \/ clipCount\) \* 54/, "each clip must own a monotonic progress range");
  assert.doesNotMatch(pack, /92 \+ \(\(index \+ 1\) \/ clipCount\) \* 6/, "saving an early clip must not report progress beyond later rendering work");
  assert.doesNotMatch(status, /progress:\s*78,\s*\n\s*phase:\s*"reviewing"/, "post-render review must not lower already-reported renderer progress");
});

test("local clip results include a lightweight WebP preview instead of a blank video card", async () => {
  const pack = await read("src/lib/local-clip-pack.ts");

  assert.match(pack, /createVideoPoster\(merged, poster\)/);
  assert.match(pack, /uploadFile\(poster, "image\/webp"\)/);
  assert.match(pack, /thumbnailUrl,\s*\n\s*videoUrl,/);
});
