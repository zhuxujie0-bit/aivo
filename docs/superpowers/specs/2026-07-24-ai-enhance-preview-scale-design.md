# AI Enhance Preview Scale Design

## Goal

Reduce only the displayed size of the generated AI-enhanced image so it no
longer fills the entire result canvas.

## Approved Behavior

- Desktop result previews use at most 75% of the available canvas width and
  height.
- Mobile result previews use at most 90% of the available canvas width and
  height.
- The preview keeps the source aspect ratio and is never cropped.
- Downloads continue to use the original generated result URL and therefore
  keep the full provider output resolution.
- No API, model, upload, generation, persistence, or download behavior changes.

## Implementation

Update the existing result image style in
`src/app/agent/aiTool/upscale/page.tsx`. Keep the current centered flex layout,
`objectFit: "contain"`, actions, and download handler unchanged.

## Verification

Add a source-level regression test that checks the desktop and mobile preview
limits, aspect-ratio containment, and direct full-resolution download path.
