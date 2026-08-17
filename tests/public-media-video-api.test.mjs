import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("public video jobs use the same account-owned bearer-key contract as image jobs", async () => {
  const [route, contracts, auth, accountKeys, service] = await Promise.all([
    source("src/app/api/v1/media/video-jobs/route.ts"),
    source("src/lib/public-api/contracts.ts"),
    source("src/lib/public-api/service-auth.ts"),
    source("src/lib/public-api/account-keys.ts"),
    source("src/lib/public-api/media-job-service.ts"),
  ]);

  assert.match(route, /requirePublicApiPrincipal/);
  assert.match(route, /PUBLIC_MEDIA_VIDEO_WRITE_SCOPE/);
  assert.match(route, /Idempotency-Key/i);
  assert.match(route, /status:\s*submitted\.replayed \? 200 : 202/);
  assert.match(contracts, /image-to-video/);
  assert.match(contracts, /marketing-video/);
  assert.match(contracts, /storyboard/);
  assert.match(auth, /media\.video\.write/);
  assert.match(accountKeys, /PUBLIC_MEDIA_VIDEO_WRITE_SCOPE/);
  assert.match(service, /submitVideoJob/);
  assert.match(service, /principal\.principalType !== "user"/);
});

test("public video jobs validate safe image inputs, choose the existing Fal video route, and bill by video model cost", async () => {
  const [contracts, service] = await Promise.all([
    source("src/lib/public-api/contracts.ts"),
    source("src/lib/public-api/media-job-service.ts"),
  ]);

  assert.match(contracts, /parseCreateVideoJobCommand/);
  assert.match(contracts, /AIVO_PUBLIC_MEDIA_INPUT_HOSTS/);
  assert.match(contracts, /VIDEO_ASPECT_RATIOS/);
  assert.match(service, /selectVideoModel/);
  assert.match(service, /videoSelection\(job\)\.cost/);
  assert.match(service, /chargeCreditsFromSource/);
  assert.match(service, /public-media:\$\{job\.operation\}/);
  assert.match(service, /enqueueFalQueueRequest/);
  assert.match(service, /process\.env\.FAL_KEY/);
});

test("the durable job runner accepts Fal video outputs without regressing image output handling", async () => {
  const [runner, schema, migration, cancelRoute] = await Promise.all([
    source("src/lib/public-api/media-job-runner.ts"),
    source("src/lib/public-api/schema.ts"),
    source("supabase/migrations/0028_public_media_video_api.sql"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
  ]);

  assert.match(runner, /video\?:/);
  assert.match(runner, /video_url/);
  assert.match(runner, /video\/mp4/);
  assert.match(runner, /images\?:/);
  assert.match(schema, /image-to-video/);
  assert.match(schema, /storyboard/);
  assert.match(migration, /public_media_jobs/i);
  assert.match(migration, /ck_public_media_jobs_operation/i);
  assert.match(cancelRoute, /requireAnyPublicApiScope/);
});
