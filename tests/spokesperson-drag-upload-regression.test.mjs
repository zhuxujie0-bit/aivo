import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("spokesperson clip upload tile accepts dropped desktop videos", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");
  const avatarRowStart = source.indexOf("function AvatarRow");
  const avatarCardStart = source.indexOf("function AvatarCard");
  const avatarRow = source.slice(avatarRowStart, avatarCardStart);
  const avatarCard = source.slice(avatarCardStart);

  assert.ok(avatarRowStart > -1, "AvatarRow must exist");
  assert.ok(avatarCardStart > avatarRowStart, "AvatarCard must follow AvatarRow");
  assert.match(avatarRow, /handleClipDragOver/);
  assert.match(avatarRow, /event\.preventDefault\(\)/);
  assert.match(avatarRow, /event\.dataTransfer\.dropEffect\s*=\s*"copy"/);
  assert.match(avatarRow, /handleClipDrop/);
  assert.match(avatarRow, /event\.dataTransfer\.files/);
  assert.match(avatarRow, /onPickClip\(files\)/);
  assert.match(avatarRow, /window\.addEventListener\("drop", resetClipDrag\)/);
  assert.match(avatarRow, /window\.addEventListener\("dragend", resetClipDrag\)/);
  assert.match(avatarCard, /onDragOver=\{onDragOver\}/);
  assert.match(avatarCard, /onDrop=\{onDrop\}/);
  assert.match(source, /type="file"\s+accept="video\/\*"/);
});
