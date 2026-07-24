import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("..", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("media provider config seeds Seedream and Kling motion providers with masked keys", async () => {
  const source = await read("src/lib/media-provider-config.ts");
  const migration = await read("supabase/migrations/0021_media_provider_configs.sql");

  assert.match(source, /media_provider_configs/);
  assert.match(source, /ai-tool-image-edit/);
  assert.match(source, /video-motion-control/);
  assert.match(source, /fal-seedream-v5-edit/);
  assert.match(source, /bytedance\/seedream\/v5\/pro\/edit/);
  assert.match(source, /fal-kling-motion-control/);
  assert.match(source, /fal-ai\/kling-video\/v3\/standard\/motion-control/);
  assert.match(source, /FAL_KEY/);
  assert.match(source, /OPENAI_IMAGE_API_KEY/);
  assert.match(source, /OPENAI_API_KEY/);
  assert.match(source, /hasKey/);
  assert.match(source, /maskKey/);
  assert.match(source, /isMaskedKey/);
  assert.match(source, /resolveMediaProviderForUseCase/);

  assert.match(migration, /CREATE TABLE IF NOT EXISTS media_provider_configs/);
  assert.match(migration, /ai-tool-image-edit/);
  assert.match(migration, /video-motion-control/);
  assert.match(migration, /fal-seedream-v5-edit/);
  assert.match(migration, /fal-kling-motion-control/);
});

test("media provider config includes HeyGen digital-human defaults", async () => {
  const source = await read("src/lib/media-provider-config.ts");
  const baseMigration = await read("supabase/migrations/0021_media_provider_configs.sql");
  const heygenMigration = await read("supabase/migrations/0023_media_provider_heygen_defaults.sql");

  for (const text of [source, baseMigration, heygenMigration]) {
    assert.match(text, /digital-human-image/);
    assert.match(text, /digital-human-lipsync/);
    assert.match(text, /digital-human-voice/);
    assert.match(text, /ai-clipping/);
    assert.match(text, /HEYGEN_API_KEY/);
    assert.match(text, /https:\/\/api\.heygen\.com/);
  }

  assert.match(source, /"heygen"/);
  assert.match(source, /heygen-image/);
  assert.match(source, /heygen-lipsync/);
  assert.match(source, /heygen-voice/);
  assert.match(source, /heygen-clip/);
});

test("admin exposes a dedicated media provider config API and page", async () => {
  const route = await read("src/app/api/admin/media-providers/route.ts");
  const page = await read("src/app/admin/media-providers/page.tsx");
  const layout = await read("src/app/admin/layout.tsx");

  assert.match(route, /requireAdmin/);
  assert.match(route, /listMediaProviders/);
  assert.match(route, /replaceMediaProviders/);
  assert.match(route, /writeAudit/);
  assert.match(route, /media-provider-update/);
  assert.doesNotMatch(route, /apiKey:\s*/);

  assert.match(page, /AI 模型接入/);
  assert.match(page, /\/api\/admin\/media-providers/);
  assert.match(page, /业务分组 \/ 能力/);
  assert.match(page, /接入通道/);
  assert.match(page, /组内优先级/);
  assert.match(page, /密钥环境变量 \/ 已保存密钥/);
  assert.match(page, /MODEL_PRESETS/);
  assert.match(page, /模型预设/);
  assert.match(page, /applyModelPreset/);
  assert.match(page, /Seedream/);
  assert.match(page, /Kling/);
  assert.match(page, /数字人/);
  assert.match(page, /HeyGen/);
  assert.match(page, /AI 切片/);

  assert.match(layout, /href:\s*"\/admin\/media-providers"/);
  assert.match(layout, /AI 模型接入/);
});

test("admin media provider API accepts HeyGen use cases and vendor", async () => {
  const route = await read("src/app/api/admin/media-providers/route.ts");
  const config = await read("src/lib/media-provider-config.ts");

  assert.match(route, /MEDIA_PROVIDER_USE_CASES/);
  assert.match(route, /MEDIA_PROVIDER_VENDORS/);
  assert.match(config, /digital-human-image/);
  assert.match(config, /digital-human-lipsync/);
  assert.match(config, /digital-human-voice/);
  assert.match(config, /ai-clipping/);
  assert.match(config, /heygen/);
});

test("ai toolbox image edits can route to Seedream without changing non-toolbox defaults", async () => {
  const imageLib = await read("src/lib/openai-image.ts");
  const viralImage = await read("src/app/api/ai-tool/viral-image/route.ts");
  const recolor = await read("src/app/api/ai-tool/recolor/route.ts");
  const translate = await read("src/app/api/ai-tool/translate/route.ts");
  const textRemoval = await read("src/app/api/ai-tool/text-removal/route.ts");
  const regenerate = await read("src/app/api/ai-tool/regenerate/route.ts");

  assert.match(imageLib, /providerScope/);
  assert.match(imageLib, /resolveMediaProviderForUseCase\("ai-tool-image-edit"\)/);
  assert.match(imageLib, /fal\.subscribe/);
  assert.match(imageLib, /bytedance\/seedream\/v5\/pro\/edit/);
  assert.match(imageLib, /image_urls/);
  assert.match(imageLib, /num_images/);
  assert.match(imageLib, /output_format/);
  assert.match(imageLib, /getImageEditProviderMeta/);

  assert.match(viralImage, /getImageEditProviderMeta\("ai-tool"\)/);
  assert.match(viralImage, /providerScope:\s*"ai-tool"/);
  assert.doesNotMatch(viralImage, /OPENAI_IMAGE_MODEL/);

  for (const source of [recolor, translate, textRemoval, regenerate]) {
    assert.match(source, /providerScope:\s*"ai-tool"/);
  }
});

test("AI enhance defaults to structure-preserving processing and makes Seedream opt-in", async () => {
  const enhance = await read("src/app/api/ai-tool/enhance/route.ts");

  assert.match(enhance, /import \{ editImages \} from "@\/lib\/openai-image"/);
  assert.match(enhance, /parseEnhanceMode/);
  assert.match(enhance, /requestedMode === "preserve"/);
  assert.match(enhance, /validateCreativeEnhancement/);
  assert.match(enhance, /autoFallback/);
  assert.match(enhance, /保真超清/);
  assert.match(enhance, /providerScope:\s*"ai-tool"/);
  assert.doesNotMatch(enhance, /inputFidelity:\s*"high"/, "Seedream does not receive this unsupported setting through the Fal adapter");
  assert.match(enhance, /AI 超清增强/);
  assert.match(enhance, /enhanceImageSafely/);
  assert.doesNotMatch(enhance, /fal-ai\/aura-sr/, "Preserve mode must not fall through to a generative super-resolution model");
  assert.ok(
    enhance.indexOf("const safeEnhancedUrl = await enhanceImageSafely") < enhance.indexOf("await enhanceWithSeedream"),
    "The default preserve route must run before the optional generative route",
  );
});

test("viral video provider reads the configurable Kling motion provider", async () => {
  const source = await read("src/lib/viral-video-provider.ts");

  assert.match(source, /resolveMediaProviderForUseCase\("video-motion-control"\)/);
  assert.match(source, /provider\.model/);
  assert.match(source, /buildMotionControlInput/);
  assert.match(source, /fal\.queue\.submit/);
});

test("HeyGen client reads base URL and key from media provider config", async () => {
  const source = await read("src/lib/heygen.ts");

  assert.match(source, /resolveMediaProviderForUseCase/);
  assert.match(source, /digital-human-image/);
  assert.match(source, /digital-human-lipsync/);
  assert.match(source, /digital-human-voice/);
  assert.match(source, /ai-clipping/);
  assert.match(source, /HEYGEN_API_KEY/);
  assert.match(source, /provider\.baseURL/);
  assert.match(source, /provider\.apiKey/);
});
