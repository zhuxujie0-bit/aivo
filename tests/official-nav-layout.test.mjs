import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/app/official/site.css", import.meta.url), "utf8");
const siteContent = readFileSync(new URL("../src/lib/site-content.ts", import.meta.url), "utf8");

test("official navigation uses equal columns and title case for Aivoya", () => {
  assert.match(css, /\.official-root \.nav-inner\s*\{[^}]*max-width:\s*1800px;[^}]*padding:\s*0 20px;/s);
  assert.match(css, /\.official-root \.nav-links\s*\{[^}]*display:\s*grid;[^}]*flex:\s*1;[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\);[^}]*margin-left:\s*48px;/s);
  assert.match(css, /\.official-root \.nav-actions\s*\{[^}]*min-width:\s*40px;/s);
  assert.match(css, /\.official-root \.nav-links a\s*\{[^}]*font-size:\s*13px;[^}]*white-space:\s*nowrap;[^}]*padding:\s*8px;/s);
  assert.match(siteContent, /\{ label: "Aivoya · 内容出海获客", target: "https:\/\/aivoya\.szyqai\.com\/" \}/);
  assert.match(css, /@media \(max-width:\s*1100px\)\s*\{[\s\S]*?\.official-root \.nav-links\s*\{\s*display:\s*none;/);
  assert.match(css, /@media \(max-width:\s*1100px\)\s*\{[\s\S]*?\.official-root \.hamburger\s*\{\s*display:\s*flex;/);
});
