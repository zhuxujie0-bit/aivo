import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cleanup, createVideoPoster, runFfmpeg, tempPath } from "../src/lib/ffmpeg-core";

test("creates a compact WebP preview for a rendered clip", async () => {
  const source = tempPath("mp4");
  const poster = tempPath("webp");

  try {
    const sourceResult = await runFfmpeg([
      "-y",
      "-loglevel", "error",
      "-f", "lavfi",
      "-i", "color=c=royalblue:s=1280x720:r=30",
      "-t", "1",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      source,
    ]);
    assert.equal(sourceResult.code, 0, sourceResult.stderr);

    await createVideoPoster(source, poster);
    const bytes = await readFile(poster);

    assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP");
    assert.ok(bytes.length > 100, "the preview must contain image data");
    assert.ok(bytes.length < 300_000, "the preview must stay lightweight");
  } finally {
    cleanup(source, poster);
  }
});
