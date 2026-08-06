import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

async function buildGeneratedOpenApiDocument() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "service-media-openapi-"));
  try {
    const [contractsSource, openapiSource] = await Promise.all([
      source("src/lib/service-media/contracts.ts"),
      source("src/lib/service-media/openapi.ts"),
    ]);
    const compilerOptions = {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
    };
    const contractsJs = ts.transpileModule(
      contractsSource.replace(
        'import { isSafePublicHttpsUrl } from "@/lib/url-guard";',
        "const isSafePublicHttpsUrl = () => true;",
      ),
      { compilerOptions },
    ).outputText;
    const openapiJs = ts.transpileModule(
      openapiSource.replace("@/lib/service-media/contracts", "./contracts.mjs"),
      { compilerOptions },
    ).outputText;

    await Promise.all([
      writeFile(path.join(tempDir, "contracts.mjs"), contractsJs),
      writeFile(path.join(tempDir, "openapi.mjs"), openapiJs),
    ]);
    const moduleUrl = pathToFileURL(path.join(tempDir, "openapi.mjs"));
    moduleUrl.searchParams.set("t", String(Date.now()));
    const module = await import(moduleUrl.href);
    return module.buildServiceMediaOpenApiDocument("https://aivo.example.test");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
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
  assert.match(spec, /bearerFormat:\s*["']AIVO account API key["']/);
  assert.match(spec, /Authorization:\s*Bearer aivo_live_/);
  assert.match(spec, /workspaceHeader/);
  assert.match(spec, /X-AIVO-Workspace/);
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
  assert.match(spec, /const invalidApiKeyResponse = \{\s*description:\s*["']Invalid AIVO account API key["']/);
  assert.match(spec, /const scopeDeniedResponse = \{\s*description:\s*["']AIVO API key scope denied["']/);
  assert.match(spec, /const insufficientCreditsResponse = \{\s*description:\s*["']Insufficient account credits["']/);
  assert.match(spec, /"401":\s*invalidApiKeyResponse/);
  assert.match(spec, /"403":\s*scopeDeniedResponse/);
  assert.match(spec, /"402":\s*insufficientCreditsResponse/);
  assert.match(spec, /AIVO_API_KEY_INVALID/);
  assert.match(spec, /AIVO_API_SCOPE_DENIED/);
  assert.match(spec, /AIVO_INSUFFICIENT_CREDITS/);
  assert.match(route, /AIVO_OPENAPI_DOCS_ENABLED/);
  assert.match(route, /DOCS_DISABLED/);
  assert.doesNotMatch(spec, /FAL_KEY|OPENAI_API_KEY|HEYGEN_API_KEY|AIVO_INTERNAL_SERVICE_TOKEN|AIVO_INTERNAL_SERVICE_ACCOUNT_ID|Service API key|private service|provider_job/i);
});

test("generated service media OpenAPI operations document the required API key scopes", async () => {
  const doc = await buildGeneratedOpenApiDocument();
  const paths = doc.paths;
  const create = paths["/api/v1/media/jobs"].post;
  const status = paths["/api/v1/media/jobs/{id}"].get;
  const cancel = paths["/api/v1/media/jobs/{id}/cancel"].post;
  const events = paths["/api/v1/media/jobs/{id}/events"].get;

  assert.match(create.description, /media\.jobs\.write/);
  assert.match(create.description, /media\.poster\.write supports poster only/);
  assert.match(create.description, /older keys may require rotation/i);
  assert.match(status.description, /media\.jobs\.read/);
  assert.match(events.description, /media\.jobs\.read/);
  assert.match(cancel.description, /operation-specific write scope/);
  assert.match(cancel.description, /media\.jobs\.write/);
  assert.match(cancel.description, /media\.poster\.write supports poster only/);
});

test("generated service media OpenAPI SSE example matches the runtime progress event envelope", async () => {
  const doc = await buildGeneratedOpenApiDocument();
  const eventStream = doc.paths["/api/v1/media/jobs/{id}/events"].get.responses["200"].content["text/event-stream"];
  const example = eventStream.schema.example;

  assert.match(example, /^id: sme_/);
  assert.match(example, /\nevent: progress\n/);
  assert.match(example, /\"id\":\"smj_/);
  assert.match(example, /\"state\":\"running\"/);
  assert.match(example, /\"type\":\"started\"/);
  assert.match(example, /\"data\":\{\"operation\":\"poster\"\}/);
  assert.match(example, /\"created_at\":/);
  assert.doesNotMatch(example, /job\.updated/);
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

test("DEV provisioning is manual, token-free, and only performs an unauthenticated non-billable smoke check", async () => {
  const workflow = await source(".github/workflows/provision-aivoya-service-dev.yml");

  assert.match(workflow, /^\s*workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^\s*push:/m);
  assert.doesNotMatch(workflow, /AIVO_INTERNAL_SERVICE_TOKEN|AIVO_INTERNAL_SERVICE_ACCOUNT_ID|requireServiceAuth|AIVO_SERVICE_AUTH_INVALID/);
  assert.match(workflow, /secrets\.ECS_KNOWN_HOSTS/);
  assert.match(workflow, /StrictHostKeyChecking=yes/);
  assert.match(workflow, /refs\/heads\/dev/);
  assert.match(workflow, /clear_allowed_input_hosts/);
  assert.match(workflow, /AIVO_OPENAPI_DOCS_ENABLED=true/);
  assert.match(workflow, /sql\/0032_service_media_jobs\.sql/);
  assert.match(workflow, /sql\/0033_service_media_account_billing\.sql/);
  assert.match(workflow, /AIVOYA_SQL_0032_PATH/);
  assert.match(workflow, /AIVOYA_SQL_0033_PATH/);
  assert.match(workflow, /require\(["']pg["']\)/);
  assert.match(workflow, /pm2 reload engintel-dev --update-env/);
  assert.match(workflow, /AIVO_API_KEY_INVALID/);
  assert.match(workflow, /response\.status === 401/);
  assert.doesNotMatch(workflow, /Authorization:\s*`Bearer|\bPOST\b.*\/api\/v1\/media\/jobs/);
  assert.doesNotMatch(workflow, /ssh-keyscan/);
});

test("AIVOYA handoff catalogue identifies the gated OpenAPI and Swagger endpoints", async () => {
  const catalogue = await source("docs/aivoya-api-catalog.md");

  assert.match(catalogue, /\/api\/v1\/openapi\.json/);
  assert.match(catalogue, /\/api\/v1\/docs/);
  assert.match(catalogue, /AIVO_OPENAPI_DOCS_ENABLED/);
});
