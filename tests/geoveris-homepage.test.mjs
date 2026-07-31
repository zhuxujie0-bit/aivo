import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const html = await readFile(new URL("../public/chenyu-geo.html", import.meta.url), "utf8");

test("Geoveris homepage uses the approved diagnosis destination", () => {
  assert.match(html, /href="https:\/\/aigeo\.szyqai\.com\/"/);
  assert.doesNotMatch(html, /https:\/\/aigeo\.szyqai\.com\/geo\/home/);
});

test("Geoveris homepage local assets exist in public", async () => {
  const references = [...html.matchAll(/["'(](assets\/[^"'()]+)["')]/g)].map((match) => match[1]);
  assert.ok(references.length > 0);
  for (const reference of new Set(references)) {
    await assert.doesNotReject(() => readFile(new URL(`../public/${reference}`, import.meta.url)));
  }
});
