import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("account API keys are the same bearer keys accepted by the public media API", async () => {
  const [accountKeys, auth, metadataRoute, rotateRoute, migration] = await Promise.all([
    read("src/lib/public-api/account-keys.ts"),
    read("src/lib/public-api/service-auth.ts"),
    read("src/app/api/api-key/route.ts"),
    read("src/app/api/api-key/rotate/route.ts"),
    read("supabase/migrations/0026_public_media_api.sql"),
  ]);

  assert.match(accountKeys, /aivo_live_/);
  assert.match(accountKeys, /public_api_keys/);
  assert.match(accountKeys, /api_clients/);
  assert.match(accountKeys, /PUBLIC_MEDIA_POSTER_WRITE_SCOPE/);
  assert.match(accountKeys, /PUBLIC_MEDIA_JOBS_READ_SCOPE/);
  assert.match(auth, /media\.poster\.write/);
  assert.match(auth, /media\.jobs\.read/);
  assert.match(accountKeys, /BEGIN/);
  assert.match(accountKeys, /COMMIT/);

  assert.match(auth, /startsWith\("aivo_live_"\)/);
  assert.match(auth, /timingSafeEqual/);

  assert.match(metadataRoute, /resolveRequestSession/);
  assert.match(metadataRoute, /getAccountApiKeyMetadata/);
  assert.doesNotMatch(metadataRoute, /"default"/);
  assert.doesNotMatch(metadataRoute, /type:\s*"access"/);

  assert.match(rotateRoute, /resolveRequestSession/);
  assert.match(rotateRoute, /rotateAccountApiKey/);
  assert.doesNotMatch(rotateRoute, /"default"/);
  assert.doesNotMatch(rotateRoute, /type:\s*"access"/);
  assert.match(rotateRoute, /仅登录用户可以生成 API 密钥/);

  assert.match(migration, /CREATE TABLE IF NOT EXISTS api_clients/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public_api_keys/i);
  assert.match(migration, /principal_type/i);
  assert.match(migration, /principal_id/i);
  assert.doesNotMatch(migration, /raw_key|plaintext_key/i);
});

test("admin can list and revoke the current hashed public API keys", async () => {
  const [route, page] = await Promise.all([
    read("src/app/api/admin/api-keys/route.ts"),
    read("src/app/admin/api-keys/page.tsx"),
  ]);

  assert.match(route, /public_api_keys/);
  assert.match(route, /source:\s*"public"/);
  assert.match(route, /SET revoked_at = now\(\)/);
  assert.match(page, /"public"/);
  assert.match(page, /数据库哈希存储/);
});

test("admin sessions use an expiring HMAC cookie instead of a forgeable marker", async () => {
  const [auth, authRoute, proxy] = await Promise.all([
    read("src/lib/admin-auth.ts"),
    read("src/app/api/admin/auth/route.ts"),
    read("src/proxy.ts"),
  ]);

  assert.doesNotMatch(auth, /ADMIN_COOKIE_VALUE\s*=\s*["']valid["']/);
  assert.match(auth, /createHmac\("sha256", secret\)/);
  assert.match(auth, /verifyAdminSessionCookie/);
  assert.match(authRoute, /createAdminSessionCookie/);
  assert.match(proxy, /hasValidAdminCookie/);
  assert.match(proxy, /crypto\.subtle\.verify/);
});

test("the public poster endpoint is protected by the generated bearer key", async () => {
  const [route, modal] = await Promise.all([
    read("src/app/api/v1/media/image-jobs/route.ts"),
    read("src/components/ApiKeyModal.tsx"),
  ]);

  assert.match(route, /requirePublicApiPrincipal/);
  assert.match(route, /PUBLIC_MEDIA_POSTER_WRITE_SCOPE/);
  assert.match(route, /Idempotency-Key/i);
  assert.match(modal, /data\?\.error/);
  assert.match(modal, /err instanceof Error/);
});

test("dev and production deployments apply the public API schema before restart", async () => {
  const [runner, productionWorkflow, devWorkflow, productionDeploy, devDeploy] =
    await Promise.all([
      read("scripts/apply-public-media-api-migration.mjs"),
      read(".github/workflows/deploy.yml"),
      read(".github/workflows/deploy-dev.yml"),
      read("scripts/deploy.sh"),
      read("scripts/deploy-dev.sh"),
    ]);

  assert.match(runner, /DATABASE_URL/);
  assert.match(runner, /0026_public_media_api\.sql/);
  assert.match(runner, /client\.query\(migrationSql\)/);

  for (const workflow of [productionWorkflow, devWorkflow]) {
    assert.match(workflow, /apply-public-media-api-migration\.mjs/);
    assert.match(workflow, /0026_public_media_api\.sql/);
  }

  assert.match(productionDeploy, /AIVO_ENV_FILE="\/opt\/engintel\/\.env"/);
  assert.match(productionDeploy, /apply-public-media-api-migration\.mjs/);
  assert.match(devDeploy, /AIVO_ENV_FILE="\/opt\/engintel-dev\/\.env"/);
  assert.match(devDeploy, /apply-public-media-api-migration\.mjs/);
});
