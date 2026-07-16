# Fal Qwen Voice Clone Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route all new cloned voices and cloned-voice TTS through Fal Qwen3-TTS 1.7B while preserving preset MiniMax voices, historical HeyGen voice IDs, existing billing, and HeyGen lipsync.

**Architecture:** Add a focused Fal Qwen provider module that owns model IDs, queue polling, encrypted voice handles, embedding persistence, and Qwen TTS. Keep `src/lib/spokesperson.ts` as the public orchestration layer, where it routes preset, new Qwen, and legacy HeyGen voice IDs and applies optional FFmpeg speed adjustment.

**Tech Stack:** Next.js 16, TypeScript, `@fal-ai/client`, AES-256-GCM `seal/open`, S3-compatible object storage, `ffmpeg-static`, Node test runner.

## Global Constraints

- New clone requests use `fal-ai/qwen-3-tts/clone-voice/1.7b` only.
- New cloned-voice TTS uses `fal-ai/qwen-3-tts/text-to-speech/1.7b` only.
- Use the existing server-side `FAL_KEY`; do not introduce DashScope configuration.
- Keep HeyGen for digital-human lipsync and legacy saved voice IDs only.
- Keep preset voices on `fal-ai/minimax/speech-02-hd`.
- Preserve the current `POST cloneId -> GET polling -> voiceId` frontend contract.
- Keep `VOICE_CLONE_SURCHARGE` and `TTS_COST`, including idempotent clone charging and TTS refund behavior.
- Voice handles must be encrypted and authenticated; never return a readable embedding URL to the browser.
- Do not modify Bria background replacement, composition, assets, or video generation routing.
- Real Fal or HeyGen calls are opt-in verification because they consume external credits.

---

### Task 1: Define encrypted Fal Qwen voice handles

**Files:**
- Create: `src/lib/fal-qwen-voice.ts`
- Create: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: `seal(plaintext: string): string` and `open(token: string): string | null` from `src/lib/seal.ts`; `isAllowedImageHost()` and `isAllowedConfiguredMediaUrl()` from `src/lib/url-allowlist.ts`.
- Produces: `FAL_QWEN_VOICE_PREFIX`, `isFalQwenVoiceId(id)`, `encodeFalQwenVoiceId(url)`, and `decodeFalQwenVoiceId(id)`.

- [ ] **Step 1: Write the failing voice-handle regression test**

Create `tests/fal-qwen-voice-regression.test.mjs`:

```js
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
  assert.match(source, /seal\(embeddingUrl\)/);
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
  const tail = token.at(-1) === "A" ? "B" : "A";
  assert.equal(open(`${token.slice(0, -1)}${tail}`), null);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL because `src/lib/fal-qwen-voice.ts` does not exist.

- [ ] **Step 3: Implement the minimal encrypted handle helpers**

Start `src/lib/fal-qwen-voice.ts` with:

```ts
import { fal } from "@fal-ai/client";
import { open, seal } from "@/lib/seal";
import {
  isAllowedConfiguredMediaUrl,
  isAllowedImageHost,
} from "@/lib/url-allowlist";

fal.config({ credentials: process.env.FAL_KEY });

export const FAL_QWEN_VOICE_PREFIX = "fal-qwen:";

function isTrustedEmbeddingUrl(url: string): boolean {
  return isAllowedImageHost(url) || isAllowedConfiguredMediaUrl(url);
}

export function isFalQwenVoiceId(id: string): boolean {
  return id.startsWith(FAL_QWEN_VOICE_PREFIX);
}

export function encodeFalQwenVoiceId(embeddingUrl: string): string {
  if (!isTrustedEmbeddingUrl(embeddingUrl)) {
    throw new Error("untrusted qwen voice embedding url");
  }
  return `${FAL_QWEN_VOICE_PREFIX}${seal(embeddingUrl)}`;
}

export function decodeFalQwenVoiceId(voiceId: string): string | null {
  if (!isFalQwenVoiceId(voiceId)) return null;
  const token = voiceId.slice(FAL_QWEN_VOICE_PREFIX.length);
  const embeddingUrl = open(token);
  if (!embeddingUrl || !isTrustedEmbeddingUrl(embeddingUrl)) return null;
  return embeddingUrl;
}
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: PASS.

- [ ] **Step 5: Commit the voice-handle boundary**

```bash
git add src/lib/fal-qwen-voice.ts tests/fal-qwen-voice-regression.test.mjs
git commit -m "feat: add encrypted qwen voice handles"
```

### Task 2: Implement Fal Qwen clone submission and polling

**Files:**
- Modify: `src/lib/fal-qwen-voice.ts`
- Modify: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: `fal.queue.submit/status/result`, `rehostAssetUrls(assetId, urls)`.
- Produces: `VoiceCloneStatusResult`, `submitFalQwenVoiceClone(audioUrl)`, and `getFalQwenVoiceCloneStatus(cloneId)`.

- [ ] **Step 1: Add failing source-contract tests for model IDs and queue lifecycle**

Append:

```js
test("new voice clones use the Fal Qwen 1.7B queue and persist embeddings", async () => {
  const source = await read("src/lib/fal-qwen-voice.ts");

  assert.match(source, /fal-ai\/qwen-3-tts\/clone-voice\/1\.7b/);
  assert.match(source, /fal-ai\/qwen-3-tts\/text-to-speech\/1\.7b/);
  assert.match(source, /fal\.queue\.submit\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /audio_url:\s*audioUrl/);
  assert.match(source, /fal\.queue\.status\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /fal\.queue\.result\(FAL_QWEN_VOICE_CLONE_MODEL/);
  assert.match(source, /speaker_embedding/);
  assert.match(source, /rehostAssetUrls/);
  assert.match(source, /FAL_KEY is not configured/);
  assert.doesNotMatch(source, /submitVoiceCloneHeyGen|cloneVoiceHeyGen/);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL because queue methods and model constants are absent.

- [ ] **Step 3: Add provider-neutral clone types and model constants**

Add:

```ts
import { rehostAssetUrls } from "@/lib/object-storage";

export const FAL_QWEN_VOICE_CLONE_MODEL =
  process.env.FAL_QWEN_VOICE_CLONE_MODEL || "fal-ai/qwen-3-tts/clone-voice/1.7b";
export const FAL_QWEN_VOICE_TTS_MODEL =
  process.env.FAL_QWEN_VOICE_TTS_MODEL || "fal-ai/qwen-3-tts/text-to-speech/1.7b";

export interface VoiceCloneStatusResult {
  status: "processing" | "completed" | "failed";
  voiceId?: string;
  previewUrl?: string;
  error?: string;
}

function requireFalKey(): void {
  if (!process.env.FAL_KEY?.trim()) {
    throw new Error("FAL_KEY is not configured");
  }
}
```

- [ ] **Step 4: Implement submit and status polling**

Add:

```ts
export async function submitFalQwenVoiceClone(audioUrl: string): Promise<string> {
  requireFalKey();
  const submitted = await fal.queue.submit(FAL_QWEN_VOICE_CLONE_MODEL, {
    input: { audio_url: audioUrl },
  });
  if (!submitted.request_id) throw new Error("qwen voice clone returned no request id");
  console.info("[voice-provider] request", {
    provider: "fal-qwen",
    model: FAL_QWEN_VOICE_CLONE_MODEL,
    operation: "clone",
    requestId: submitted.request_id,
    status: "processing",
  });
  return submitted.request_id;
}

export async function getFalQwenVoiceCloneStatus(
  cloneId: string,
): Promise<VoiceCloneStatusResult> {
  requireFalKey();
  const status = await fal.queue.status(FAL_QWEN_VOICE_CLONE_MODEL, {
    requestId: cloneId,
    logs: false,
  }) as { status: string; error?: string };

  if (status.status === "FAILED") {
    console.info("[voice-provider] request", {
      provider: "fal-qwen",
      model: FAL_QWEN_VOICE_CLONE_MODEL,
      operation: "clone",
      requestId: cloneId,
      status: "failed",
    });
    return { status: "failed", error: status.error || "qwen voice clone failed" };
  }
  if (status.status !== "COMPLETED") return { status: "processing" };

  const result = await fal.queue.result(FAL_QWEN_VOICE_CLONE_MODEL, {
    requestId: cloneId,
  }) as { data?: { speaker_embedding?: { url?: string } } };
  const providerUrl = result.data?.speaker_embedding?.url;
  if (!providerUrl) {
    return { status: "failed", error: "qwen voice clone completed without embedding" };
  }

  const hosted = await rehostAssetUrls(`voice-embedding-${cloneId}`, [providerUrl]);
  const embeddingUrl = hosted.urls[0] || providerUrl;
  console.info("[voice-provider] request", {
    provider: "fal-qwen",
    model: FAL_QWEN_VOICE_CLONE_MODEL,
    operation: "clone",
    requestId: cloneId,
    status: "completed",
  });
  return { status: "completed", voiceId: encodeFalQwenVoiceId(embeddingUrl) };
}
```

The structured log must not include `audioUrl`, `providerUrl`, `embeddingUrl`, the encrypted token, or user text.

- [ ] **Step 5: Run the focused tests and TypeScript validation**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
npx tsc --noEmit
```

Expected: focused tests pass; TypeScript exits `0` or reports only a documented unrelated pre-existing error.

- [ ] **Step 6: Commit clone provider support**

```bash
git add src/lib/fal-qwen-voice.ts tests/fal-qwen-voice-regression.test.mjs
git commit -m "feat: clone voices with fal qwen"
```

### Task 3: Wire Qwen clone into the existing async route

**Files:**
- Modify: `src/lib/spokesperson.ts:21-97`
- Modify: `src/app/api/voice-clone/route.ts:18-35`
- Modify: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: `submitFalQwenVoiceClone()` and `getFalQwenVoiceCloneStatus()` from Task 2.
- Produces: existing `submitVoiceClone()` and `getVoiceCloneStatus()` public functions backed by Fal Qwen.

- [ ] **Step 1: Add a failing orchestration regression test**

Append:

```js
test("spokesperson clone orchestration routes new clones to Fal Qwen", async () => {
  const source = await read("src/lib/spokesperson.ts");
  const route = await read("src/app/api/voice-clone/route.ts");

  assert.match(source, /submitFalQwenVoiceClone/);
  assert.match(source, /getFalQwenVoiceCloneStatus/);
  assert.doesNotMatch(source, /submitVoiceCloneHeyGen/);
  assert.doesNotMatch(source, /getVoiceCloneStatusHeyGen/);
  assert.doesNotMatch(source, /cloneVoiceHeyGen/);
  assert.match(route, /Fal Qwen/);
  assert.doesNotMatch(route, /HeyGen instant clone/);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL because `spokesperson.ts` still imports HeyGen clone helpers.

- [ ] **Step 3: Replace clone imports and wrappers**

In `src/lib/spokesperson.ts`, keep `synthesizeSpeechHeyGen` for historical TTS but remove all HeyGen clone imports. Import:

```ts
import {
  getFalQwenVoiceCloneStatus,
  submitFalQwenVoiceClone,
  type VoiceCloneStatusResult,
} from "@/lib/fal-qwen-voice";
```

Replace the clone wrappers with:

```ts
export async function submitVoiceClone(audioUrl: string): Promise<VoiceCloneSubmitted> {
  const cloneId = await submitFalQwenVoiceClone(audioUrl);
  return { cloneId };
}

export async function getVoiceCloneStatus(
  cloneId: string,
): Promise<VoiceCloneStatusResult> {
  return getFalQwenVoiceCloneStatus(cloneId);
}
```

Delete the unused synchronous `cloneVoice()` wrapper and its now-unused `VoiceCloneResult` interface. Update comments to describe Fal Qwen embeddings rather than HeyGen voice slots; keep `VoiceCloneSubmitted` because the route still consumes it.

- [ ] **Step 4: Update route comments and provider-neutral error wording**

In `src/app/api/voice-clone/route.ts`, document that POST submits Fal Qwen and GET polls Fal Qwen. Preserve all existing charging, job patching, sample extraction, and short-sample mapping behavior.

- [ ] **Step 5: Run focused and existing spokesperson tests**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs tests/spokesperson-background-regression.test.mjs
```

Expected: both suites pass.

- [ ] **Step 6: Commit clone route migration**

```bash
git add src/lib/spokesperson.ts src/app/api/voice-clone/route.ts tests/fal-qwen-voice-regression.test.mjs
git commit -m "feat: route spokesperson clones to qwen"
```

### Task 4: Add Qwen cloned-voice TTS and preserve legacy routing

**Files:**
- Modify: `src/lib/fal-qwen-voice.ts`
- Modify: `src/lib/spokesperson.ts:192-254`
- Modify: `src/app/api/tts/route.ts:19-41`
- Modify: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: encrypted `fal-qwen:` voice ID and Fal TTS model from Tasks 1-2.
- Produces: `synthesizeFalQwenSpeech(text, voiceId)` and `isValidSpokespersonVoiceId(id)`; `synthesizeSpeech()` routes preset/Qwen/legacy IDs.

- [ ] **Step 1: Add failing provider-routing tests**

Append:

```js
test("TTS routes preset, Qwen, and legacy HeyGen voice IDs separately", async () => {
  const provider = await read("src/lib/fal-qwen-voice.ts");
  const orchestration = await read("src/lib/spokesperson.ts");
  const route = await read("src/app/api/tts/route.ts");

  assert.match(provider, /speaker_voice_embedding_file_url:\s*embeddingUrl/);
  assert.match(provider, /language:\s*"Auto"/);
  assert.match(provider, /fal\.subscribe\(FAL_QWEN_VOICE_TTS_MODEL/);
  assert.match(orchestration, /isFalQwenVoiceId\(voiceId\)/);
  assert.match(orchestration, /synthesizeFalQwenSpeech/);
  assert.match(orchestration, /synthesizeSpeechHeyGen/);
  assert.match(route, /isValidSpokespersonVoiceId/);
  assert.doesNotMatch(route, /\{2,80\}/);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL because Qwen TTS and the new validator do not exist.

- [ ] **Step 3: Implement Qwen TTS in the provider module**

Add:

```ts
export interface FalQwenTtsResult {
  audioUrl: string;
  durationMs?: number;
}

export async function synthesizeFalQwenSpeech(
  text: string,
  voiceId: string,
): Promise<FalQwenTtsResult> {
  const startedAt = Date.now();
  try {
    requireFalKey();
    const embeddingUrl = decodeFalQwenVoiceId(voiceId);
    if (!embeddingUrl) throw new Error("invalid or expired qwen voice id");

    const result = await fal.subscribe(FAL_QWEN_VOICE_TTS_MODEL, {
      input: {
        text,
        speaker_voice_embedding_file_url: embeddingUrl,
        language: "Auto",
      },
      logs: false,
    }) as { data?: { audio?: { url?: string; duration?: number } } };

    const audioUrl = result.data?.audio?.url;
    if (!audioUrl) throw new Error("qwen tts returned no audio url");
    const duration = result.data?.audio?.duration;
    console.info("[voice-provider] request", {
      provider: "fal-qwen",
      model: FAL_QWEN_VOICE_TTS_MODEL,
      operation: "tts",
      status: "completed",
      durationMs: Date.now() - startedAt,
    });
    return {
      audioUrl,
      durationMs: typeof duration === "number" ? Math.round(duration * 1000) : undefined,
    };
  } catch (error) {
    console.info("[voice-provider] request", {
      provider: "fal-qwen",
      model: FAL_QWEN_VOICE_TTS_MODEL,
      operation: "tts",
      status: "failed",
      durationMs: Date.now() - startedAt,
      errorCategory: error instanceof Error ? error.name : "UnknownError",
    });
    throw error;
  }
}
```

Do not log `text`, `voiceId`, `embeddingUrl`, or `audioUrl`; the function above logs only provider-safe metadata and rethrows so `/api/tts` performs its existing refund.

- [ ] **Step 4: Export one voice ID validator from the orchestration layer**

Add to `src/lib/spokesperson.ts`:

```ts
const LEGACY_HEYGEN_VOICE_ID = /^[A-Za-z0-9 ()_一-龥-]{2,80}$/;

export function isValidSpokespersonVoiceId(id: string): boolean {
  if (isPresetVoice(id)) return true;
  if (isFalQwenVoiceId(id)) return decodeFalQwenVoiceId(id) !== null;
  return LEGACY_HEYGEN_VOICE_ID.test(id);
}
```

Import `decodeFalQwenVoiceId`, `isFalQwenVoiceId`, and `synthesizeFalQwenSpeech` from `src/lib/fal-qwen-voice.ts`.

- [ ] **Step 5: Route TTS by voice type**

Refactor `synthesizeSpeech()` in this order:

```ts
const clampedSpeed = Math.min(2, Math.max(0.5, Number(speed) || 1));

if (isPresetVoice(voiceId)) {
  const res = (await fal.subscribe(FAL_TTS_MODEL, {
    input: {
      text,
      voice_setting: { voice_id: voiceId, speed: clampedSpeed },
    },
    logs: false,
  })) as { data?: { audio?: { url?: string }; duration_ms?: number } };
  const audioUrl = res?.data?.audio?.url;
  if (!audioUrl) throw new Error("tts returned no audio url");
  return { audioUrl, durationMs: res?.data?.duration_ms };
}

if (isFalQwenVoiceId(voiceId)) {
  const qwen = await synthesizeFalQwenSpeech(text, voiceId);
  return clampedSpeed === 1
    ? qwen
    : adjustAudioSpeed(qwen.audioUrl, clampedSpeed, qwen.durationMs);
}

// Temporary compatibility for historical saved HeyGen voice IDs.
const legacy = await synthesizeSpeechHeyGen(text, voiceId, clampedSpeed);
return { audioUrl: await rehostAudioToFal(legacy.audioUrl), durationMs: legacy.durationMs };
```

- [ ] **Step 6: Replace the route-local ID regex**

In `src/app/api/tts/route.ts`, import `isValidSpokespersonVoiceId` from `@/lib/spokesperson`, remove `isPresetVoice`, delete the private `isValidVoiceId()`, and validate with:

```ts
if (!voiceId || !isValidSpokespersonVoiceId(voiceId)) {
  return NextResponse.json({ error: "valid voiceId is required" }, { status: 400 });
}
```

- [ ] **Step 7: Run focused tests**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: PASS.

- [ ] **Step 8: Commit TTS routing**

```bash
git add src/lib/fal-qwen-voice.ts src/lib/spokesperson.ts src/app/api/tts/route.ts tests/fal-qwen-voice-regression.test.mjs
git commit -m "feat: synthesize cloned voices with qwen"
```

### Task 5: Preserve the existing speed control with FFmpeg

**Files:**
- Modify: `src/lib/spokesperson.ts:245-405`
- Modify: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: Fal Qwen audio URL, clamped speed `0.5-2.0`, existing `FFMPEG_BIN`, and `fal.storage.upload()`.
- Produces: `adjustAudioSpeed(audioUrl, speed, originalDurationMs?)` returning a Fal-hosted MP3 and adjusted duration.

- [ ] **Step 1: Add a failing FFmpeg speed regression test**

Append:

```js
test("non-default Qwen speed uses FFmpeg atempo and returns fal-hosted audio", async () => {
  const source = await read("src/lib/spokesperson.ts");

  assert.match(source, /async function adjustAudioSpeed/);
  assert.match(source, /-filter:a",\s*`atempo=\$\{speed\}`/);
  assert.match(source, /fal\.storage\.upload/);
  assert.match(source, /clampedSpeed === 1/);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL because `adjustAudioSpeed()` does not exist.

- [ ] **Step 3: Implement audio speed adjustment**

Use a temporary directory and the existing resolved FFmpeg binary:

```ts
async function adjustAudioSpeed(
  audioUrl: string,
  speed: number,
  originalDurationMs?: number,
): Promise<TtsResult> {
  const response = await fetch(audioUrl);
  if (!response.ok) throw new Error(`download qwen tts audio failed: HTTP ${response.status}`);

  const dir = await mkdtemp(join(tmpdir(), "qwen-tts-speed-"));
  const input = join(dir, "input");
  const output = join(dir, "output.mp3");
  try {
    await writeFile(input, Buffer.from(await response.arrayBuffer()));
    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        FFMPEG_BIN,
        ["-y", "-i", input, "-filter:a", `atempo=${speed}`, "-vn", "-f", "mp3", output],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let stderr = "";
      ff.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
      ff.on("error", (error: NodeJS.ErrnoException) => {
        reject(error.code === "ENOENT" ? new FfmpegUnavailableError() : error);
      });
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg atempo failed (${code}): ${stderr.slice(-400)}`));
      });
    });
    const outputBytes = await readFile(output);
    const uploaded = await fal.storage.upload(
      new Blob([new Uint8Array(outputBytes)], { type: "audio/mpeg" }),
    );
    return {
      audioUrl: uploaded,
      durationMs: originalDurationMs
        ? Math.round(originalDurationMs / speed)
        : undefined,
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
```

- [ ] **Step 4: Run tests and TypeScript validation**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
npx tsc --noEmit
```

Expected: focused tests pass; type checking introduces no new errors.

- [ ] **Step 5: Commit speed preservation**

```bash
git add src/lib/spokesperson.ts tests/fal-qwen-voice-regression.test.mjs
git commit -m "feat: preserve qwen voice speed control"
```

### Task 6: Remove stale HeyGen clone copy without changing the UI contract

**Files:**
- Modify: `src/app/agent/spokesperson/page.tsx:507-543,1125-1150`
- Modify: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/fal-qwen-voice-regression.test.mjs`

**Interfaces:**
- Consumes: unchanged `/api/voice-clone` request and response shapes.
- Produces: provider-neutral user-facing copy; no provider name or voice-slot warning in the new clone flow.

- [ ] **Step 1: Add the failing UI copy regression test**

Append:

```js
test("spokesperson clone UI stays provider-neutral", async () => {
  const source = await read("src/app/agent/spokesperson/page.tsx");

  assert.match(source, /10 秒以上/);
  assert.match(source, /开始克隆/);
  assert.doesNotMatch(source, /HeyGen 音色|voice slots?|音色数量已满/i);
});
```

- [ ] **Step 2: Run the test and verify whether it is RED**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: FAIL only if stale HeyGen clone copy remains. If it already passes, retain the test and do not make cosmetic changes.

- [ ] **Step 3: Remove provider-specific comments and errors**

Set the visible description to exactly:

```text
可用你上传的样本来克隆音色，建议准备一段 10 秒以上、说话清楚的人声素材。请确保你已获授权使用该声音。
```

Remove any clone-specific HeyGen voice-slot mapping. Do not rename buttons, steps, credits, request fields, or response fields.

- [ ] **Step 4: Run the focused test**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs
```

Expected: PASS.

- [ ] **Step 5: Commit only if the page changed**

```bash
git add src/app/agent/spokesperson/page.tsx tests/fal-qwen-voice-regression.test.mjs
git commit -m "fix: make voice clone copy provider neutral"
```

If the page required no change, stage and commit only the regression test together with Task 7.

### Task 7: Run regression, build, and local mocked integration checks

**Files:**
- Verify: `src/lib/fal-qwen-voice.ts`
- Verify: `src/lib/spokesperson.ts`
- Verify: `src/app/api/voice-clone/route.ts`
- Verify: `src/app/api/tts/route.ts`
- Verify: `src/app/agent/spokesperson/page.tsx`
- Test: `tests/fal-qwen-voice-regression.test.mjs`
- Test: `tests/single-device-login-regression.test.mjs`
- Test: `tests/spokesperson-background-regression.test.mjs`

**Interfaces:**
- Consumes: all prior tasks and a configured `MEDIA_PROXY_SECRET` for encrypted voice handles.
- Produces: a release candidate that passes static regression, type, and production-build validation without making paid external calls.

- [ ] **Step 1: Confirm required server configuration names without printing values**

Run:

```bash
node --env-file=.env.local -e 'for (const key of ["FAL_KEY","MEDIA_PROXY_SECRET"]) console.log(`${key}=${process.env[key] ? "configured" : "missing"}`)'
```

Expected: both keys report `configured`. If `MEDIA_PROXY_SECRET` is missing, generate and add a stable development secret before testing; do not commit `.env.local`.

- [ ] **Step 2: Run the focused regression suites**

Run:

```bash
node --test tests/fal-qwen-voice-regression.test.mjs tests/single-device-login-regression.test.mjs tests/spokesperson-background-regression.test.mjs
```

Expected: all focused tests pass.

- [ ] **Step 3: Run the full test suite**

Run:

```bash
npm test
```

Expected: no new failures compared with the pre-change baseline. Record unrelated baseline failures by exact test name.

- [ ] **Step 4: Run type checking**

Run:

```bash
npx tsc --noEmit
```

Expected: exit code `0`, or only the exact documented pre-existing error with no errors in changed files.

- [ ] **Step 5: Run the production build**

Run:

```bash
npm run build
```

Expected: Next.js production build completes successfully.

- [ ] **Step 6: Verify routes locally without spending provider credits**

Use the local dev login from the companion plan, then verify:

```bash
curl -i -b /tmp/aivo-dev-cookie-2.txt "http://localhost:3000/api/user/me"
```

Expected: `200`. Do not submit `/api/voice-clone` with real media in this step.

- [ ] **Step 7: Review the final diff for provider boundaries**

Run:

```bash
git diff --check
git diff -- src/lib/fal-qwen-voice.ts src/lib/spokesperson.ts src/app/api/voice-clone/route.ts src/app/api/tts/route.ts src/app/agent/spokesperson/page.tsx tests/fal-qwen-voice-regression.test.mjs
```

Expected: no whitespace errors; HeyGen clone helpers are absent from the new clone path, while HeyGen lipsync and legacy TTS compatibility remain.

- [ ] **Step 8: Commit any final test-only cleanup**

```bash
git add tests/fal-qwen-voice-regression.test.mjs
git commit -m "test: verify qwen voice migration"
```

Skip this commit if the working tree contains no remaining task-owned changes.

### Task 8: Optional paid end-to-end provider verification

**Files:**
- No committed files required.
- Verify: running local application and Fal/HeyGen provider responses.

**Interfaces:**
- Consumes: one authorized 10-15 second clear voice sample, a short script, Fal credits, and HeyGen lipsync credits.
- Produces: evidence that one Qwen embedding can synthesize audio accepted by the unchanged HeyGen lipsync path.

- [ ] **Step 1: Obtain explicit approval for paid external calls**

State the planned calls: one Fal Qwen clone, one short Fal Qwen TTS, and one HeyGen lipsync. Do not continue without approval.

- [ ] **Step 2: Submit the shortest representative clone sample through the UI**

Expected: the UI moves from `克隆中` to `已克隆`, and server logs report `provider=fal-qwen operation=clone` without a HeyGen clone request.

- [ ] **Step 3: Generate one short Chinese TTS result**

Use a script under 40 Chinese characters at normal speed.

Expected: audio plays, the returned voice ID starts with `fal-qwen:`, and server logs do not expose the embedding URL.

- [ ] **Step 4: Generate one lipsynced video with original background**

Expected: HeyGen accepts the Fal-hosted audio, final video completes, and the video appears in “我的资产”.

- [ ] **Step 5: Record cost, latency, and provider request IDs**

Record only request IDs, elapsed time, and observed Aivo credit deltas. Do not record API keys, the full embedding URL, or the full user script.
