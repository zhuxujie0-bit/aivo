import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("storyboard stitching avoids ffmpeg installer dynamic module resolution", () => {
  const source = fs.readFileSync("src/lib/video-stitch.ts", "utf8");

  assert.doesNotMatch(
    source,
    /@ffmpeg-installer\/ffmpeg/,
    "Next cannot safely bundle the installer's runtime platform-package resolver",
  );
  assert.match(source, /const ffmpegInstallerPath = path\.join\(/);
  assert.match(source, /`\$\{process\.platform\}-\$\{process\.arch\}`/);
  assert.match(source, /ffmpegInstallerPath,/);
});
