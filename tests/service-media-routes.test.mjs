import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media account-key create charges before scheduling and replays as 200", async () => {
  const [route, mediaAuth, contracts] = await Promise.all([
    source("src/app/api/v1/media/jobs/route.ts"),
    source("src/lib/service-media/auth.ts"),
    source("src/lib/service-media/contracts.ts"),
  ]);

  assert.match(mediaAuth, /requireAccountMediaPrincipal/);
  assert.match(mediaAuth, /export type AccountMediaPrincipal = PublicApiPrincipal & \{/);
  assert.match(mediaAuth, /\.\.\.principal/);
  assert.match(mediaAuth, /principalType:\s*"user"/);
  assert.match(mediaAuth, /principalId:\s*string/);
  assert.doesNotMatch(mediaAuth, /requireServiceAuth|AIVO_INTERNAL_SERVICE_TOKEN|timingSafeEqual|AIVO_SERVICE_AUTH_INVALID/);
  assert.doesNotMatch(contracts, /AIVO_SERVICE_AUTH_INVALID/);

  assert.match(route, /await requireAccountMediaPrincipal\(request\.headers\)/);
  assert.match(route, /Idempotency-Key/);
  assert.match(route, /withServiceMediaJsonBody\(request,/);
  assert.match(route, /requireAccountMediaWriteScope\(principal, command\.operation\)/);
  assert.match(route, /await createOrReplayServiceMediaJob\(principal, command, idempotencyKey\)/);
  assert.match(route, /await chargeServiceMediaJob\(job\)/);
  assert.match(route, /if \(!replayed\) \{\s+chargedJob = await chargeServiceMediaJob\(job\);\s+scheduleServiceMediaJob\(chargedJob\.id\);\s+\}/);
  assert.match(route, /if \(replayed && job\.creditState === "pending"\)/);
  assert.match(route, /status:\s*202/);
  assert.match(route, /status:\s*200/);
  assert.match(route, /status_url/);
  assert.match(route, /created_at/);
  assert.doesNotMatch(route, /resolveActiveUserSession/);
  assert.doesNotMatch(route, /requireServiceAuth|AIVO_INTERNAL_SERVICE_TOKEN/);
});

test("service media workspace status, cancellation and SSE use account-key scope and billing lifecycle", async () => {
  const [status, cancel, events, eventHelper, mediaAuth] = await Promise.all([
    source("src/app/api/v1/media/jobs/[id]/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/events/route.ts"),
    source("src/lib/service-media/events.ts"),
    source("src/lib/service-media/auth.ts"),
  ]);

  assert.match(mediaAuth, /export type AccountMediaPrincipal = PublicApiPrincipal & \{/);
  assert.match(mediaAuth, /workspaceId:\s*string/);
  assert.match(status, /await requirePublicApiPrincipal\(request\.headers\)/);
  assert.match(status, /accountMediaPrincipalFromPublicPrincipal\(request\.headers, publicPrincipal\)/);
  assert.match(status, /requirePublicApiScope\(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE\)/);
  assert.match(status, /findServiceMediaJob\(principal, id\)/);
  assert.match(status, /job\.state === "queued" && job\.creditState === "charged"/);
  assert.match(status, /scheduleServiceMediaJob\(job\.id\)/);
  assert.match(status, /JOB_NOT_FOUND/);
  assert.match(cancel, /await requirePublicApiPrincipal\(request\.headers\)/);
  assert.match(cancel, /accountMediaPrincipalFromPublicPrincipal\(request\.headers, publicPrincipal\)/);
  assert.match(cancel, /findServiceMediaJob\(principal, id\)/);
  assert.match(cancel, /requireAccountMediaWriteScope\(principal, job\.operation\)/);
  assert.match(cancel, /cancelServiceMediaJob\(principal, id\)/);
  assert.match(cancel, /await refundServiceMediaJobIfNeeded\(job\.id\)/);
  assert.match(cancel, /JOB_NOT_CANCELLABLE/);
  assert.match(events, /await requireAccountMediaPrincipal\(request\.headers\)/);
  assert.match(events, /requirePublicApiScope\(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE\)/);
  assert.match(events, /Last-Event-ID/);
  assert.match(events, /text\/event-stream/);
  assert.match(events, /listServiceMediaEventsAfter/);
  assert.match(eventHelper, /principal: AccountMediaPrincipal/);
  assert.doesNotMatch(status + cancel + events + eventHelper, /requireServiceAuth|AIVO_INTERNAL_SERVICE_TOKEN/);
});

test("service media legacy no-workspace poster status and cancel path stays public API scoped", async () => {
  const [status, cancel] = await Promise.all([
    source("src/app/api/v1/media/jobs/[id]/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
  ]);

  assert.match(status, /classifyMediaJobRoute\(id, request\.headers\.get\("X-AIVO-Workspace"\)\)/);
  assert.match(status, /routeKind === "legacy-public-poster"/);
  assert.match(status, /await requirePublicApiPrincipal\(request\.headers\)/);
  assert.match(status, /requirePublicApiScope\(principal, PUBLIC_MEDIA_JOBS_READ_SCOPE\)/);
  assert.match(status, /getPublicMediaJob\(publicPrincipal, id\)/);
  assert.match(cancel, /classifyMediaJobRoute\(id, request\.headers\.get\("X-AIVO-Workspace"\)\)/);
  assert.match(cancel, /routeKind === "legacy-public-poster"/);
  assert.match(cancel, /await requirePublicApiPrincipal\(request\.headers\)/);
  assert.match(cancel, /requirePublicApiScope\(publicPrincipal, PUBLIC_MEDIA_POSTER_WRITE_SCOPE\)/);
  assert.match(cancel, /cancelPublicMediaJob\(publicPrincipal, id\)/);
});
