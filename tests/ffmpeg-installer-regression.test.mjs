import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

test("storyboard stitching prefers the installed platform ffmpeg binary", () => {
  const source = fs.readFileSync("src/lib/video-stitch.ts", "utf8");

  assert.ok(fs.existsSync(ffmpegInstaller.path), "expected the platform ffmpeg binary to exist");
  assert.match(source, /@ffmpeg-installer\/ffmpeg/);
  assert.match(source, /ffmpegInstaller\.path/);
});
