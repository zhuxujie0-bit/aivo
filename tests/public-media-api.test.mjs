import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("public poster API is a bearer-key service contract, not a browser-cookie route", async () => {
  const [auth, contracts, migration] = await Promise.all([
    source("src/lib/public-api/service-auth.ts"),
    source("src/lib/public-api/contracts.ts"),
    source("supabase/migrations/0026_public_media_api.sql"),
  ]);

  assert.match(auth, /\^Bearer \(\[\^\\s\]\+\)\$/);
  assert.match(auth, /timingSafeEqual/);
  assert.match(auth, /AIVO_API_KEY_INVALID/);
  assert.match(auth, /media\.poster\.write/);
  assert.doesNotMatch(auth, /szyqai_auth/);

  assert.match(contracts, /operation: "poster"/);
  assert.match(contracts, /MAX_PROMPT_LENGTH\s*=\s*4000/);
  assert.match(contracts, /MAX_REFERENCE_IMAGE_URLS\s*=\s*8/);
  assert.match(contracts, /1:1.*4:5.*16:9.*9:16/s);

  assert.match(migration, /CREATE TABLE IF NOT EXISTS api_clients/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public_api_keys/i);
  assert.match(migration, /key_hash/i);
  assert.match(migration, /scopes/i);
  assert.match(migration, /revoked_at/i);
  assert.match(migration, /public_media_jobs/i);
  assert.match(migration, /UNIQUE\s*\(client_id,\s*idempotency_key\)/i);
  assert.doesNotMatch(migration, /raw_key|plaintext_key/i);
});

test("public poster jobs are durable, idempotent, and poll the existing Fal queue", async () => {
  const [store, service, runner, instrumentation, createRoute, getRoute, cancelRoute] = await Promise.all([
    source("src/lib/public-api/media-job-store.ts"),
    source("src/lib/public-api/media-job-service.ts"),
    source("src/lib/public-api/media-job-runner.ts"),
    source("src/instrumentation.node.ts"),
    source("src/app/api/v1/media/image-jobs/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
  ]);

  assert.match(store, /ON CONFLICT \(client_id, idempotency_key\)/);
  assert.match(store, /claimPublicMediaJobSubmission/);
  assert.match(store, /submission_claim_id/);
  assert.match(store, /findPendingPublicMediaJobs/);
  assert.match(store, /setPublicMediaJobSubmitting/);
  assert.match(store, /touchPublicMediaJobPoll/);
  assert.match(store, /FOR UPDATE/);
  assert.match(service, /resumeQueuedPublicMediaJob/);
  assert.match(service, /sweepPublicMediaJobs/);
  assert.match(service, /"ai-tool-image-edit"/);
  assert.match(service, /enqueueFalQueueRequest/);
  assert.match(
    service,
    /resumeQueuedPublicMediaJob[\s\S]*claimPublicMediaJobSubmission[\s\S]*chargeCreditsFromSource/,
  );
  assert.match(
    service,
    /cancelFalQueueRequest\(\s*provider\.model,\s*submitted\.requestId/s,
  );
  assert.match(runner, /getFalQueueStatus/);
  assert.match(runner, /getFalQueueResult/);
  assert.match(runner, /touchPublicMediaJobPoll/);
  assert.match(runner, /AIVO_PROVIDER_OUTPUT_INVALID/);
  assert.match(instrumentation, /sweepPublicMediaJobs/);
  assert.match(createRoute, /requirePublicApiPrincipal/);
  assert.match(createRoute, /202/);
  assert.match(getRoute, /PUBLIC_MEDIA_JOBS_READ_SCOPE/);
  assert.match(cancelRoute, /cancelPublicMediaJob/);
});

test("public poster generation charges the key owner and refunds failed provider jobs", async () => {
  const [auth, service, store, runner, migration, enterpriseCredits] = await Promise.all([
    source("src/lib/public-api/service-auth.ts"),
    source("src/lib/public-api/media-job-service.ts"),
    source("src/lib/public-api/media-job-store.ts"),
    source("src/lib/public-api/media-job-runner.ts"),
    source("supabase/migrations/0026_public_media_api.sql"),
    source("src/lib/enterprise-credits.ts"),
  ]);

  assert.match(auth, /principal_type/);
  assert.match(auth, /principal_id/);
  assert.match(service, /chargeCreditsFromSource/);
  assert.match(service, /IMAGE_COST/);
  assert.match(service, /AIVO_INSUFFICIENT_CREDITS/);
  assert.match(service, /refundEffectiveCredits/);
  assert.match(store, /credit_user_id/);
  assert.match(store, /credit_ref/);
  assert.match(migration, /credit_user_id/i);
  assert.match(migration, /credit_amount/i);
  assert.match(migration, /credit_ref/i);
  assert.match(migration, /credit_state/i);
  assert.match(migration, /credit_source/i);
  assert.match(migration, /credit_organization_id/i);
  assert.match(migration, /poll_attempts/i);
  assert.doesNotMatch(migration, /SET credit_user_id = NULL/i);
  assert.doesNotMatch(migration, /SET credit_state = CASE/i);
  assert.match(store, /setPublicMediaJobCharged/);
  assert.match(store, /setPublicMediaJobRefunded/);
  assert.match(service, /job\.creditState !== "charged"/);
  assert.match(service, /refundTerminalPublicMediaJob/);
  assert.match(service, /chargeCreditsFromSource/);
  assert.match(service, /refundCreditsToSource/);
  assert.match(enterpriseCredits, /chargeCreditsFromSource/);
  assert.match(enterpriseCredits, /refundCreditsToSource/);
  assert.match(service, /AIVO_PROVIDER_CANCEL_FAILED/);
  assert.match(service, /locked\.state === "queued" && !locked\.submissionClaimId/);
  assert.match(
    service,
    /locked\.providerRequestId === providerRequestId/,
  );
  assert.match(runner, /MAX_PROVIDER_RUN_MS/);
  assert.match(runner, /Client polling frequency must never create a refundable timeout/);
});

test("public media jobs recover provider submissions and pin provider credentials", async () => {
  const [service, store, migration, callback, callbackRoute, queue] = await Promise.all([
    source("src/lib/public-api/media-job-service.ts"),
    source("src/lib/public-api/media-job-store.ts"),
    source("supabase/migrations/0026_public_media_api.sql"),
    source("src/lib/public-api/provider-callback.ts"),
    source("src/app/api/provider-callback/public-media/route.ts"),
    source("src/lib/fal-queue.ts"),
  ]);

  assert.match(service, /buildPublicMediaProviderCallbackUrl/);
  assert.match(service, /Public provider callback is not configured/);
  assert.match(service, /seal\(provider\.apiKey\)/);
  assert.match(store, /provider_credential_token/);
  assert.match(store, /provider_callback_expected/);
  assert.match(service, /current\?\.providerRequestId === submitted\.requestId/);
  assert.match(service, /accepted submission awaiting callback/);
  assert.match(service, /submission outcome awaiting callback/);
  assert.match(service, /locked\.submissionClaimId === claimId/);
  assert.match(store, /interval '30 minutes'/);
  assert.match(migration, /provider_config_id/i);
  assert.match(migration, /provider_credential_token/i);
  assert.match(migration, /provider_callback_expected/i);
  assert.match(callback, /configuredPublicOrigin/);
  assert.match(callbackRoute, /verifyFalWebhookSignature/);
  assert.match(callbackRoute, /bindPublicMediaJobProviderRequest/);
  assert.match(queue, /webhookUrl/);
});

test("public media idempotency keys reject a different request body", async () => {
  const [store, contracts] = await Promise.all([
    source("src/lib/public-api/media-job-store.ts"),
    source("src/lib/public-api/contracts.ts"),
  ]);

  assert.match(store, /AIVO_IDEMPOTENCY_CONFLICT/);
  assert.match(store, /requestSnapshotsEqual/);
  assert.match(contracts, /AIVO_IDEMPOTENCY_CONFLICT/);
});
