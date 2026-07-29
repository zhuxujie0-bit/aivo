import assert from "node:assert/strict";
import test from "node:test";
import { normalizeImageReferences } from "../src/lib/generation-reference";

test("a single reference supplied through imageUrls still selects image editing", () => {
  const reference = "https://example.com/metal-bracket.png";

  assert.deepEqual(normalizeImageReferences(undefined, [reference]), {
    primary: reference,
    references: [reference],
    mode: "single",
  });
});

test("a single legacy imageUrl and several uploaded references select the right generation mode", () => {
  const bracket = "https://example.com/metal-bracket.png";
  const sideView = "https://example.com/metal-bracket-side.png";

  assert.deepEqual(normalizeImageReferences(bracket, []), {
    primary: bracket,
    references: [bracket],
    mode: "single",
  });
  assert.deepEqual(normalizeImageReferences(undefined, [bracket, sideView]), {
    primary: bracket,
    references: [bracket, sideView],
    mode: "multiple",
  });
});

test("text-only requests remain text-to-image", () => {
  assert.deepEqual(normalizeImageReferences(undefined, []), {
    primary: undefined,
    references: [],
    mode: "none",
  });
});
