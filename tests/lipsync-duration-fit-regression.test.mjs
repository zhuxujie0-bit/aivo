import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const generateVideoRoute = readFileSync("src/app/api/generate-video/route.ts", "utf8");
const spokespersonPage = readFileSync("src/app/agent/spokesperson/page.tsx", "utf8");
const clientError = readFileSync("src/lib/client-error.ts", "utf8");
const heygenClient = readFileSync("src/lib/heygen.ts", "utf8");

test("lipsync lets HeyGen dynamically match the output duration without a local video transcode", () => {
  assert.match(
    generateVideoRoute,
    /enableDynamicDuration:\s*true/,
    "the route must explicitly request HeyGen's supported dynamic-duration behavior",
  );
  assert.doesNotMatch(
    generateVideoRoute,
    /fitForLipsync|media-fit|video_extended_freeze|video_extended_loop|video_trimmed/,
    "the submit request must not download, transcode, and re-host the user's source clip",
  );
  assert.doesNotMatch(
    spokespersonPage,
    /fitAction\?:|video_extended_freeze|video_extended_loop|video_trimmed/,
    "the client must not report a local trim or frame extension that no longer occurs",
  );
  assert.match(
    heygenClient,
    /enable_dynamic_duration:\s*args\.enableDynamicDuration\s*\?\?\s*true/,
    "the HeyGen payload must preserve the dynamic-duration option all the way to the provider",
  );
});

test("a provider speaker-detection rejection gives the creator a useful next step", () => {
  assert.match(
    clientError,
    /no speaker is detected[\s\S]*未检测到清晰的口播人脸/,
    "the provider's speaker-detection failure should be translated into an actionable Chinese message",
  );
});

test("a slow HeyGen status lookup cannot make the browser mark a live render as failed", () => {
  assert.match(
    heygenClient,
    /const HEYGEN_REQUEST_TIMEOUT_MS\s*=\s*15_000/,
    "the server must stop a stalled provider-status request before the browser poll expires",
  );
  assert.match(
    heygenClient,
    /AbortSignal\.timeout\(HEYGEN_REQUEST_TIMEOUT_MS\)/,
    "every HeyGen request must have a bounded network wait",
  );
  assert.match(
    spokespersonPage,
    /\/api\/video-status\?\$\{query\.toString\(\)\}[\s\S]{0,160}45_000/,
    "the browser must leave a buffer beyond the server-side provider timeout",
  );
});

test("lipsync submit sends the original sources with HeyGen dynamic duration enabled", () => {
  const program = String.raw`
    process.env.HEYGEN_API_KEY = "unit-test-key";
    process.env.DATABASE_URL = "";
    const captured = [];
    globalThis.fetch = async (url, init) => {
      captured.push({ url: String(url), body: JSON.parse(String(init?.body || "{}")) });
      return new Response(JSON.stringify({ data: { lipsync_id: "local-contract-id" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const heygenModule = await import("./src/lib/heygen.ts");
    const id = await heygenModule.default.submitLipsync({
      videoUrl: "https://example.test/source.mp4",
      audioUrl: "https://example.test/voice.mp3",
      enableDynamicDuration: true,
    });
    if (id !== "local-contract-id" || captured.length !== 1) throw new Error("unexpected submit result");
    console.log(JSON.stringify(captured[0]));
  `;
  const captured = JSON.parse(execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type", "module", "-e", program],
    { cwd: process.cwd(), encoding: "utf8" },
  ));

  assert.equal(new URL(captured.url).pathname, "/v3/lipsyncs");
  assert.equal(captured.body.enable_dynamic_duration, true);
  assert.equal(captured.body.video.url, "https://example.test/source.mp4");
  assert.equal(captured.body.audio.url, "https://example.test/voice.mp3");
});
