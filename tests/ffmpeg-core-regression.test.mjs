import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync("src/lib/ffmpeg-core.ts", "utf8");

test("ffmpeg core probes candidate binaries instead of trusting existsSync", () => {
  assert.doesNotMatch(
    source,
    /if \(existsSync\(c\)\) return c;/,
    "ffmpeg core should not trust existsSync alone because deploy-time ffmpeg-static paths can still spawn ENOENT",
  );

  assert.match(
    source,
    /spawn\(bin,\s*\["-version"\]/,
    "ffmpeg core should probe each candidate by actually spawning -version",
  );

  assert.match(
    source,
    /for \(const c of candidates\) \{\s*if \(await probe\(c\)\) return/,
    "ffmpeg core should pick the first candidate that actually executes",
  );
});
