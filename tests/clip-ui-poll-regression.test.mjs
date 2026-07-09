import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("clip page prevents overlapping status polls while a long clip job is running", async () => {
  const source = await readFile("src/app/agent/clip/page.tsx", "utf8");

  assert.match(
    source,
    /pollInFlightRef/,
    "the clip page should track whether a status request is already in flight",
  );
  assert.match(
    source,
    /if \(pollInFlightRef\.current\) return;/,
    "the poller should skip interval ticks while the previous status request is still running",
  );
  assert.match(
    source,
    /pollInFlightRef\.current = false;/,
    "the in-flight guard must be cleared after each status request",
  );
});
