# Canvas Project Isolation Design

## Goal

Prevent assets from one AIVO creative project appearing in another project’s canvas, so a user editing a hardware-product task never sees prior watch assets as if they were newly generated results.

## Root Cause

`src/app/agent/inspiration/page.tsx` stores canvas state twice:

- correctly, in the active project snapshot through `pushProject()`;
- incorrectly, in the global `localStorage` key `szyqai_canvas`.

On desktop, a mount effect always hydrates `szyqai_canvas` after project state is loaded. This global hydration can overwrite the active project’s project-scoped canvas with assets from a different project.

## Design

Canvas state has one owner: `ProjectData.canvas` for the active project id.

- `applyProjectData()` continues to populate the live canvas from `ProjectData.canvas`.
- The normal startup path loads the local snapshot for the last project, rather than depending on a flat global canvas key.
- The global `szyqai_canvas` read/write/clear paths are removed. Existing global data is deliberately ignored so it can never be assigned to the wrong project.
- New projects remain blank; opening a project displays only that project’s stored canvas.

The image-generation pipeline is unchanged: the uploaded product image already reaches the image-edit request and correctly anchors the generated hardware image.

## Safety and Migration

No old global canvas is automatically migrated because its project ownership is unknowable. The prior project-scoped snapshots remain intact under `szyqai_project_<projectId>` and in the server project record. Existing users see the correct project canvas after refresh; they can open the previous project to access its previous assets.

## Verification

Add a regression test that asserts:

1. project loading writes canvas state only through project data;
2. no `szyqai_canvas` hydration or persistence path remains;
3. a normal last-project startup reads its project-local snapshot.

Run the focused regression test, the relevant project tests, and a production build. Manually verify that a project containing watch layers and a second hardware project do not share canvas items after navigation or reload.
