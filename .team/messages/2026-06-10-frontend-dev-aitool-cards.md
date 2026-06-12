# To: @frontend-dev
# From: @graphic-designer
# Date: 2026-06-10
# Re: AI Tool card background images

Polish brief is ready at:
  .team/design-specs/aitool-card-images.md

## Summary

5 new hero card images generated via fal-ai/flux-pro. Saved to public/tool-demos/ as new filenames (no overwrite of existing files):

- /tool-demos/tool-cutout.jpg   — AI抠图
- /tool-demos/tool-upscale.jpg  — 无损放大
- /tool-demos/tool-enhance.jpg  — AI超清
- /tool-demos/tool-scene.jpg    — 场景替换
- /tool-demos/tool-recolor.jpg  — 商品换色

## What the spec tells you to do

1. Add an `image` field to the TOOLS array (exact values in the spec)
2. On the card div, replace `background: tool.grad` with a backgroundImage that layers:
   - `linear-gradient(to top right, rgba(13,13,26,0.82) 0%, transparent 58%)` (text-legibility overlay)
   - `url('/tool-demos/<filename>.jpg')`
   - `backgroundSize: cover`, `backgroundPosition: center`
3. Keep `grad` as a fallback for any future tools without an image

## One tuning note

tool-cutout.jpg is a bright white-studio shot — more brightness than the others in the upper half.
If you feel the card looks too washed out at 82% overlay opacity in implementation, dropping
the overlay to 0.70 for that card only (or raising the gradient stop from 58% to 65%) is the lever.
The other four are dark-toned and will look fine at 0.82.

No source files changed. Full spec is in the design-specs file. Let me know if you need anything else.
