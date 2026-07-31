import assert from "node:assert/strict";
import test from "node:test";
import {
  CLIP_MAX_UPLOAD_BYTES,
  CLIP_MULTIPART_PART_BYTES,
  assertClipPartNumber,
  assertClipSourceSet,
  assertClipSourceSize,
  multipartPartCount,
} from "@/lib/clip-large-upload-contract";

test("allows one 10 GiB clip source and plans 64 MiB parts", () => {
  assert.doesNotThrow(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES));
  assert.equal(multipartPartCount(CLIP_MAX_UPLOAD_BYTES), 160);
  assert.equal(CLIP_MULTIPART_PART_BYTES, 64 * 1024 * 1024);
});

test("rejects a source or remix aggregate above 10 GiB", () => {
  assert.throws(() => assertClipSourceSize(CLIP_MAX_UPLOAD_BYTES + 1), /10 GiB/);
  assert.throws(
    () =>
      assertClipSourceSet(
        [
          { id: "one", bytes: 6 * 1024 ** 3 },
          { id: "two", bytes: 5 * 1024 ** 3 },
        ],
        "multi",
      ),
    /合计/,
  );
});

test("rejects multipart part numbers outside the planned upload", () => {
  const fiveParts = 5 * CLIP_MULTIPART_PART_BYTES;
  assert.doesNotThrow(() => assertClipPartNumber(5, fiveParts));
  assert.throws(() => assertClipPartNumber(0, fiveParts), /分片编号/);
  assert.throws(() => assertClipPartNumber(6, fiveParts), /分片编号/);
});

test("requires one source for single mode and two to ten for multi mode", () => {
  assert.throws(
    () => assertClipSourceSet([{ id: "one", bytes: 1024 }], "multi"),
    /至少 2 个/,
  );
  assert.throws(
    () =>
      assertClipSourceSet(
        [
          { id: "one", bytes: 1024 },
          { id: "two", bytes: 1024 },
        ],
        "single",
      ),
    /只能包含 1 个/,
  );
});
