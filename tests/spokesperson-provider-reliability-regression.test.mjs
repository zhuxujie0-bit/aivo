import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Qwen voice handles remain usable and resolve their Fal key through provider config", async () => {
  const voice = await read("src/lib/fal-qwen-voice.ts");
  const providers = await read("src/lib/media-provider-config.ts");

  assert.match(voice, /resolveMediaProviderForUseCase\("digital-human-voice"\)/);
  assert.doesNotMatch(voice, /payload\.expiresAt\s*<\s*Date\.now\(\)/);
  assert.doesNotMatch(voice, /invalid or expired qwen voice id/);
  assert.match(providers, /id:\s*"fal-qwen-voice"/);
  assert.match(providers, /useCase:\s*"digital-human-voice"/);
  assert.match(providers, /provider:\s*"fal"/);
  assert.match(providers, /apiKeyEnv:\s*"FAL_KEY"/);
});

test("accepted Fal ASR and TTS jobs return processing instead of a false failure", async () => {
  const tts = await read("src/app/api/tts/route.ts");
  const asr = await read("src/app/api/extract-script/route.ts");
  const page = await read("src/app/agent/spokesperson/page.tsx");

  for (const route of [tts, asr]) {
    assert.equal((route.match(/isFalQueuePendingError\(/g) || []).length, 2);
    assert.match(route, /isFalQueuePendingError\([^)]*\)[\s\S]{0,180}status:\s*"processing"[\s\S]{0,180}requestId:[\s\S]{0,180}status:\s*202/s);
    assert.match(route, /status:\s*202/);
  }
  assert.match(page, /async function postSpokespersonStageUntilReady/);
  assert.match(page, /postSpokespersonStageUntilReady<\{ script: string \}>\("\/api\/extract-script", body\)/);
  assert.match(page, /postSpokespersonStageUntilReady<\{ audioUrl: string; durationMs\?: number; translatedText\?: string; cost\?: number \}>\("\/api\/tts", ttsBody\)/);
});

test("HeyGen digital-human tasks use truthful provider metadata and never return before persistence", async () => {
  const route = await read("src/app/api/generate-video/route.ts");
  const heygenStart = route.indexOf("const heygenModel = HEYGEN_MODEL[heygenKind]");
  const heygenEnd = route.indexOf("const input = selected.buildInput()");
  const heygen = route.slice(heygenStart, heygenEnd);

  assert.ok(heygenStart >= 0 && heygenEnd > heygenStart, "expected HeyGen submission branch");
  assert.match(heygen, /provider:\s*"heygen"/);
  assert.match(heygen, /sealVideoToken\(heygenModel,\s*"heygen"/);
  assert.match(heygen, /const persisted = Boolean\(asset\) \|\| Boolean\(renderJob\)/);
  assert.match(heygen, /if \(!persisted\)/);
  assert.doesNotMatch(heygen, /persistencePending/);
});

test("provider callbacks are implemented and the sweeper repairs delayed spokesperson asset binds", async () => {
  const spokespersonCallback = await read("src/app/api/provider-callback/spokesperson/route.ts");
  const videoCallback = await read("src/app/api/provider-callback/video/route.ts");
  const webhookVerifier = await read("src/lib/fal-webhook.ts");
  const instrumentation = await read("src/instrumentation.node.ts");

  assert.match(spokespersonCallback, /openSpokespersonProviderCallback/);
  assert.match(spokespersonCallback, /verifyFalWebhookSignature/);
  assert.match(spokespersonCallback, /req\.arrayBuffer\(\)/);
  assert.match(spokespersonCallback, /resumeTranscription/);
  assert.match(spokespersonCallback, /resumeSynthesizeSpeech/);
  assert.match(spokespersonCallback, /getVoiceCloneStatus/);
  assert.match(videoCallback, /openVideoProviderCallback/);
  assert.match(videoCallback, /verifyFalWebhookSignature/);
  assert.match(videoCallback, /after\(/);
  assert.match(videoCallback, /captureVideoAsset/);
  assert.match(webhookVerifier, /x-fal-webhook-signature/);
  assert.match(webhookVerifier, /Ed25519/);
  assert.match(instrumentation, /reconcilePendingSpokespersonAssets/);
  assert.match(instrumentation, /await reconcilePendingSpokespersonAssets\(\)/);
});

test("Fal queue yields before route execution limits and accepted-but-unpersisted work refunds cleanly", async () => {
  const queue = await read("src/lib/fal-queue.ts");
  const asr = await read("src/app/api/extract-script/route.ts");
  const tts = await read("src/app/api/tts/route.ts");
  const clone = await read("src/app/api/voice-clone/route.ts");

  assert.match(queue, /options\.timeoutMs \?\? 35_000/);
  for (const route of [asr, tts]) {
    assert.match(route, /let providerRequestPersisted = false/);
    assert.match(route, /providerRequestPersisted = true/);
    assert.match(route, /if \(!providerRequestPersisted \|\| isFalQueueTerminalError\(err\)\)/);
    assert.match(route, /await charge\.refund\(\)/);
  }
  assert.match(clone, /let providerRequestPersisted = false/);
  assert.match(clone, /providerRequestPersisted = true/);
  assert.match(clone, /if \(!providerRequestPersisted\)/);
  assert.match(clone, /await charge\?\.refund\(\)/);
});
