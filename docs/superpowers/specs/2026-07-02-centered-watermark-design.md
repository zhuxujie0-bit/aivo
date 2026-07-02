# Centered Watermark Design

## Goal

Make forced burn-in watermarks materially affect reuse for non-plan users by rendering a larger centered `AIVO` mark on both images and videos, while removing any client-visible watermark toggle from export UI.

## Requirements

- Server-side entitlement remains authoritative via `userHasPaidPlan(userId)`.
- Users with any paid `package_type='plan'` receive clean image/video exports.
- Users with no paid plan, or only topup/token purchases, receive forced burn-in watermarks.
- Forced watermark applies to:
  - single image download
  - detail-page image download
  - canvas export image flatten/items paths
  - video download
- Watermark appearance changes from small bottom-right text to a larger centered overlay.
- Export UI must not expose a watermark toggle or optional watermark control.

## Scope

- Update shared watermark rendering in `src/lib/watermark.ts`.
- Remove export watermark toggle plumbing from `src/app/agent/inspiration/page.tsx`.
- Keep existing route-level entitlement checks in `src/app/api/download/route.ts`, `src/app/api/download-video/route.ts`, and `src/app/api/export/route.ts`.
- Extend regression coverage to lock the new centered forced behavior.

## Verification

- Regression tests assert:
  - no export watermark toggle in the UI
  - video downloads still go through `/api/download-video`
  - watermark helper uses centered placement logic
  - server routes still gate on `userHasPaidPlan`
- Real smoke test:
  - generate synthetic image and video
  - run them through the watermark helper
  - verify output bytes change and centered pixels become non-black
  - visually inspect the generated outputs
