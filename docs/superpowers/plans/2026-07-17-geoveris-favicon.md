# Geoveris Favicon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Geoveris browser-tab icon with the approved standalone geometric mark while preserving the visible horizontal wordmark.

**Architecture:** Create dedicated transparent square raster assets derived from the existing high-resolution Geoveris wordmark, then reference those assets only from favicon-related `<link>` elements. A Node regression test will validate both the HTML contract and PNG dimensions/alpha channel.

**Tech Stack:** Static HTML, Node.js test runner, PNG IHDR metadata, built-in image generation/editing, macOS `sips`.

## Global Constraints

- Preserve the exact black Geoveris geometry; do not redraw, recolor, stylize, or add text.
- Keep the page title unchanged.
- Keep navigation and footer references to `geoveris-logo-black.png` unchanged.
- The browser favicon must be a transparent square asset that remains legible at 16px and 32px.

---

### Task 1: Standalone Browser Icon

**Files:**
- Create: `public/brand/geoveris-favicon-32.png`
- Create: `public/brand/geoveris-apple-touch-icon.png`
- Modify: `public/chenyu-geo.html:8`
- Modify: `tests/geoveris-light-ui.test.mjs`

**Interfaces:**
- Consumes: `public/brand/geoveris-logo-black.png` as the approved high-resolution source.
- Produces: a 32x32 transparent favicon and a 180x180 transparent Apple touch icon referenced from the document head.

- [ ] **Step 1: Write the failing regression test**

Add PNG metadata helpers and the favicon contract:

```js
function readPngMetadata(relativePath) {
  const png = readFileSync(new URL(relativePath, import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

test("browser tab uses the standalone Geoveris mark", () => {
  const head = html.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? "";
  assert.match(head, /<link rel="icon" type="image\/png" sizes="32x32" href="\/brand\/geoveris-favicon-32\.png">/);
  assert.match(head, /<link rel="apple-touch-icon" sizes="180x180" href="\/brand\/geoveris-apple-touch-icon\.png">/);
  assert.doesNotMatch(head, /rel="icon"[^>]*geoveris-logo-black\.png/);

  assert.deepEqual(readPngMetadata("../public/brand/geoveris-favicon-32.png"), {
    width: 32,
    height: 32,
    colorType: 6,
  });
  assert.deepEqual(readPngMetadata("../public/brand/geoveris-apple-touch-icon.png"), {
    width: 180,
    height: 180,
    colorType: 6,
  });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
node --test tests/geoveris-light-ui.test.mjs
```

Expected: FAIL because the standalone favicon links and assets do not exist.

- [ ] **Step 3: Produce the transparent geometric-mark assets**

Use the built-in image editing workflow with `public/brand/geoveris-logo-black.png` as the edit target. Preserve only the exact left geometric mark on a flat removable chroma-key background, remove the chroma key with the bundled helper, then resize the validated transparent master:

```bash
python "${CODEX_HOME:-$HOME/.codex}/skills/.system/imagegen/scripts/remove_chroma_key.py" \
  --input tmp/imagegen/geoveris-mark-chroma.png \
  --out tmp/imagegen/geoveris-mark-transparent.png \
  --auto-key border \
  --soft-matte \
  --transparent-threshold 12 \
  --opaque-threshold 220 \
  --despill

sips -z 32 32 tmp/imagegen/geoveris-mark-transparent.png \
  --out public/brand/geoveris-favicon-32.png
sips -z 180 180 tmp/imagegen/geoveris-mark-transparent.png \
  --out public/brand/geoveris-apple-touch-icon.png
```

Validate both outputs with `sips -g pixelWidth -g pixelHeight -g hasAlpha` and confirm square dimensions plus `hasAlpha: yes`.

- [ ] **Step 4: Reference only the standalone icons in the document head**

Replace the existing favicon link with:

```html
<link rel="icon" type="image/png" sizes="32x32" href="/brand/geoveris-favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/brand/geoveris-apple-touch-icon.png">
```

Do not change either visible occurrence of:

```html
<img src="/brand/geoveris-logo-black.png" alt="GEOVERIS 宸域数智">
```

- [ ] **Step 5: Run the focused test and verify GREEN**

Run:

```bash
node --test tests/geoveris-light-ui.test.mjs
```

Expected: all Geoveris tests pass.

- [ ] **Step 6: Run full verification**

Run in order:

```bash
node --test tests/*.test.mjs
npm run build
npx tsc --noEmit
git diff --check
```

Expected: zero failed tests, successful production build, successful type check, and no whitespace errors.

- [ ] **Step 7: Commit the implementation**

```bash
git add public/chenyu-geo.html \
  public/brand/geoveris-favicon-32.png \
  public/brand/geoveris-apple-touch-icon.png \
  tests/geoveris-light-ui.test.mjs
git commit -m "feat: add standalone geoveris favicon"
```
