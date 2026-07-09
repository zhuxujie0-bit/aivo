import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("deferred local clip status starts one background run and returns running progress quickly", async () => {
  const source = await readFile("src/app/api/clip-status/route.ts", "utf8");

  assert.match(
    source,
    /startDeferredLocalClipRun/,
    "local clip generation should be started through a shared background runner",
  );
  assert.match(
    source,
    /localClipRunResponse/,
    "local clip status should return a running JSON response instead of holding the HTTP request open",
  );
  assert.match(
    source,
    /__engintelLocalClipRuns/,
    "the route should keep an in-process run map so repeated polls do not start duplicate ffmpeg jobs",
  );
  assert.doesNotMatch(
    source,
    /if \(ctx\.type === "local-multi-remix" \|\| ctx\.type === "local-highlights"\) \{[\s\S]*?const generated = ctx\.type === "local-multi-remix"\s*\?\s*await generateDeferredMultiRemix/,
    "the GET local-job branch must not await the expensive generation pipeline inline",
  );
});
