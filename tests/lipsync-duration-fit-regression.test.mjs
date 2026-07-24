import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const mediaFit = readFileSync("src/lib/media-fit.ts", "utf8");
const generateVideoRoute = readFileSync("src/app/api/generate-video/route.ts", "utf8");
const spokespersonPage = readFileSync("src/app/agent/spokesperson/page.tsx", "utf8");

test("lipsync fit preserves full cloned audio when audio is longer than video", () => {
  assert.doesNotMatch(
    mediaFit,
    /trimToFal\(opts\.audioUrl,\s*target,\s*"audio"\)/,
    "long translated or cloned audio must not be cut; fitForLipsync should adjust the video instead",
  );

  assert.match(
    mediaFit,
    /audioSec\s*>\s*videoSec[\s\S]*extendVideoForAudioToFal/,
    "when audio is longer than video, fitForLipsync should call the video extension path",
  );
});

test("lipsync fit implements freeze, slow-motion, and loop video extension strategies", () => {
  assert.match(mediaFit, /video_extended_freeze/, "tiny overruns should be padded with a frozen tail frame");
  assert.match(mediaFit, /tpad=stop_mode=clone/, "frozen-tail extension should use ffmpeg tpad clone mode");

  assert.match(mediaFit, /video_slowed/, "moderate overruns such as 12s to 15s should slow the whole clip");
  assert.match(mediaFit, /setpts=\$\{factor\.toFixed\(6\)\}\*PTS/, "slow-motion extension should stretch video PTS");

  assert.match(mediaFit, /video_extended_loop/, "large overruns should loop the source video");
  assert.match(mediaFit, /"-stream_loop",\s*"-1"/, "loop extension should use ffmpeg stream_loop");
});

test("every fitted lipsync video keeps a valid AAC audio track for HeyGen", () => {
  assert.doesNotMatch(
    mediaFit,
    /"-an"/,
    "HeyGen validates the fitted MP4 audio stream, so auto-fit output cannot strip audio",
  );
  assert.match(
    mediaFit,
    /anullsrc=channel_layout=stereo:sample_rate=48000/,
    "a silent fallback source guarantees audio even when the original upload has no track",
  );
  assert.match(mediaFit, /"-map",\s*"1:a:0"/, "the fallback audio stream must be mapped into the MP4");
  assert.match(mediaFit, /"-c:a",\s*"aac"/, "HeyGen should receive a broadly compatible AAC audio track");
  assert.equal(
    (mediaFit.match(/\.\.\.lipsyncAacAudioArgs\(/g) || []).length,
    4,
    "trim, freeze, slow-motion, and loop fitting must all include the shared audio track",
  );
});

test("generate-video returns the lipsync fit action so the UI can explain what happened", () => {
  assert.match(generateVideoRoute, /fitAction/, "API response should include fitAction");
  assert.match(spokespersonPage, /fitAction\?:/, "spokesperson client should type the returned fitAction");
  assert.match(spokespersonPage, /video_slowed/, "client notice should mention the slow-motion path");
  assert.match(spokespersonPage, /video_extended_loop/, "client notice should mention the loop extension path");
});
