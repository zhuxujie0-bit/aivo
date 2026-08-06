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
  assert.match(billing, /getEffectiveBalance\(current\.creditUserId\)/);
  assert.match(billing, /chargeCredits:\s*chargeCreditsFromSource/);
  assert.match(billing, /refundCredits:\s*refundCreditsToSource/);
  assert.match(store, /api_client_id = \$1 AND workspace_id = \$2/);
  assert.match(store, /credit_state/);
  assert.doesNotMatch(runner, /chargeForGeneration/);
  assert.doesNotMatch(operations, /runAiToolCharge/);
});

test("AIVOYA catalog documents account-key billing without an internal service token", async () => {
  const catalog = await source("docs/aivoya-api-catalog.md");

  assert.match(catalog, /Key 所属 AIVO 账号的有效算力余额/);
  assert.doesNotMatch(catalog, /AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.match(catalog, /AIVO_API_KEY_INVALID/);
  assert.match(catalog, /AIVO_API_SCOPE_DENIED/);
  assert.match(catalog, /AIVO_INSUFFICIENT_CREDITS/);
  assert.doesNotMatch(catalog, /AIVO_SERVICE_AUTH_INVALID/);
});

test("obsolete AIVOYA provisioning plan is retired without internal-token setup steps", async () => {
  const plan = await source("docs/superpowers/plans/2026-08-04-aivoya-swagger-dev-provision.md");

  assert.match(plan, /DEPRECATED/i);
  assert.doesNotMatch(plan, /AIVO_INTERNAL_SERVICE_TOKEN/);
  assert.doesNotMatch(plan, /gh secret set/);
  assert.doesNotMatch(plan, /service token/i);
});

test("AIVOYA-facing docs preserve the account-key integration contract", async (t) => {
  const documents = [
    {
      name: "AIVOYA API catalog",
      path: "docs/aivoya-api-catalog.md",
      required: [
        [/账号设置中创建或轮换自己的 Key/, "says the AIVO account holder creates or rotates a Key"],
        [/Authorization: Bearer aivo_live_\.\.\./, "shows the account-key bearer header"],
        [/X-AIVO-Workspace: aivoya/, "requires the AIVOYA workspace header value"],
        [/唯一 `Idempotency-Key`/, "requires a unique idempotency key for creates"],
        [/`media\.jobs\.write` 可创建首批全部七个图片 operation/, "documents write scope for all seven operations"],
        [/`media\.poster\.write`，只能创建 `poster`/, "documents legacy poster-only exception"],
        [/查询状态和 SSE 必须有 `media\.jobs\.read`/, "documents read scope for status and SSE"],
        [/Key 所属 AIVO 账号的有效算力余额（个人余额或企业有效权益）/, "documents Key-owner effective personal or enterprise credits"],
        [/在调度供应商前扣费/, "documents pre-schedule charging"],
        [/失败或取消进入终态的已扣费 Job 会退回原扣费来源/, "documents failed or cancelled refunds to the original source"],
        [/只作为审计、事件隔离和幂等命名空间，永远不是扣费主体/, "documents audit-only workspace namespace"],
        [/不返回 Fal、OpenAI、Ark、HeyGen 的原始字段、供应商密钥、供应商 Job ID 或供应商原始错误/, "documents provider isolation"],
        [/ECS_KNOWN_HOSTS/, "documents pinned ECS known hosts"],
        [/`ECS_HOST`、`ECS_USER`、\s*`ECS_SSH_KEY`/, "documents existing ECS SSH prerequisites"],
      ],
      forbidden: [
        [/AIVO_INTERNAL_SERVICE_TOKEN/, "does not mention the obsolete internal service token"],
        [/AIVO_INTERNAL_SERVICE_ACCOUNT_ID/, "does not mention an obsolete shared service account"],
      ],
    },
    {
      name: "AIVO API route table",
      path: "docs/AIVO_API_接口总表_2026-07-27.md",
      required: [
        [/账号设置中创建或轮换的 Key/, "says the AIVO account holder creates or rotates a Key"],
        [/Authorization: Bearer aivo_live_\.\.\./, "shows the account-key bearer header"],
        [/X-AIVO-Workspace: aivoya/, "requires the AIVOYA workspace header value"],
        [/唯一\s*\n?> `Idempotency-Key`/, "requires a unique idempotency key for creates"],
        [/需要 `media\.jobs\.write`/, "documents write scope for media jobs"],
        [/旧 `media\.poster\.write` Key 只能创建 `poster`/, "documents legacy poster-only exception"],
        [/需要 `media\.jobs\.read`/, "documents read scope for status and SSE"],
        [/Key 所属 AIVO 账号的有效个人或企业算力余额/, "documents Key-owner effective personal or enterprise credits"],
        [/成本在调度前扣除/, "documents pre-schedule charging"],
        [/失败或取消进入终态的已扣费 Job 退回原扣费来源/, "documents failed or cancelled refunds to the original source"],
        [/只作为审计和幂等命名空间，不是扣费主体/, "documents audit-only workspace namespace"],
        [/不会返回供应商 Job ID、供应商密钥或供应商原始错误/, "documents provider isolation"],
        [/ECS_KNOWN_HOSTS/, "documents pinned ECS known hosts"],
        [/`ECS_HOST`、`ECS_USER`、\s*`ECS_SSH_KEY`/, "documents existing ECS SSH prerequisites"],
      ],
      forbidden: [
        [/AIVO_INTERNAL_SERVICE_TOKEN/, "does not mention the obsolete internal service token"],
        [/AIVO_INTERNAL_SERVICE_ACCOUNT_ID/, "does not mention an obsolete shared service account"],
      ],
    },
    {
      name: "AIVOYA account-token design spec",
      path: "docs/superpowers/specs/2026-08-06-aivoya-account-token-media-api-design.md",
      required: [
        [/account holder creates or rotates a normal AIVO Key/i, "says the AIVO account holder creates or rotates a Key"],
        [/Authorization: Bearer aivo_live_\.\.\./, "shows the account-key bearer header"],
        [/X-AIVO-Workspace: aivoya/, "requires the AIVOYA workspace header value"],
        [/unique `Idempotency-Key`/, "requires a unique idempotency key for creates"],
        [/`media\.jobs\.write`/, "documents write scope for media jobs"],
        [/`media\.jobs\.read`/, "documents read scope for status and SSE"],
        [/`media\.poster\.write`[^.]+poster-only/, "documents legacy poster-only exception"],
        [/Key owner's effective personal or enterprise\s+credit balance/i, "documents Key-owner effective personal or enterprise credits"],
        [/Before provider submission[^.]+charge the authenticated account/i, "documents pre-schedule charging"],
        [/failed or cancelled[^.]+refund[^.]+original credit\s+source/i, "documents failed or cancelled refunds to the original source"],
        [/workspace[^.]+audit[^.]+idempotency namespace[^.]+not a billing owner/i, "documents audit-only workspace namespace"],
        [/without exposing (?:supplier|provider) job IDs,\s+provider credentials, or raw provider errors/i, "documents provider isolation"],
        [/ECS_KNOWN_HOSTS/, "documents pinned ECS known hosts"],
        [/`ECS_HOST`, `ECS_USER`, `ECS_SSH_KEY`/, "documents existing ECS SSH prerequisites"],
      ],
      forbidden: [
        [/AIVO_INTERNAL_SERVICE_TOKEN/, "does not mention the obsolete internal service token"],
        [/AIVO_INTERNAL_SERVICE_ACCOUNT_ID/, "does not mention an obsolete shared service account"],
      ],
    },
  ];

  for (const document of documents) {
    await t.test(document.name, async () => {
      const text = await source(document.path);

      for (const [pattern, label] of document.required) {
        assert.match(text, pattern, `${document.name}: ${label}`);
      }

      for (const [pattern, label] of document.forbidden) {
        assert.doesNotMatch(text, pattern, `${document.name}: ${label}`);
      }
    });
  }
});
