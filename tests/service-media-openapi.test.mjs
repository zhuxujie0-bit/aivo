import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media OpenAPI contract documents every public job route without provider details", async () => {
  const [spec, route] = await Promise.all([
    source("src/lib/service-media/openapi.ts"),
    source("src/app/api/v1/openapi.json/route.ts"),
  ]);

  assert.match(spec, /openapi:\s*["']3\.1\.0["']/);
  for (const operation of [
    "poster",
    "product_image",
    "scene_replace",
    "cutout",
    "upscale",
    "recolor",
    "image_translate",
  ]) {
    assert.match(spec, new RegExp(operation));
  }
  assert.match(spec, /bearerAuth/);
  assert.match(spec, /workspaceHeader/);
  assert.match(spec, /Idempotency-Key/);
  assert.match(spec, /\/api\/v1\/media\/jobs/);
  assert.match(spec, /\/api\/v1\/media\/jobs\/\{id\}/);
  assert.match(spec, /\/api\/v1\/media\/jobs\/\{id\}\/cancel/);
  assert.match(spec, /\/api\/v1\/media\/jobs\/\{id\}\/events/);
  assert.match(spec, /oneOf/);
  for (const operation of [
    "poster",
    "product_image",
    "scene_replace",
    "cutout",
    "upscale",
    "recolor",
    "image_translate",
  ]) {
    assert.match(spec, new RegExp(`operation: ["']${operation}["']`));
  }
  assert.match(spec, /const:\s*operation/);
  assert.match(spec, /required:\s*\["prompt", "input_urls"\]/);
  assert.match(spec, /required:\s*\["target_language", "input_urls"\]/);
  assert.match(spec, /minItems:\s*1/);
  assert.match(route, /AIVO_OPENAPI_DOCS_ENABLED/);
  assert.match(route, /DOCS_DISABLED/);
  assert.doesNotMatch(spec, /FAL_KEY|OPENAI_API_KEY|HEYGEN_API_KEY|provider_job/i);
});

test("Swagger UI is same-origin, opt-in, and never ships an embedded service token", async () => {
  const [page, client] = await Promise.all([
    source("src/app/api/v1/docs/page.tsx"),
    source("src/app/api/v1/docs/swagger-client.tsx"),
  ]);

  assert.match(page, /AIVO_OPENAPI_DOCS_ENABLED/);
  assert.match(page, /notFound/);
  assert.match(client, /swagger-ui-react/);
  assert.match(client, /\/api\/v1\/openapi\.json/);
  assert.match(client, /persistAuthorization=\{false\}/);
  assert.doesNotMatch(client, /AIVO_INTERNAL_SERVICE_TOKEN\s*[:=]/);
});

test("Swagger UI keeps a TypeScript declaration in the development toolchain", async () => {
  const packageJson = JSON.parse(await source("package.json"));

  assert.equal(packageJson.devDependencies["@types/swagger-ui-react"], "5.18.0");
});

test("DEV provisioning is manual, secret-backed, and only performs a non-billable smoke check", async () => {
  const workflow = await source(".github/workflows/provision-aivoya-service-dev.yml");

  assert.match(workflow, /^\s*workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^\s*push:/m);
  assert.match(workflow, /secrets\.AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.match(workflow, /secrets\.ECS_KNOWN_HOSTS/);
  assert.match(workflow, /refs\/heads\/dev/);
  assert.match(workflow, /clear_allowed_input_hosts/);
  assert.match(workflow, /sql\/0032_service_media_jobs\.sql/);
  assert.match(workflow, /require\(["']pg["']\)/);
  assert.match(workflow, /pm2 reload engintel-dev --update-env/);
  assert.match(workflow, /JOB_NOT_FOUND/);
  assert.doesNotMatch(workflow, /console\.(?:log|error).*AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.doesNotMatch(workflow, /ssh-keyscan/);
  assert.doesNotMatch(workflow, /POST \/api\/v1\/media\/jobs/);
});

test("AIVOYA handoff catalogue identifies the gated OpenAPI and Swagger endpoints", async () => {
  const catalogue = await source("docs/aivoya-api-catalog.md");

  assert.match(catalogue, /\/api\/v1\/openapi\.json/);
  assert.match(catalogue, /\/api\/v1\/docs/);
  assert.match(catalogue, /AIVO_OPENAPI_DOCS_ENABLED/);
});
