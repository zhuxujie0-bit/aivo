import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const generateVideoRoute = readFileSync("src/app/api/generate-video/route.ts", "utf8");
const spokespersonPage = readFileSync("src/app/agent/spokesperson/page.tsx", "utf8");
const clientError = readFileSync("src/lib/client-error.ts", "utf8");
const heygenClient = readFileSync("src/lib/heygen.ts", "utf8");
const mediaFit = readFileSync("src/lib/media-fit.ts", "utf8");

test("lipsync auto-fits near-edge duration mismatches before submitting to HeyGen", () => {
  assert.match(
    generateVideoRoute,
    /fitForLipsync/,
    "the route must fit durations before the paid lipsync render is submitted",
  );
  assert.match(
    generateVideoRoute,
    /submitLipsync\(\{[\s\S]*?videoUrl:\s*lipVideoUrl[\s\S]*?audioUrl:\s*lipAudioUrl/,
    "HeyGen must receive the fitted media URLs, not always the original pair",
  );
  assert.match(
    spokespersonPage,
    /audioDurationMs:\s*ttsDurationMs[\s\S]*videoDurationMs:\s*clipDurationMs/,
    "the browser's measured durations should be passed as hints to avoid unnecessary probes",
  );
  assert.match(
    mediaFit,
    /const FIT_SAFETY_TOLERANCE\s*=\s*0\.12/,
    "the local fit must stay below HeyGen's hard 15% tolerance",
  );
});

test("lipsync fits the production 23.91s audio versus rounded 21s video case", () => {
  const program = String.raw`
    const mediaFit = await import("./src/lib/media-fit.ts");
    const { planLipsyncDurationFit } = mediaFit.default ?? mediaFit;
    console.log(JSON.stringify(planLipsyncDurationFit({ videoSec: 21, audioSec: 23.91 })));
  `;
  const plan = JSON.parse(execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type", "module", "-e", program],
    { cwd: process.cwd(), encoding: "utf8" },
  ));

  assert.deepEqual(plan, { action: "loop-video", targetSec: 23.91 });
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
