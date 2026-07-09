import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("poster generate route resolves proxied upload URLs before image edit", async () => {
  const source = await readFile("src/app/api/generate/route.ts", "utf8");

  assert.match(
    source,
    /import \{ resolveInput \} from "@\/lib\/media-proxy"/,
    "generate route must import resolveInput so uploaded /api/m/... image URLs can be unsealed server-side",
  );

  assert.match(
    source,
    /resolveInput\(imageUrl\.trim\(\)\)/,
    "generate route must resolve a proxied imageUrl before passing it to image edit",
  );
});
