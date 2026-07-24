import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function loadTypeScriptModule(path) {
  const source = await read(path);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  const encoded = Buffer.from(transpiled.outputText, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}#${Date.now()}-${Math.random()}`);
}

test("Fal Qwen voice handles are encrypted, authenticated, and host checked", async () => {
  const source = await read("src/lib/fal-qwen-voice.ts");

  assert.match(source, /FAL_QWEN_VOICE_PREFIX\s*=\s*"fal-qwen:"/);
  assert.match(source, /seal\(JSON\.stringify\(payload\)\)/);
  assert.match(source, /userId:\s*string/);
  assert.match(source, /jobId:\s*string/);
  assert.match(source, /expiresAt:\s*number/);
  assert.match(source, /open\(token\)/);
  assert.match(source, /isAllowedImageHost/);
  assert.match(source, /isAllowedConfiguredMediaUrl/);
  assert.doesNotMatch(source, /Buffer\.from\(embeddingUrl\).*base64url/s);
});

test("voice-handle encryption rejects a tampered token", async () => {
  process.env.MEDIA_PROXY_SECRET = "qwen-voice-handle-regression-secret";
  const { seal, open } = await loadTypeScriptModule("src/lib/seal.ts");
  const token = seal("https://fal.media/example/voice.safetensors");

  assert.equal(open(token), "https://fal.media/example/voice.safetensors");
  const index = Math.floor(token.length / 2);
  const replacement = token[index] === "A" ? "B" : "A";
  const tampered = `${token.slice(0, index)}${replacement}${token.slice(index + 1)}`;
  assert.equal(open(tampered), null);
});

test("Fal Qwen clone uses the 1.7B queue model and rehosts the embedding", async () => {
  const source = await read("src/lib/fal-qwen-voice.ts");

  assert.match(source, /fal-ai\/qwen-3-tts\/clone-voice\/1\.7b/);
  assert.match(source, /fal\.queue\.submit\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /audio_url:\s*audioUrl/);
  assert.match(source, /fal\.queue\.status\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /fal\.queue\.result\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /speaker_embedding\?\.url/);
  assert.match(source, /rehostAssetUrls\(/);
  assert.match(source, /encodeFalQwenVoiceId\(hostedUrl,\s*access\.userId,\s*access\.jobId\)/);
  assert.match(source, /ensureTrustedEmbeddingUrl/);
  assert.match(source, /fal\.storage\.upload/);
});

test("Fal Qwen clone fails closed without a configured Fal key", async () => {
  const source = await read("src/lib/fal-qwen-voice.ts");

  assert.match(source, /function requireFalKey\(\)/);
  assert.match(source, /FAL_KEY is not configured/);
  assert.match(source, /submitFalQwenVoiceClone[\s\S]*?requireFalKey\(\)/);
  assert.match(source, /getFalQwenVoiceCloneStatus[\s\S]*?requireFalKey\(\)/);
});

test("spokesperson clone entrypoints use Fal Qwen instead of HeyGen", async () => {
  const source = await read("src/lib/spokesperson.ts");

  assert.match(source, /submitFalQwenVoiceClone/);
  assert.match(source, /getFalQwenVoiceCloneStatus/);
  assert.match(
    source,
    /submitVoiceClone[\s\S]*?submitFalQwenVoiceClone\(audioUrl,\s*referenceText,\s*options\)/,
  );
  assert.match(source, /getVoiceCloneStatus[\s\S]*?getFalQwenVoiceCloneStatus\(cloneId,\s*access\)/);
  assert.doesNotMatch(source, /submitVoiceCloneHeyGen/);
  assert.doesNotMatch(source, /getVoiceCloneStatusHeyGen/);
  assert.doesNotMatch(source, /cloneVoiceHeyGen/);
});

test("TTS routes preset, Qwen, and legacy HeyGen voice IDs separately", async () => {
  const provider = await read("src/lib/fal-qwen-voice.ts");
  const orchestration = await read("src/lib/spokesperson.ts");
  const route = await read("src/app/api/tts/route.ts");

  assert.match(provider, /speaker_voice_embedding_file_url:\s*embeddingUrl/);
  assert.match(provider, /language:\s*"Auto"/);
  assert.match(provider, /QWEN_TTS_MAX_NEW_TOKENS\s*=\s*360/);
  assert.match(provider, /max_new_tokens:\s*QWEN_TTS_MAX_NEW_TOKENS/);
  assert.match(provider, /runFalQueueRequest<[\s\S]*?FAL_QWEN_VOICE_TTS_MODEL/);
  assert.match(orchestration, /isFalQwenVoiceId\(voiceId\)/);
  assert.match(orchestration, /synthesizeFalQwenSpeech/);
  assert.match(orchestration, /synthesizeSpeechHeyGen/);
  assert.match(route, /isValidSpokespersonVoiceId/);
  assert.doesNotMatch(route, /\{2,80\}/);
});

test("non-default Qwen speed uses FFmpeg atempo and returns fal-hosted audio", async () => {
  const source = await read("src/lib/spokesperson.ts");

  assert.match(source, /async function adjustAudioSpeed/);
  assert.match(source, /"-filter:a",\s*`atempo=\$\{speed\}`/);
  assert.match(source, /fal\.storage\.upload/);
  assert.match(source, /clampedSpeed === 1/);
});

test("spokesperson clone UI stays provider-neutral", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(source, /10 秒以上/);
  assert.match(source, /开始克隆/);
  assert.doesNotMatch(source, /HeyGen 音色|voice slots?|音色数量已满/i);
});

test("voice clone and TTS reject inactive device sessions before provider calls", async () => {
  const cloneRoute = await read("src/app/api/voice-clone/route.ts");
  const ttsRoute = await read("src/app/api/tts/route.ts");

  assert.match(cloneRoute, /resolveActiveUserSession/);
  assert.match(cloneRoute, /inactiveSessionResponse/);
  assert.doesNotMatch(cloneRoute, /resolveUserId/);
  assert.ok(
    cloneRoute.indexOf("resolveActiveUserSession(req)") < cloneRoute.indexOf("const { cloneId } = await submitVoiceClone("),
    "voice clone POST must validate the active database session before submitting to Fal",
  );

  const getStart = cloneRoute.indexOf("export async function GET");
  const getSource = cloneRoute.slice(getStart);
  assert.ok(
    getSource.indexOf("resolveActiveUserSession(req)") < getSource.indexOf("getVoiceCloneStatus(cloneId,"),
    "voice clone polling must validate the active database session before polling Fal",
  );

  assert.match(ttsRoute, /resolveActiveUserSession/);
  assert.match(ttsRoute, /inactiveSessionResponse/);
  assert.doesNotMatch(ttsRoute, /resolveUserId/);
  assert.ok(
    ttsRoute.indexOf("resolveActiveUserSession(req)") < ttsRoute.indexOf("await synthesizeSpeech("),
    "TTS must validate the active database session before synthesizing speech",
  );
});

test("voice clone submission uses a stable user-job-request credit reference", async () => {
  const source = await read("src/app/api/voice-clone/route.ts");

  assert.match(source, /function voiceCloneChargeRef\(/);
  assert.match(source, /createHash\("sha256"\)/);
  assert.match(
    source,
    /voiceCloneChargeRef\(\s*userId,\s*body\.jobId,\s*voiceCloneInputHash,\s*requestKey,\s*\)/,
  );
  assert.match(
    source,
    /chargeForGeneration\(\s*userId,\s*VOICE_CLONE_SURCHARGE,\s*"voice-clone",\s*chargeRef/s,
  );
  assert.ok(
    source.indexOf("chargeForGeneration(") < source.indexOf("submitVoiceClone("),
    "voice clone must reserve credits before provider submission",
  );
});

test("changing clone or TTS inputs invalidates stale generated audio", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(
    source,
    /function invalidateTts\(\)[\s\S]*?setTtsAudioUrl\(""\)[\s\S]*?setTtsDurationMs\(undefined\)[\s\S]*?setTtsTranslatedText\(""\)/,
  );
  assert.match(source, /async function handleCloneVoice\(\)[\s\S]*?invalidateTts\(\)/);
  assert.match(source, /function selectVoiceMode\([\s\S]*?invalidateTts\(\)/);
  assert.match(source, /function selectPresetVoice\([\s\S]*?invalidateTts\(\)/);
  assert.match(source, /function selectTtsLanguage\([\s\S]*?invalidateTts\(\)/);
  assert.match(source, /function selectSpeechSpeed\([\s\S]*?invalidateTts\(\)/);
  assert.match(source, /function updateRewritten\([\s\S]*?invalidateTts\(\)/);
  assert.match(source, /onChange=\{\(id\) => \{[\s\S]*?selectVoiceMode/);
  assert.match(source, /onChange=\{\(e\) => updateRewritten\(e\.target\.value\)\}/);
  assert.match(source, /onClick=\{\(\) => selectPresetVoice\(v\.id\)\}/);
  assert.match(source, /onClick=\{\(\) => selectTtsLanguage\(l\.id\)\}/);
  assert.match(source, /onClick=\{\(\) => selectSpeechSpeed\(p\.value\)\}/);
});

test("video upload prepares clone audio before the user starts cloning", async () => {
  const page = await read("src/app/agent/spokesperson/page.tsx");
  const route = await read("src/app/api/upload/route.ts");
  const extraction = await read("src/lib/audio-extraction.ts").catch(() => "");

  assert.match(page, /cloneAudioUrl\?:\s*string/);
  assert.match(page, /uploadFiles\(\[file\],\s*\{[\s\S]*?extractAudio:\s*as === "clip"[\s\S]*?spokespersonJobId:\s*jobId/);
  assert.match(page, /clip\?\.cloneAudioUrl/);
  assert.match(route, /searchParams\.get\("extractAudio"\)/);
  assert.match(route, /extractCloneAudioBuffer/);
  assert.match(route, /cloneAudioUrl/);
  assert.match(extraction, /export async function extractCloneAudioBuffer/);
  assert.match(extraction, /"-ac",\s*"1"/);
  assert.match(extraction, /"-ar",\s*"16000"/);
});

test("matching media transcript is sent to Fal as Qwen reference text", async () => {
  const provider = await read("src/lib/fal-qwen-voice.ts");
  const orchestration = await read("src/lib/spokesperson.ts");
  const extractRoute = await read("src/app/api/extract-script/route.ts");
  const cloneRoute = await read("src/app/api/voice-clone/route.ts");
  const ttsRoute = await read("src/app/api/tts/route.ts");
  const page = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(
    provider,
    /submitFalQwenVoiceClone\(\s*audioUrl:\s*string,\s*referenceText\?:\s*string,/s,
  );
  assert.match(provider, /reference_text:\s*referenceText/);
  assert.match(provider, /synthesizeFalQwenSpeech\([\s\S]*?referenceText\?:\s*string/);
  assert.match(
    orchestration,
    /submitVoiceClone\(\s*audioUrl:\s*string,\s*referenceText\?:\s*string,/s,
  );
  assert.match(orchestration, /synthesizeSpeech\([\s\S]*?referenceText\?:\s*string/);
  assert.match(extractRoute, /resolveInput/);
  assert.ok(
    extractRoute.indexOf("resolveInput(") < extractRoute.indexOf("isAllowedImageHost(mediaUrl)"),
    "ASR must unseal proxied upload URLs before validating the provider host",
  );
  assert.match(cloneRoute, /referenceText\?:\s*string/);
  assert.match(
    cloneRoute,
    /submitVoiceClone\(\s*cloneAudioUrl,\s*referenceText,\s*\{\s*webhookUrl\s*\},\s*\)/s,
  );
  assert.match(ttsRoute, /referenceText\?:\s*string/);
  assert.match(
    ttsRoute,
    /synthesizeSpeech\(\s*spokenText,\s*voiceId,\s*body\.speed,\s*referenceText,/s,
  );
  assert.match(page, /sourceScriptIsMediaTranscript/);
  assert.match(page, /updateSourceScript\(j\.script,\s*true\)/);
  assert.match(page, /updateSourceScript\(pastedScript\.trim\(\),\s*false\)/);
  assert.match(
    page,
    /const referenceText = sourceScriptIsMediaTranscript\s*\?\s*sourceScript\.trim\(\)\s*:\s*undefined/,
  );
});
