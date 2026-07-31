import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/app/official/site.css", import.meta.url), "utf8");

test("official navigation keeps labels on one line and collapses before they become cramped", () => {
  assert.match(css, /\.official-root \.nav-inner\s*\{[^}]*max-width:\s*1800px;[^}]*padding:\s*0 20px;/s);
  assert.match(css, /\.official-root \.nav-links\s*\{[^}]*flex:\s*1;[^}]*justify-content:\s*space-between;[^}]*margin-left:\s*48px;/s);
  assert.match(css, /\.official-root \.nav-actions\s*\{[^}]*min-width:\s*40px;/s);
  assert.match(css, /\.official-root \.nav-links a\s*\{[^}]*white-space:\s*nowrap;/s);
  assert.match(css, /\.official-root \.nav-links a\s*\{[^}]*font-size:\s*13px;[^}]*padding:\s*8px;/s);
  assert.match(css, /@media \(max-width:\s*1100px\)\s*\{[\s\S]*?\.official-root \.nav-links\s*\{\s*display:\s*none;/);
  assert.match(css, /@media \(max-width:\s*1100px\)\s*\{[\s\S]*?\.official-root \.hamburger\s*\{\s*display:\s*flex;/);
});
