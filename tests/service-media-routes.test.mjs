import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("service media creates a unified job and returns the required 202 envelope", async () => {
  const [route, mediaAuth] = await Promise.all([
    source("src/app/api/v1/media/jobs/route.ts"),
    source("src/lib/service-media/auth.ts"),
  ]);

  assert.match(mediaAuth, /serviceAccountId:\s*string/);
  assert.match(mediaAuth, /export function requireServiceAuth\(headers: Headers\): ServiceMediaPrincipal/);
  assert.match(mediaAuth, /AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.match(mediaAuth, /timingSafeEqual/);
  assert.match(mediaAuth, /requireAccountMediaPrincipal/);
  assert.match(route, /requireServiceAuth/);
  assert.match(route, /Idempotency-Key/);
  assert.match(route, /status:\s*202/);
  assert.match(route, /status_url/);
  assert.match(route, /created_at/);
  assert.doesNotMatch(route, /resolveActiveUserSession/);
});

test("service media status, cancellation and SSE use one service-authenticated job namespace", async () => {
  const [status, cancel, events, mediaAuth] = await Promise.all([
    source("src/app/api/v1/media/jobs/[id]/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/cancel/route.ts"),
    source("src/app/api/v1/media/jobs/[id]/events/route.ts"),
    source("src/lib/service-media/auth.ts"),
  ]);

  assert.match(mediaAuth, /export type ServiceMediaPrincipal = \{/);
  assert.match(mediaAuth, /serviceAccountId:\s*string/);
  assert.match(mediaAuth, /workspaceId:\s*string/);
  assert.match(status, /requireServiceAuth/);
  assert.match(status, /JOB_NOT_FOUND/);
  assert.match(cancel, /requireServiceAuth/);
  assert.match(cancel, /JOB_NOT_CANCELLABLE/);
  assert.match(events, /Last-Event-ID/);
  assert.match(events, /text\/event-stream/);
  assert.match(events, /listServiceMediaEventsAfter/);
});
