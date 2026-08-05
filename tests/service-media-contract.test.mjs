import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media contract exposes exactly the seven AIVOYA image operations", async () => {
  const contracts = await source("src/lib/service-media/contracts.ts");

  for (const operation of [
    "poster",
    "product_image",
    "scene_replace",
    "cutout",
    "upscale",
    "recolor",
    "image_translate",
  ]) {
    assert.match(contracts, new RegExp(`"${operation}"`));
  }

  assert.match(contracts, /Idempotency-Key/);
  assert.match(contracts, /INPUT_URL_NOT_ALLOWED/);
  assert.match(contracts, /IDEMPOTENCY_CONFLICT/);
  assert.match(contracts, /AIVO_SERVICE_ALLOWED_INPUT_HOSTS/);
  assert.match(contracts, /isSafePublicHttpsUrl/);
});

test("service media input URLs require an exact configured hostname", async () => {
  const contracts = await source("src/lib/service-media/contracts.ts");

  assert.match(contracts, /allowedHosts\.includes\(host\)/);
  assert.doesNotMatch(contracts, /host\.endsWith\(/);
});

test("service media auth is bearer-token only and requires a workspace", async () => {
  const auth = await source("src/lib/service-media/auth.ts");

  assert.match(auth, /AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.match(auth, /timingSafeEqual/);
  assert.match(auth, /AIVO_SERVICE_AUTH_INVALID/);
  assert.match(auth, /X-AIVO-Workspace/);
  assert.doesNotMatch(auth, /szyqai_auth/);
  assert.doesNotMatch(auth, /resolveActiveUserSession/);
});

test("service media runner uses a service ledger and never browser-user credits", async () => {
  const runner = await source("src/lib/service-media/runner.ts");
  const operations = await source("src/lib/service-media/operations.ts");

  assert.match(runner, /PROVIDER_NOT_CONFIGURED/);
  assert.match(runner, /PROVIDER_RATE_LIMITED/);
  assert.match(runner, /PROVIDER_REQUEST_FAILED/);
  assert.match(runner, /recordServiceMediaLedger/);
  assert.doesNotMatch(runner, /chargeForGeneration/);
  assert.doesNotMatch(operations, /runAiToolCharge/);
});
