import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import test from "node:test";

const { downloadToTemp } = await import("../src/lib/ffmpeg-core.ts");

test("downloadToTemp reports incremental byte progress while a media response streams", async () => {
  const previousFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  globalThis.fetch = async () => new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode("abc"));
        controller.enqueue(encoder.encode("def"));
        controller.close();
      },
    }),
    { headers: { "content-length": "6" } },
  );

  const progress = [];
  let output = "";
  try {
    output = await downloadToTemp("https://media.example.test/source.mp4", "mp4", {
      onProgress: (received, total) => progress.push([received, total]),
    });
    assert.equal((await readFile(output)).toString(), "abcdef");
    assert.deepEqual(progress, [[3, 6], [6, 6]]);
  } finally {
    globalThis.fetch = previousFetch;
    if (output) await rm(output, { force: true });
  }
});
