import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const toolPages = [
  "src/app/agent/aiTool/page.tsx",
  "src/app/agent/aiTool/cutout/page.tsx",
  "src/app/agent/aiTool/inpaint/page.tsx",
  "src/app/agent/aiTool/logo/page.tsx",
  "src/app/agent/aiTool/outpaint/page.tsx",
  "src/app/agent/aiTool/poster/page.tsx",
  "src/app/agent/aiTool/product-swap/page.tsx",
  "src/app/agent/aiTool/recolor/page.tsx",
  "src/app/agent/aiTool/scene/page.tsx",
  "src/app/agent/aiTool/translate/page.tsx",
  "src/app/agent/aiTool/upscale/page.tsx",
  "src/components/viral-image/ViralImageWorkspace.tsx",
];

test("AI tool pages opt into the scoped button contrast treatment", () => {
  for (const file of toolPages) {
    assert.match(read(file), /className="ai-tool-surface"/, file);
  }
});

test("dark mode defines readable selected, disabled and primary button states", () => {
  const css = read("src/app/globals.css");

  for (const token of [
    "--et-on-accent",
    "--et-control-selected-bg",
    "--et-control-selected-border",
    "--et-control-selected-text",
    "--et-control-disabled-bg",
    "--et-control-disabled-border",
    "--et-control-disabled-text",
  ]) {
    assert.match(css, new RegExp(token), token);
  }

  assert.match(css, /\[data-theme='dark'\] \.ai-tool-surface button:not\(\.ai-tool-button-primary\)/);
  assert.match(css, /\.ai-tool-surface button\[aria-pressed='true'\]/);
  assert.match(css, /\.ai-tool-surface \.ai-tool-button-primary:not\(:disabled\)/);
  assert.match(css, /\.ai-tool-surface \.ai-tool-button-primary:disabled/);
});

test("interactive AI tools expose selected state and primary actions", () => {
  for (const file of [
    "src/app/agent/aiTool/logo/page.tsx",
    "src/app/agent/aiTool/poster/page.tsx",
    "src/app/agent/aiTool/recolor/page.tsx",
    "src/app/agent/aiTool/scene/page.tsx",
    "src/app/agent/aiTool/translate/page.tsx",
  ]) {
    assert.match(read(file), /aria-pressed=/, file);
  }

  for (const file of [
    "src/app/agent/aiTool/cutout/page.tsx",
    "src/app/agent/aiTool/logo/page.tsx",
    "src/app/agent/aiTool/poster/page.tsx",
    "src/app/agent/aiTool/recolor/page.tsx",
    "src/app/agent/aiTool/scene/page.tsx",
    "src/app/agent/aiTool/translate/page.tsx",
    "src/app/agent/aiTool/upscale/page.tsx",
  ]) {
    assert.match(read(file), /className="ai-tool-button-primary"/, file);
  }
});

test("creative settings panel follows the active light or dark theme", () => {
  const page = read("src/app/agent/inspiration/page.tsx");
  const start = page.indexOf("{/* ── Params panel ── */}");
  const end = page.indexOf("{/* ── Console card ── */}", start);

  assert.ok(start >= 0 && end > start, "creative settings panel must be present");
  const panel = page.slice(start, end);

  assert.match(panel, /background:\s*"var\(--et-surface\)"/);
  assert.doesNotMatch(panel, /background:\s*"#111120"/);
  assert.match(panel, /boxShadow:\s*mode === "light"/);
});
