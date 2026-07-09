import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("admin pages do not import shared UI from another app page", async () => {
  const packagesPage = await readFile("src/app/admin/packages/page.tsx", "utf8");
  const usersPage = await readFile("src/app/admin/users/page.tsx", "utf8");

  assert.match(
    packagesPage,
    /import \{ OrderStatus \} from "@\/components\/Admin\/OrderStatus";/,
    "shared admin order badge should come from the component module, not an app page",
  );
  assert.doesNotMatch(
    packagesPage,
    /@\/app\/admin\/users\/page/,
    "app pages must not import helpers from other app pages",
  );
  assert.doesNotMatch(
    usersPage,
    /export function OrderStatus/,
    "Next app page files cannot export arbitrary components",
  );
});

test("user center page keeps avatar event constant private to the page module", async () => {
  const source = await readFile("src/app/agent/userCenter/page.tsx", "utf8");

  assert.match(source, /const AVATAR_CHANGED_EVENT = "engintel:avatar-changed";/);
  assert.doesNotMatch(
    source,
    /export const AVATAR_CHANGED_EVENT/,
    "Next app page files cannot export arbitrary constants",
  );
});

test("clip source uses the dynamic ffmpeg runner instead of a stale FFMPEG constant", async () => {
  const source = await readFile("src/lib/clip-source.ts", "utf8");

  assert.match(source, /import \{ runFfmpeg, parseDurationSec \} from "@\/lib\/ffmpeg-core";/);
  assert.doesNotMatch(source, /import \{ FFMPEG,/);
  assert.doesNotMatch(source, /spawn\(FFMPEG/);
  assert.doesNotMatch(source, /runCommand\(FFMPEG/);
});
