import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("service media runner behavior suite passes", () => {
  const behaviorTest = fileURLToPath(
    new URL("service-media-runner-behavior.test.ts", import.meta.url),
  );
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--test", behaviorTest],
    {
      encoding: "utf8",
      env: Object.fromEntries(
        Object.entries(process.env).filter(([key]) => key !== "NODE_TEST_CONTEXT"),
      ),
    },
  );

  assert.equal(
    result.status,
    0,
    [result.stdout, result.stderr].filter(Boolean).join("\n"),
  );
});
