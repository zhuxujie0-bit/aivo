import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("service media keyed mutex behavior suite passes", () => {
  const behaviorTest = fileURLToPath(
    new URL("service-media-keyed-mutex-behavior.test.ts", import.meta.url),
  );
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--test", behaviorTest],
    { encoding: "utf8", env },
  );

  assert.equal(
    result.status,
    0,
    [result.stdout, result.stderr].filter(Boolean).join("\n"),
  );
});
