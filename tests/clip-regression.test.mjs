import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server.js";

const require = createRequire(import.meta.url);
const REACT_IMPORT_URL = pathToFileURL(require.resolve("react")).href;
const JSX_RUNTIME_IMPORT_URL = pathToFileURL(require.resolve("react/jsx-runtime")).href;
const NEXT_SERVER_IMPORT_URL = pathToFileURL(require.resolve("next/server.js")).href;

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function loadTypeScriptModule(path, replacements = {}, cacheKey = "") {
  const source = await read(path);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  let outputText = transpiled.outputText;
  for (const [from, to] of Object.entries({
    "next/server": NEXT_SERVER_IMPORT_URL,
    "next/server.js": NEXT_SERVER_IMPORT_URL,
    ...replacements,
  })) {
    outputText = outputText
      .replaceAll(JSON.stringify(from), JSON.stringify(to))
      .replaceAll(`'${from}'`, JSON.stringify(to));
  }
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText, "utf8").toString("base64")}#${cacheKey}`;
  return import(moduleUrl);
}

async function loadPageComponent() {
  const loaded = await loadTypeScriptModule("src/app/agent/clip/page.tsx", {
    react: REACT_IMPORT_URL,
    "react/jsx-runtime": JSX_RUNTIME_IMPORT_URL,
  });
  return loaded.default;
}

function toDataModule(source, key) {
  return `data:text/javascript;base64,${Buffer.from(source).toString("base64")}#${key}`;
}

async function loadClipRoute(options = {}) {
  const cacheKey = `clip-route-${Date.now()}-${Math.random()}`;
  const state = {
    userId: options.userId ?? "user-test",
    chargeCalls: [],
    refundCalls: 0,
    createPendingCalls: [],
    createPendingResult: options.createPendingResult ?? null,
    submitCalls: [],
    submitClipJobResult: options.submitClipJobResult ?? "clip-job-test",
  };
  globalThis.__clipRouteTestState = state;

  const creditGuardStubUrl = toDataModule(`
    const state = globalThis.__clipRouteTestState;
    import { NextResponse } from ${JSON.stringify(NEXT_SERVER_IMPORT_URL)};
    export function resolveUserId() { return state.userId; }
    export async function chargeForGeneration(userId, amount, reason, ref) {
      state.chargeCalls.push({ userId, amount, reason, ref });
      return {
        charged: true,
        userId,
        refund: async () => {
          state.refundCalls += 1;
        },
      };
    }
    export class GuardInsufficient extends Error {
      constructor(balance, needed) { super("insufficient_credits"); this.balance = balance; this.needed = needed; }
    }
    export function insufficientCreditsResponse(balance, needed) {
      return NextResponse.json({ error: "insufficient_credits", balance, needed }, { status: 402 });
    }
  `, `${cacheKey}-credit-guard`);
  const generatedAssetsStubUrl = toDataModule(`
    const state = globalThis.__clipRouteTestState;
    export async function createPending(args) {
      state.createPendingCalls.push(args);
      return state.createPendingResult;
    }
  `, `${cacheKey}-generated-assets`);
  const creditCostsStubUrl = toDataModule(`
    export const HEYGEN_CLIP_COST = 150;
  `, `${cacheKey}-credit-costs`);
  const clipSourceStubUrl = toDataModule(`
    export async function prepareClipSource(videoUrl) {
      return {
        sourceUrl: videoUrl,
        originalDurationSeconds: 30,
        preparedDurationSeconds: 30,
        prepared: false,
      };
    }
  `, `${cacheKey}-clip-source`);
  const heygenStubUrl = toDataModule(`
    const state = globalThis.__clipRouteTestState;
    export async function submitClipJob(args) {
      state.submitCalls.push(args);
      return state.submitClipJobResult;
    }
  `, `${cacheKey}-heygen`);
  const urlGuardStubUrl = toDataModule(`
    export function isSafePublicHttpsUrl(raw) { return typeof raw === "string" && raw.startsWith("https://"); }
  `, `${cacheKey}-url-guard`);

  const loaded = await loadTypeScriptModule("src/app/api/clip/route.ts", {
    "@/lib/credit-guard": creditGuardStubUrl,
    "@/lib/generated-assets": generatedAssetsStubUrl,
    "@/lib/credit-costs": creditCostsStubUrl,
    "@/lib/clip-source": clipSourceStubUrl,
    "@/lib/heygen": heygenStubUrl,
    "@/lib/url-guard": urlGuardStubUrl,
  }, cacheKey);
  return { ...loaded, state };
}

async function loadClipStatusRoute(options = {}) {
  const cacheKey = `clip-status-route-${Date.now()}-${Math.random()}`;
  const state = {
    userId: options.userId ?? null,
    findByRequestIdCalls: [],
    findByRequestIdForUserCalls: [],
    markDoneCalls: [],
    markFailedCalls: [],
    refundCalls: [],
    jobRow: options.jobRow ?? null,
    userScopedJobRow: options.userScopedJobRow,
    markDoneResult: options.markDoneResult ?? null,
    statusResult: options.statusResult ?? { status: "pending", progress: 0, clips: [] },
  };
  globalThis.__clipStatusRouteTestState = state;

  const creditGuardStubUrl = toDataModule(`
    const state = globalThis.__clipStatusRouteTestState;
    export function resolveUserId() { return state.userId; }
  `, `${cacheKey}-credit-guard`);
  const generatedAssetsStubUrl = toDataModule(`
    const state = globalThis.__clipStatusRouteTestState;
    export async function findByRequestId(requestId) {
      state.findByRequestIdCalls.push({ requestId });
      return state.jobRow;
    }
    export async function findByRequestIdForUser(requestId, userId) {
      state.findByRequestIdForUserCalls.push({ requestId, userId });
      return state.userScopedJobRow ?? state.jobRow;
    }
    export async function markDone(id, urls, opts) {
      state.markDoneCalls.push({ id, urls, opts });
      return state.markDoneResult;
    }
    export async function markFailed(id, error) {
      state.markFailedCalls.push({ id, error });
      return null;
    }
  `, `${cacheKey}-generated-assets`);
  const heygenStubUrl = toDataModule(`
    const state = globalThis.__clipStatusRouteTestState;
    export async function getClipJobStatus(requestId) {
      return typeof state.statusResult === "function"
        ? state.statusResult(requestId)
        : state.statusResult;
    }
  `, `${cacheKey}-heygen`);
  const creditsStubUrl = toDataModule(`
    const state = globalThis.__clipStatusRouteTestState;
    export async function refundCredits(...args) {
      state.refundCalls.push(args);
    }
  `, `${cacheKey}-credits`);

  const loaded = await loadTypeScriptModule("src/app/api/clip-status/route.ts", {
    "@/lib/credit-guard": creditGuardStubUrl,
    "@/lib/generated-assets": generatedAssetsStubUrl,
    "@/lib/heygen": heygenStubUrl,
    "@/lib/credits": creditsStubUrl,
  }, cacheKey);
  return { ...loaded, state };
}

async function loadProxyModule() {
  return loadTypeScriptModule("src/proxy.ts");
}

async function loadHeygenModule() {
  return loadTypeScriptModule("src/lib/heygen.ts");
}

async function loadUrlGuardModule() {
  return loadTypeScriptModule("src/lib/url-guard.ts");
}

async function loadClipSourceModule(options = {}) {
  const cacheKey = `clip-source-${Date.now()}-${Math.random()}`;
  const state = {
    fetchCalls: [],
    spawnCalls: [],
    uploads: [],
    files: new Map(),
    durationOutput: options.durationOutput ?? "12.5\n",
    audioStreamOutput: options.audioStreamOutput ?? "",
    outputVideo: Buffer.from("padded-video"),
  };
  globalThis.__clipSourceTestState = state;

  const falStubUrl = `data:text/javascript;base64,${Buffer.from(`
    const state = globalThis.__clipSourceTestState;
    export const fal = {
      config() {},
      storage: {
        async upload(blob) {
          state.uploads.push(blob);
          return "https://fal.example/prepared.mp4";
        },
      },
    };
  `).toString("base64")}#${cacheKey}-fal`;

  const fsStubUrl = `data:text/javascript;base64,${Buffer.from(`
    const state = globalThis.__clipSourceTestState;
    export async function mkdtemp(prefix) { return prefix + "fixture"; }
    export async function writeFile(path, value) { state.files.set(path, Buffer.from(value)); }
    export async function readFile(path) {
      if (!state.files.has(path)) throw new Error("missing file: " + path);
      return state.files.get(path);
    }
    export async function rm() {}
  `).toString("base64")}#${cacheKey}-fs`;

  const childProcessStubUrl = `data:text/javascript;base64,${Buffer.from(`
    import { EventEmitter } from "node:events";
    const state = globalThis.__clipSourceTestState;
    export function spawn(command, args) {
      state.spawnCalls.push({ command, args });
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      queueMicrotask(() => {
        if (command === "ffprobe") {
          const output = args.includes("-select_streams") ? state.audioStreamOutput : state.durationOutput;
          child.stdout.emit("data", Buffer.from(output));
          child.emit("close", 0);
          return;
        }

        if (command === "ffmpeg") {
          const hasSilentAudioSupport =
            args.includes("-map") &&
            args.includes("0:v:0") &&
            args.includes("1:a:0") &&
            args.includes("anullsrc=channel_layout=stereo:sample_rate=48000");
          if (!hasSilentAudioSupport) {
            child.stderr.emit("data", Buffer.from("missing silent audio support"));
            child.emit("close", 1);
            return;
          }
          state.files.set(args[args.length - 1], state.outputVideo);
          child.emit("close", 0);
          return;
        }

        child.stderr.emit("data", Buffer.from("unexpected command"));
        child.emit("close", 1);
      });
      return child;
    }
  `).toString("base64")}#${cacheKey}-child`;

  const osStubUrl = `data:text/javascript;base64,${Buffer.from(`
    export function tmpdir() { return "/tmp"; }
  `).toString("base64")}#${cacheKey}-os`;

  const pathStubUrl = `data:text/javascript;base64,${Buffer.from(`
    export function join(...parts) {
      return parts.join("/").replace(/\\/+/g, "/");
    }
  `).toString("base64")}#${cacheKey}-path`;

  const loaded = await loadTypeScriptModule("src/lib/clip-source.ts", {
    "@fal-ai/client": falStubUrl,
    "node:child_process": childProcessStubUrl,
    "node:fs/promises": fsStubUrl,
    "node:os": osStubUrl,
    "node:path": pathStubUrl,
  }, cacheKey);

  return { ...loaded, state };
}

async function postClip(body) {
  const { POST } = await loadClipRoute();
  const response = await POST(
    new Request("http://localhost/api/clip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

  return response.json();
}

async function postRawClip(body) {
  const { POST } = await loadClipRoute();
  return POST(
    new Request("http://localhost/api/clip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
}

test("clip page renders the default clip surface", async () => {
  const ClipStudioPage = await loadPageComponent();
  const pageHtml = renderToStaticMarkup(React.createElement(ClipStudioPage));
  const pageSource = await read("src/app/agent/clip/page.tsx");

  assert.match(pageHtml, /Upload source video/, "clip page must expose source-video upload");
  assert.match(pageHtml, /Paste a video link/, "clip page must expose a paste-url fallback");
  assert.match(pageHtml, /How many clips do you want\?/, "clip page must render the clip-count prompt");
  assert.match(pageHtml, /Recommended: 30s\+ source video/, "clip page must show the 30s recommendation");
  assert.match(
    pageHtml,
    /We(?:'|&#x27;)ll generate up to 5 clips\. Shorter videos may produce fewer usable highlights\./,
    "clip page must render the default helper copy",
  );
  assert.match(
    pageHtml,
    /Short source\? We(?:'|&#x27;)ll prep it automatically before clipping\./,
    "clip page must tell users short videos are handled automatically",
  );
  assert.match(pageHtml, /Generated 0 of up to 5 clips/, "clip page must reserve the clip-pack result summary");
  assert.match(pageHtml, /Recent clip packs/, "clip page must render completed clip history");
  assert.doesNotMatch(pageHtml, /heygen/i, "clip page user-facing copy must not mention the provider");
  for (const label of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]) {
    assert.match(pageHtml, new RegExp(`>${label}<`), `clip page must render button label ${label}`);
  }
  for (const endpoint of ["/api/upload", "/api/clip", "/api/clip-status", "/api/generations"]) {
    assert.match(pageSource, new RegExp(endpoint), `clip page must wire ${endpoint}`);
  }
  assert.match(pageSource, /Source must be a video file/, "clip page must reject non-video uploads before submit");
});

test("clip route normalizes clipCount safely", async () => {
  assert.equal((await postClip({ clipCount: 7 })).clipCount, 7, "clip submit route must keep valid in-range clip counts");
  assert.equal((await postClip({ clipCount: "nope" })).clipCount, 5, "clip submit route must default invalid clip counts");
  assert.equal((await postClip({ clipCount: "7.9" })).clipCount, 5, 'clip submit route must default decimal strings like "7.9"');
  assert.equal((await postClip({ clipCount: "2abc" })).clipCount, 5, 'clip submit route must default malformed strings like "2abc"');
  assert.equal((await postClip(null)).clipCount, 5, "clip submit route must default a null JSON body");
  assert.equal((await postClip([])).clipCount, 5, "clip submit route must default an array JSON body");
  assert.equal((await postClip("hello")).clipCount, 5, "clip submit route must default a string JSON body");
  assert.equal((await postClip(42)).clipCount, 5, "clip submit route must default a number JSON body");
  assert.equal((await postClip(false)).clipCount, 5, "clip submit route must default a boolean JSON body");
  assert.equal((await postClip({ clipCount: 0 })).clipCount, 1, "clip submit route must clamp low clip counts to 1");
  assert.equal((await postClip({ clipCount: 99 })).clipCount, 10, "clip submit route must clamp high clip counts to 10");
});

test("clip route rejects malformed JSON payloads", async () => {
  const response = await postRawClip("{");

  assert.equal(response.status, 400, "clip submit route must return 400 for malformed JSON");
  assert.deepEqual(
    await response.json(),
    { error: "Invalid JSON body" },
    "clip submit route must return a JSON error payload for malformed JSON",
  );
});

test("clip-status route requires a request id", async () => {
  const { GET: getClipStatus } = await loadClipStatusRoute();
  const response = await getClipStatus(new Request("http://localhost/api/clip-status"));
  assert.equal(response.status, 400, "clip status route must reject missing request ids");
  assert.deepEqual(await response.json(), { error: "Missing requestId" });
});

test("clip route refunds and fails when pending persistence is missing after submit", async () => {
  const { POST, state } = await loadClipRoute({
    createPendingResult: null,
    submitClipJobResult: "clip-job-refund-test",
  });
  const response = await POST(
    new Request("http://localhost/api/clip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ videoUrl: "https://cdn.example.com/source.mp4", clipCount: 4 }),
    }),
  );

  assert.equal(response.status, 500, "clip submit route must not report success when persistence fails");
  assert.deepEqual(
    await response.json(),
    { error: "Failed to persist clip job" },
    "clip submit route must return a controlled persistence failure payload",
  );
  assert.equal(state.submitCalls.length, 1, "clip submit route must submit the HeyGen job before detecting persistence failure");
  assert.equal(state.createPendingCalls.length, 1, "clip submit route must attempt to persist the pending row");
  assert.equal(state.refundCalls, 1, "clip submit route must refund the charge when the pending row is missing");
});

test("clip-status route persists completed clip metadata and serves cached clips consistently", async () => {
  const completedClips = [
    {
      id: "clip-1",
      url: "https://cdn.example.com/clip-1.mp4",
      title: "Hook",
      transcript: "First highlight",
      thumbnailUrl: "https://cdn.example.com/clip-1.jpg",
      startSeconds: 5,
      endSeconds: 14,
      durationSeconds: 9,
    },
    {
      id: "clip-2",
      url: "https://cdn.example.com/clip-2.mp4",
      title: "CTA",
      transcript: "Second highlight",
      thumbnailUrl: "https://cdn.example.com/clip-2.jpg",
      startSeconds: 20,
      endSeconds: 31,
      durationSeconds: 11,
    },
  ];
  const { GET, state } = await loadClipStatusRoute({
    jobRow: {
      id: "asset-pending",
      status: "pending",
      user_id: null,
      charge_ref: "charge-1",
      charge_reason: "heygen-clip",
      cost: 150,
    },
    statusResult: {
      status: "completed",
      progress: 100,
      clips: completedClips,
    },
  });

  const liveResponse = await GET(new Request("http://localhost/api/clip-status?requestId=req-123"));
  assert.equal(liveResponse.status, 200, "clip status route must return provider completion responses");
  assert.deepEqual(
    state.markDoneCalls[0]?.opts?.meta?.clips,
    completedClips,
    "clip status route must persist the full completed clip metadata in meta.clips",
  );
  assert.deepEqual(
    state.markDoneCalls[0]?.urls,
    completedClips.map((clip) => clip.url),
    "clip status route must still persist clip urls for terminal rows",
  );

  const { GET: getCached } = await loadClipStatusRoute({
    jobRow: {
      id: "asset-done",
      status: "done",
      urls: completedClips.map((clip) => clip.url),
      meta: { clips: completedClips },
    },
  });
  const cachedResponse = await getCached(new Request("http://localhost/api/clip-status?requestId=req-123"));
  const cachedJson = await cachedResponse.json();
  assert.deepEqual(
    cachedJson.clips,
    completedClips,
    "clip status route must reconstruct cached clips from persisted metadata when available",
  );
});

test("clip-status route prefers owner-scoped request lookup for authenticated users", async () => {
  const { GET, state } = await loadClipStatusRoute({
    userId: "user-123",
    userScopedJobRow: {
      id: "asset-done",
      status: "done",
      urls: ["https://cdn.example.com/owned.mp4"],
      meta: null,
    },
    jobRow: {
      id: "asset-other-user",
      status: "done",
      urls: ["https://cdn.example.com/other.mp4"],
      meta: null,
    },
  });

  const response = await GET(new Request("http://localhost/api/clip-status?requestId=req-owned"));
  const json = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(
    state.findByRequestIdForUserCalls,
    [{ requestId: "req-owned", userId: "user-123" }],
    "clip status route must use the owner-scoped lookup when a user id is available",
  );
  assert.equal(state.findByRequestIdCalls.length, 0, "clip status route must not fall back to raw request lookup for authenticated users");
  assert.deepEqual(
    json.clips,
    [{ id: "0", url: "https://cdn.example.com/owned.mp4" }],
    "clip status route must respond from the owner-scoped row",
  );
});

test("proxy redirects unauthenticated clip endpoints to login", async () => {
  const { proxy } = await loadProxyModule();
  for (const pathname of ["/api/clip", "/api/clip-status"]) {
    const redirect = proxy(new NextRequest(`http://localhost${pathname}`));
    assert.equal(redirect.status, 307, `proxy must redirect unauthenticated ${pathname} requests`);
    assert.equal(
      redirect.headers.get("location"),
      "http://localhost/login",
      `proxy must send unauthenticated ${pathname} requests to /login`,
    );
  }
});

test("clip backend uses current clip api and short-video preparation", async () => {
  const heygenSrc = await read("src/lib/heygen.ts");
  assert.match(heygenSrc, /\/v3\/clips/, "HeyGen client must use /v3/clips");
  assert.match(heygenSrc, /max_clips/, "HeyGen client must map clip count to max_clips");
  assert.doesNotMatch(heygenSrc, /duration_types/, "legacy duration_types must be removed");

  const sourceSrc = await read("src/lib/clip-source.ts");
  assert.match(sourceSrc, /ffprobe/, "clip source helper must probe duration with ffprobe");
  assert.match(sourceSrc, /tpad=stop_mode=clone/, "short-video prep must freeze-frame extend video");
  assert.match(sourceSrc, /apad/, "short-video prep must pad audio with silence");

  const guardSrc = await read("src/lib/url-guard.ts");
  assert.match(guardSrc, /isSafePublicHttpsUrl/, "clip routes need a public https SSRF guard");
});

test("isSafePublicHttpsUrl allows public https urls and blocks local targets", async () => {
  const { isSafePublicHttpsUrl } = await loadUrlGuardModule();

  assert.equal(isSafePublicHttpsUrl("https://example.com/video.mp4"), true, "guard must allow public https urls");
  assert.equal(isSafePublicHttpsUrl("https://sub.example.com/path?q=1"), true, "guard must allow normal public subdomains");

  assert.equal(isSafePublicHttpsUrl("http://example.com/video.mp4"), false, "guard must reject non-https urls");
  assert.equal(isSafePublicHttpsUrl("https://localhost/video.mp4"), false, "guard must reject localhost");
  assert.equal(isSafePublicHttpsUrl("https://0/video.mp4"), false, "guard must reject unspecified shorthand hosts");
  assert.equal(isSafePublicHttpsUrl("https://0.0.0.0/video.mp4"), false, "guard must reject unspecified ipv4");
  assert.equal(isSafePublicHttpsUrl("https://127.0.0.1/video.mp4"), false, "guard must reject loopback ipv4");
  assert.equal(isSafePublicHttpsUrl("https://10.0.0.5/video.mp4"), false, "guard must reject private 10/8 targets");
  assert.equal(isSafePublicHttpsUrl("https://metadata/video.mp4"), false, "guard must reject metadata-style hosts");
  assert.equal(isSafePublicHttpsUrl("not-a-url"), false, "guard must reject invalid urls");
});

test("submitClipJob uses /v3/clips and sends max_clips", async () => {
  const { submitClipJob } = await loadHeygenModule();
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.HEYGEN_API_KEY;
  const calls = [];

  process.env.HEYGEN_API_KEY = "test-key";
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ data: { clip_job_id: "clip-job-123" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const id = await submitClipJob({
      videoUrl: "https://cdn.example.com/source.mp4",
      maxClips: 12,
      title: "A".repeat(300),
    });

    assert.equal(id, "clip-job-123", "submitClipJob must return the HeyGen clip job id");
    assert.equal(calls.length, 1, "submitClipJob must make one HeyGen request");
    assert.equal(calls[0].url, "https://api.heygen.com/v3/clips", "submitClipJob must call the current clip endpoint");

    const body = JSON.parse(String(calls[0].init.body));
    assert.equal(body.max_clips, 10, "submitClipJob must clamp clip count into max_clips");
    assert.equal(body.video.url, "https://cdn.example.com/source.mp4", "submitClipJob must send the source video url");
    assert.equal(body.aspect_ratio, "9:16", "submitClipJob must default aspect ratio to 9:16");
    assert.equal(body.enable_caption, true, "submitClipJob must enable captions by default");
    assert.equal(body.title.length, 255, "submitClipJob must trim titles to 255 chars");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.HEYGEN_API_KEY;
    else process.env.HEYGEN_API_KEY = originalApiKey;
  }
});

test("submitClipJob normalizes malformed maxClips to a safe integer", async () => {
  const { submitClipJob } = await loadHeygenModule();
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.HEYGEN_API_KEY;
  const calls = [];

  process.env.HEYGEN_API_KEY = "test-key";
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ data: { clip_job_id: "clip-job-456" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    await submitClipJob({
      videoUrl: "https://cdn.example.com/source.mp4",
      maxClips: Number.NaN,
    });

    const body = JSON.parse(String(calls[0].init.body));
    assert.equal(body.max_clips, 5, "submitClipJob must default malformed maxClips to a safe integer");
    assert.notEqual(body.max_clips, null, "submitClipJob must never serialize malformed maxClips as null");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.HEYGEN_API_KEY;
    else process.env.HEYGEN_API_KEY = originalApiKey;
  }
});

test("getClipJobStatus normalizes HeyGen clip responses", async () => {
  const { getClipJobStatus } = await loadHeygenModule();
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.HEYGEN_API_KEY;

  process.env.HEYGEN_API_KEY = "test-key";
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: {
      status: "completed",
      progress_percentage: "88.5",
      clips: [
        {
          clip_id: "clip-1",
          video_url: "https://cdn.example.com/clip-1.mp4",
          title: "Best moment",
          transcript: "Hello there",
          thumbnail_url: "https://cdn.example.com/clip-1.jpg",
          start_time: "12.5",
          end_time: 22,
          duration: "9.5",
        },
      ],
    },
  }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

  try {
    assert.deepEqual(
      await getClipJobStatus("clip-job-123"),
      {
        status: "completed",
        progress: 88.5,
        clips: [
          {
            id: "clip-1",
            url: "https://cdn.example.com/clip-1.mp4",
            title: "Best moment",
            transcript: "Hello there",
            thumbnailUrl: "https://cdn.example.com/clip-1.jpg",
            startSeconds: 12.5,
            endSeconds: 22,
            durationSeconds: 9.5,
          },
        ],
      },
      "getClipJobStatus must normalize clip result fields and status",
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.HEYGEN_API_KEY;
    else process.env.HEYGEN_API_KEY = originalApiKey;
  }
});

test("prepareClipSource downloads a short source once before probing and padding", async () => {
  const originalFetch = globalThis.fetch;
  const { prepareClipSource, state } = await loadClipSourceModule({ durationOutput: "12.5\n" });

  globalThis.fetch = async (url) => {
    state.fetchCalls.push(url);
    return new Response(Buffer.from("source-video"), { status: 200 });
  };

  try {
    const prepared = await prepareClipSource("https://cdn.example.com/source.mp4");

    assert.equal(state.fetchCalls.length, 1, "prepareClipSource must download the source video once");
    assert.equal(prepared.sourceUrl, "https://fal.example/prepared.mp4", "prepareClipSource must upload the padded source");
    assert.equal(prepared.originalDurationSeconds, 12.5, "prepareClipSource must preserve the probed duration");
    assert.equal(prepared.preparedDurationSeconds, 30, "prepareClipSource must extend short sources to 30 seconds");
    assert.equal(prepared.prepared, true, "prepareClipSource must mark short sources as prepared");
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__clipSourceTestState;
  }
});

test("prepareClipSource pads silent videos by generating fallback audio", async () => {
  const originalFetch = globalThis.fetch;
  const { prepareClipSource, state } = await loadClipSourceModule({ durationOutput: "8\n" });

  globalThis.fetch = async () => {
    state.fetchCalls.push("fetch");
    return new Response(Buffer.from("source-video"), { status: 200 });
  };

  try {
    await prepareClipSource("https://cdn.example.com/silent.mp4");
    const ffmpegCall = state.spawnCalls.find((call) => call.command === "ffmpeg");
    assert.ok(ffmpegCall, "prepareClipSource must invoke ffmpeg for short sources");
    assert.ok(
      ffmpegCall.args.includes("anullsrc=channel_layout=stereo:sample_rate=48000"),
      "prepareClipSource must generate silent audio when the source has no audio stream",
    );
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__clipSourceTestState;
  }
});
