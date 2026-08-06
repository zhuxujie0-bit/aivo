import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);
const root = new URL("..", import.meta.url);

async function runTypeScriptScenario(source) {
  const { stdout } = await execFileAsync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "--eval", source],
    { cwd: root, encoding: "utf8" },
  );
  return JSON.parse(stdout);
}

test("malformed service-media JSON is rejected before downstream work", async () => {
  const result = await runTypeScriptScenario(`
    import routeBoundary from "./src/lib/service-media/route-boundary.ts";
    const { withServiceMediaJsonBody } = routeBoundary;

    let downstreamCalls = 0;
    const request = new Request("http://localhost/api/v1/media/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"operation":',
    });

    try {
      await withServiceMediaJsonBody(request, async () => {
        downstreamCalls += 1;
        return "unexpected";
      });
      console.log(JSON.stringify({ returned: true, downstreamCalls }));
    } catch (error) {
      console.log(JSON.stringify({
        returned: false,
        downstreamCalls,
        name: error?.name,
        code: error?.code,
        status: error?.status,
      }));
    }
  `);

  assert.deepEqual(result, {
    returned: false,
    downstreamCalls: 0,
    name: "ServiceMediaError",
    code: "VALIDATION_ERROR",
    status: 400,
  });
});

test("service-media IDs require a workspace before route dispatch", async () => {
  const result = await runTypeScriptScenario(`
    import routeBoundary from "./src/lib/service-media/route-boundary.ts";
    const { classifyMediaJobRoute } = routeBoundary;

    const serviceMediaId = "smj_0123456789abcdef0123456789abcdef";
    let missingWorkspace;
    try {
      classifyMediaJobRoute(serviceMediaId, null);
      missingWorkspace = { returned: true };
    } catch (error) {
      missingWorkspace = {
        returned: false,
        name: error?.name,
        code: error?.code,
        status: error?.status,
      };
    }

    console.log(JSON.stringify({
      missingWorkspace,
      serviceMedia: classifyMediaJobRoute(serviceMediaId, "aivoya"),
      legacy: classifyMediaJobRoute("123e4567-e89b-12d3-a456-426614174000", null),
    }));
  `);

  assert.deepEqual(result, {
    missingWorkspace: {
      returned: false,
      name: "ServiceMediaError",
      code: "VALIDATION_ERROR",
      status: 400,
    },
    serviceMedia: "service-media",
    legacy: "legacy-public-poster",
  });
});

test("v1 media routes authenticate before parsing bodies, IDs, or workspaces", async () => {
  const result = await runTypeScriptScenario(`
    import createRoute from "./src/app/api/v1/media/jobs/route.ts";
    import statusRoute from "./src/app/api/v1/media/jobs/[id]/route.ts";
    import cancelRoute from "./src/app/api/v1/media/jobs/[id]/cancel/route.ts";
    import eventsRoute from "./src/app/api/v1/media/jobs/[id]/events/route.ts";
    import nextServer from "next/server";

    const { NextRequest } = nextServer;
    const serviceMediaId = "smj_0123456789abcdef0123456789abcdef";
    async function exercise(authorization) {
      const authHeaders = authorization ? { Authorization: authorization } : {};
      const malformedResponse = await createRoute.POST(new NextRequest("http://localhost/api/v1/media/jobs", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: '{"operation":',
      }));
      const statusResponse = await statusRoute.GET(
        new NextRequest("http://localhost/api/v1/media/jobs/" + serviceMediaId, { headers: authHeaders }),
        { params: Promise.resolve({ id: serviceMediaId }) },
      );
      const cancelResponse = await cancelRoute.POST(
        new NextRequest("http://localhost/api/v1/media/jobs/" + serviceMediaId + "/cancel", {
          method: "POST",
          headers: authHeaders,
        }),
        { params: Promise.resolve({ id: serviceMediaId }) },
      );
      const eventsResponse = await eventsRoute.GET(
        new NextRequest("http://localhost/api/v1/media/jobs/" + serviceMediaId + "/events", { headers: authHeaders }),
        { params: Promise.resolve({ id: serviceMediaId }) },
      );
      return {
        create: { status: malformedResponse.status, body: await malformedResponse.json() },
        status: { status: statusResponse.status, body: await statusResponse.json() },
        cancel: { status: cancelResponse.status, body: await cancelResponse.json() },
        events: { status: eventsResponse.status, body: await eventsResponse.json() },
      };
    }

    console.log(JSON.stringify({
      missing: await exercise(null),
      invalid: await exercise("Bearer not-an-aivo-key"),
    }));
  `);

  for (const scenario of [result.missing, result.invalid]) {
    for (const response of Object.values(scenario)) {
      assert.equal(response.status, 401);
      assert.equal(response.body.code, "AIVO_API_KEY_INVALID");
    }
  }
});
