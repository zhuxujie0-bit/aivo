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

test("service media auth uses account API keys and requires a workspace", async () => {
  const [auth, publicAuth, createRoute, statusRoute, cancelRoute, eventsRoute] = await Promise.all([
    source("src/lib/service-media/auth.ts"),
    source("src/lib/public-api/service-auth.ts"),
    source("src/app/api/v1/media/jobs/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/events/route.ts"),
  ]);

  const v1MediaAuthPath = [auth, createRoute, statusRoute, cancelRoute, eventsRoute].join("\n");
  assert.doesNotMatch(v1MediaAuthPath, /AIVO_INTERNAL_SERVICE_TOKEN|requireServiceAuth|AIVO_SERVICE_AUTH_INVALID/);
  assert.match(publicAuth, /startsWith\("aivo_live_"\)/);
  assert.match(publicAuth, /timingSafeEqual/);
  assert.match(auth, /requirePublicApiPrincipal\(headers\)/);
  assert.match(auth, /principal\.principalType !== "user"/);
  assert.match(auth, /X-AIVO-Workspace/);
  assert.match(createRoute, /await requireAccountMediaPrincipal\(request\.headers\)/);
  assert.match(createRoute, /requireAccountMediaWriteScope\(principal, command\.operation\)/);
  assert.match(statusRoute, /requirePublicApiScope\(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE\)/);
  assert.match(cancelRoute, /requireAccountMediaWriteScope\(principal, job\.operation\)/);
  assert.match(eventsRoute, /requirePublicApiScope\(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE\)/);
  assert.doesNotMatch(auth, /szyqai_auth/);
  assert.doesNotMatch(auth, /resolveActiveUserSession/);
});

test("service media runner charges account-key owner credits and never browser-user credits", async () => {
  const [runner, billing, store, operations] = await Promise.all([
    source("src/lib/service-media/runner.ts"),
    source("src/lib/service-media/billing.ts"),
    source("src/lib/service-media/store.ts"),
    source("src/lib/service-media/operations.ts"),
  ]);

  assert.match(runner, /PROVIDER_NOT_CONFIGURED/);
  assert.match(runner, /PROVIDER_RATE_LIMITED/);
  assert.match(runner, /PROVIDER_REQUEST_FAILED/);
  assert.match(runner, /recordServiceMediaLedger/);
  assert.match(billing, /getEffectiveCreditBalance\(job\.creditUserId\)/);
  assert.match(billing, /chargeCreditsFromSource\(/);
  assert.match(billing, /refundCreditsToSource\(/);
  assert.match(store, /api_client_id = \$1 AND workspace_id = \$2/);
  assert.match(store, /credit_state/);
  assert.doesNotMatch(runner, /chargeForGeneration/);
  assert.doesNotMatch(operations, /runAiToolCharge/);
});

test("AIVOYA catalog documents account-key billing without an internal service token", async () => {
  const catalog = await source("docs/aivoya-api-catalog.md");

  assert.match(catalog, /Key 所属 AIVO 账号的有效算力余额/);
  assert.doesNotMatch(catalog, /AIVO_INTERNAL_SERVICE_TOKEN/);
});
