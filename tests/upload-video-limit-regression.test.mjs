import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function importFalMediaWithStubbedAlias() {
  const source = await readFile(new URL("src/lib/fal-media.ts", root), "utf8");
  const transformed = source.replace(
    'import { isAllowedImageHost } from "@/lib/url-allowlist";',
    "const isAllowedImageHost = () => true;",
  );
  const dir = await mkdtemp(path.join(tmpdir(), "aivo-fal-media-"));
  const modulePath = path.join(dir, "fal-media.ts");
  await writeFile(modulePath, transformed);
  return import(`${pathToFileURL(modulePath).href}?t=${Date.now()}`);
}

test("shared upload validation accepts digital-human clips up to 200MiB", async () => {
  const { validateMedia } = await importFalMediaWithStubbedAlias();

  assert.deepEqual(validateMedia("video/mp4", 138_998_145), {
    ok: true,
    kind: "video",
  });
  assert.deepEqual(validateMedia("video/mp4", 200 * 1024 * 1024 + 1), {
    ok: false,
    kind: "video",
    error: "video too large: 209715201 bytes (max 209715200)",
  });
});
