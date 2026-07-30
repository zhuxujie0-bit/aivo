# Absolute Video Media URL Design

## Goal

Return absolute same-origin media proxy URLs from video status endpoints so a
60-second video result can be consumed by the browser, download flows, and
subsequent server workflows without relying on a relative-path base.

## Current Behavior

Generated video files are persisted as absolute provider URLs. `proxify()`
intentionally hides those provider domains by producing a relative
`/api/m/<token>` URL. `video-status` and `clip-status` return that relative URL
to callers.

## Decision

Keep storage and provider isolation unchanged. At the two video-status response
boundaries, convert the already-proxied URL to an absolute same-origin URL with
`publicBaseUrlFromHeaders(request.headers, request.url)` and `toPublicUrl()`.

Examples:

- Production: `https://aivo.szyqai.com/api/m/<token>`
- Local: `http://localhost:3000/api/m/<token>`

The result never exposes the original FAL, Ark, or other provider host.

## Scope

- `/api/video-status`: generated video status and optional chroma-key output.
- `/api/clip-status`: long-video highlight and multi-video remix output,
  including thumbnails.
- Regression coverage for both endpoints' use of the canonical public-origin
  helpers.

## Non-Goals

- Do not change FAL/object-storage persistence URLs.
- Do not change `/api/m` token encryption, access policy, or download routes.
- Do not make the workbench's 60-second option a multi-shot storyboard feature;
  that is a separate behavior change.
