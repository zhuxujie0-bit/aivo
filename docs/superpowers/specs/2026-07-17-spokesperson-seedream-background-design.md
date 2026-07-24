# Digital Human Seedream Background Design

## Goal

Allow a user making a digital-human video to choose either a self-uploaded static image background or a Seedream-generated static image background. Both choices must continue through the existing HeyGen lip-sync, Bria foreground extraction, and FFmpeg composition pipeline unchanged.

## Scope

- Add an `AI 生成背景` option alongside the existing original, color, image, and video background choices in the digital-human wizard.
- Open a dialog for a Chinese prompt.
- Generate one 9:16 static image using the configured Seedream provider model.
- Rehost the generated image through the existing trusted media flow and store it as the wizard's `BackgroundChoice` with `mode: "image"`.
- Allow the user to preview the result, regenerate it with the same or changed prompt, or continue to render the digital-human video.

## Explicit Non-goals

- No dynamic AI background video generation.
- No AI editing of the lip-synced presenter layer after HeyGen completes.
- No change to Qwen voice cloning, HeyGen request inputs, Bria extraction, or FFmpeg rendering semantics.
- No background generation without an authenticated active user session.

## UI

In `src/app/agent/spokesperson/page.tsx`, the existing “背景设置” control gains an `AI 生成背景` choice.

Selecting it opens a modal dialog containing:

- A required prompt textarea, limited to 600 characters.
- Portrait format copy: “将生成 9:16 静态背景，不会生成或修改人物。”
- `生成背景` submit button, disabled until a prompt exists and while a request is running.
- A generated-image preview with `重新生成` and `使用此背景` actions.

Choosing `使用此背景` closes the dialog and sets the existing background value to `{ mode: "image", url }`. The regular image upload route remains available and unchanged.

## Backend And Provider Boundary

Create `POST /api/spokesperson/background/generate`.

Request body:

```ts
{
  prompt: string;
}
```

Success response:

```ts
{
  url: string;
  provider: "seedream";
  model: string;
}
```

The route must:

1. Resolve and require an active user session before calling a provider.
2. Validate the prompt length.
3. Build a background-only prompt that requests a vertical 9:16 commercial background and forbids people, readable text, logos, watermarks, frames, and UI elements.
4. Call a dedicated Seedream provider adapter with the model-supported `portrait_16_9` size.
5. Download and rehost the provider output using the trusted media host used elsewhere in AIVO.
6. Return only the rehosted URL; never expose an API key or raw provider response.

The adapter must use a configurable Seedream model identifier. The default is `bytedance/seedream/v5/pro/text-to-image` and uses the existing `FAL_KEY` media-provider configuration, so this feature does not introduce a second image-provider key.

## Data Flow

```text
Prompt
  -> /api/spokesperson/background/generate
  -> Seedream adapter
  -> trusted rehosted image URL
  -> wizard BackgroundChoice { mode: "image", url }
  -> existing /api/generate-video submission
  -> HeyGen lip-sync -> Bria cutout -> FFmpeg composite -> generated asset
```

## Failure Handling

- Invalid prompt returns a clear 4xx message.
- Missing Seedream configuration returns a clear 503 message without charging or altering the wizard selection.
- Provider timeout/failure returns a safe generic error and keeps the dialog and prompt open for retry.
- The last successfully selected background remains active if a later regeneration fails.
- The generated background URL must pass the existing media-host allowlist before it can reach the compositor.

## Credits And Audit

The route has a separate stable charge reference based on user, a prompt hash, and a request key. Its credit amount is a single named constant, initially configured independently from the existing 120-credit HeyGen render charge. The successful result is saved as an image asset, so it appears in “我的资产” and can be reused.

## Verification

- Unit tests cover prompt validation, provider configuration failures, trusted rehosting, and stable charging.
- UI regression tests prove the dialog, prompt control, preview, retry, and `BackgroundChoice` assignment exist.
- A local integration test verifies a generated static background is accepted by the existing image-background composition request.
- Full digital-human regression tests and the production build must pass.
