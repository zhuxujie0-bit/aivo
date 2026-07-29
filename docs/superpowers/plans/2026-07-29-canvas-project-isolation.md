# Canvas Project Isolation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure each AIVO inspiration project displays only its own canvas assets and never reloads global assets from another project.

**Architecture:** Treat `ProjectData.canvas` as the only source of canvas state. The inspiration page loads the active project’s local snapshot and persists through `pushProject`; it does not read, write, or clear a global `szyqai_canvas` key.

**Tech Stack:** Next.js 16, React 19, TypeScript, Node.js built-in test runner.

## Global Constraints

- Do not modify the image-generation prompt or provider pipeline; the uploaded product reference is already correctly supplied to image editing.
- Do not stage or overwrite unrelated user changes in `src/app/agent/inspiration/page.tsx`.
- The project’s complete source currently exists only in the user’s dirty working directory, so execute the focused edits and tests there rather than in the otherwise-empty linked worktree.

---

### Task 1: Lock the project-scoped canvas contract with a regression test

**Files:**
- Create: `tests/canvas-project-isolation-regression.test.mjs`
- Read: `src/app/agent/inspiration/page.tsx`

**Interfaces:**
- Consumes: `applyProjectData(data: ProjectData)`, `getProjectLocal(id: string)`, and the inspiration page startup effect.
- Produces: a test that fails whenever a global canvas cache can override the active project canvas.

- [ ] **Step 1: Write the failing test**

```js
test("canvas state is loaded from the active project rather than a global cache", async () => {
  const source = await readFile(new URL("../src/app/agent/inspiration/page.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(source, /szyqai_canvas/);
  assert.match(
    source,
    /const local = getProjectLocal\(id\);\s*if \(local\) applyProjectData\(local\);/s,
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/canvas-project-isolation-regression.test.mjs`

Expected: FAIL because `szyqai_canvas` is still hydrated and persisted globally.

- [ ] **Step 3: Keep the test focused**

The test must only protect the observable ownership rule: a project canvas comes from the active project’s snapshot. It must not assert unrelated canvas UI behavior or image-generation internals.

### Task 2: Remove the global canvas override and load the active project snapshot

**Files:**
- Modify: `src/app/agent/inspiration/page.tsx:1275-1385`
- Modify: `src/app/agent/inspiration/page.tsx:1535-1565`
- Test: `tests/canvas-project-isolation-regression.test.mjs`

**Interfaces:**
- Consumes: `ProjectData.canvas`, `getProjectLocal(id)`, `applyProjectData(data)`, and `pushProject(id, data)`.
- Produces: project-only canvas hydration and persistence.

- [ ] **Step 1: Remove global cache writes**

Delete every `localStorage.setItem("szyqai_canvas", ...)` and `localStorage.removeItem("szyqai_canvas")` call. `applyProjectData()` must update only React state; project persistence remains in the existing `pushProject()` effect.

- [ ] **Step 2: Replace normal startup hydration**

In the no-URL-project branch, load the project-local snapshot before resuming jobs:

```ts
const id = getLastProjectId() || newProjectId();
setCurrentProjectId(id);
setLastProjectId(id);
const local = getProjectLocal(id);
if (local) applyProjectData(local);
else resumeVideoJobsRef.current?.(messagesRef.current);
```

- [ ] **Step 3: Remove the desktop global canvas hydration and persistence effects**

Delete the `canvasHydrated` effect that reads `szyqai_canvas` and the debounced effect that writes it. Keep the existing project-save effect, which persists `canvas.items`, `canvas.offset`, and `canvas.zoom` inside the active `ProjectData` blob.

- [ ] **Step 4: Run focused verification**

Run: `node --test tests/canvas-project-isolation-regression.test.mjs`

Expected: PASS. The old global key must be absent and startup must hydrate only the active local project snapshot.

- [ ] **Step 5: Run project verification**

Run: `npm run build`

Expected: production build exits with code 0.

- [ ] **Step 6: Manually verify two-project isolation**

1. Open a project with watch layers and confirm they display.
2. Create or open a separate hardware project with its own product reference.
3. Refresh and switch between projects.
4. Confirm the hardware project shows no watch layers; confirm the watch project still retains its own layers.

- [ ] **Step 7: Preserve unrelated worktree changes**

Do not run `git add -A` or create a commit containing the pre-existing edits in `src/app/agent/inspiration/page.tsx`. Report the exact modified files and let the user decide whether to commit this fix with their other in-progress changes.
