# AIVOYA Account-Token Media API Design

## Goal

Allow the AIVOYA backend to call AIVO's seven media operations using an API key
generated from an AIVO account. Each accepted job must charge the account that
owns that key through AIVO's existing effective-credit ledger. Browser cookies,
provider credentials, and a separate shared internal service token are not part
of this integration.

## Scope

The service-facing surface remains the asynchronous media API:

- `POST /api/v1/media/jobs`
- `GET /api/v1/media/jobs/:id`
- `POST /api/v1/media/jobs/:id/cancel`
- `GET /api/v1/media/jobs/:id/events`

It supports `poster`, `product_image`, `scene_replace`, `cutout`, `upscale`,
`recolor`, and `image_translate`.

## Authentication And Authorization

1. The AIVO account holder creates or rotates a normal AIVO Key in account
   settings, gives it to AIVOYA, and AIVOYA calls AIVO from its backend with
   `Authorization: Bearer aivo_live_...`.
2. The API verifies the key through the existing `public_api_keys` and
   `api_clients` records. Raw keys are never stored or returned.
3. The principal bound to the key supplies the billing account. A user-owned key
   may run paid media work from the Key owner's effective personal or enterprise
   credit balance; unaffiliated or revoked keys are rejected.
4. New account-generated keys receive `media.jobs.write` and
   `media.jobs.read`. Existing `media.poster.write` keys retain poster-only
   compatibility and must be rotated to access the additional operations.
5. `X-AIVO-Workspace: aivoya` remains required for AIVOYA requests, but the
   workspace is an audit and idempotency namespace, not a billing owner. It
   cannot select or impersonate the account that is billed.
6. Each create request sends a unique `Idempotency-Key`.

## Billing And Job Lifecycle

1. Validate the command, URL allowlist, account key, scope, and idempotency key.
2. Create or replay the job under the authenticated API client and workspace.
3. Before provider submission, calculate the server-owned operation cost and
   charge the authenticated account through `chargeEffectiveCredits` or its
   existing exact-source equivalent.
4. Return `202` with a stable job ID and status URL.
5. Submit the existing internal operation without exposing supplier job IDs,
   provider credentials, or raw provider errors. On a failed or cancelled
   terminal outcome, refund exactly the initial charge to the original credit
   source using the job-specific idempotent credit reference.
6. The status and SSE endpoints only return records belonging to the same API
   client and workspace.

## Compatibility And Security

- Existing browser routes and their Cookie authentication are unchanged.
- Existing public poster API callers continue using their current scope.
- Any AIVOYA-shared service-token requirement is removed from this media API
  design. Provider keys remain server-only.
- API clients should use HTTPS, keep their account key in server-side secrets,
  and send a new `Idempotency-Key` for every logical creation request.

## DEV Deployment Notes

- Do not deploy this task directly; final branch review happens first.
- DEV provisioning only needs the current ECS SSH deployment secrets:
  `ECS_HOST`, `ECS_USER`, `ECS_SSH_KEY`, and pinned `ECS_KNOWN_HOSTS`.
- Apply migrations in order: `sql/0032_service_media_jobs.sql`, then
  `sql/0033_service_media_account_billing.sql`.
- The OpenAPI docs flag and input-host allowlist remain controlled by the
  existing documented DEV workflow inputs; they do not introduce a shared AIVOYA
  service token.

## Validation

Tests will prove that a valid account key resolves its owner, charges that owner
once for an idempotent request, refunds a failed job, rejects a missing/invalid
key, and rejects an operation without the appropriate scope. Swagger will use
the AIVO account-key bearer scheme and document the required workspace and
idempotency headers.
