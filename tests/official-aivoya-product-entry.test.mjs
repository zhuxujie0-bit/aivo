import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/official/page.tsx", import.meta.url), "utf8");
const client = readFileSync(new URL("../src/app/official/OfficialClient.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/app/official/site.css", import.meta.url), "utf8");

test("official homepage adds the Aivoya external product card before the existing products", () => {
  assert.match(page, /const aivoyaProduct = \{[\s\S]*?name: "Aivoya"[\s\S]*?href: "https:\/\/aivoya\.szyqai\.com"/);
  assert.match(page, /const productEntries = \[aivoyaProduct, \.\.\.c\.products\.items\]/);
  assert.match(page, /p\.theme === "aivoya"[\s\S]*?src="\/solutions\/aivoya-compass-logo\.png"/);
  assert.match(page, /target="_blank"[\s\S]*?rel="noopener noreferrer"/);
  assert.equal(existsSync(new URL("../public/solutions/aivoya-compass-logo.png", import.meta.url)), true);
});

test("official homepage keeps four readable compact card columns and uncropped product logos", () => {
  assert.match(css, /\.official-root \.product-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(css, /\.official-root \.product-cards-grid\s*\{[^}]*align-items:\s*stretch/s);
  assert.match(css, /\.official-root \.product-entry-card\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/s);
  assert.doesNotMatch(css, /\.official-root \.product-entry-card\s*\{[^}]*grid-template-rows:\s*subgrid/s);
  assert.doesNotMatch(css, /\.official-root \.product-entry-card\s*\{[^}]*grid-row:\s*span\s*5/s);
  assert.match(css, /\.official-root \.product-entry-card \.card-logo-img\s*\{[^}]*object-fit:\s*contain/s);
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-img\s*\{[^}]*transform:\s*none/s);
  assert.match(css, /@media \(max-width:\s*1260px\)\s*\{[\s\S]*?\.official-root \.product-cards-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*1fr\)/);
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-icon\s*\{[^}]*background:\s*rgba\(8,\s*127,\s*109,\s*0\.12\);[^}]*align-items:\s*center;[^}]*justify-content:\s*center;/s);
});

test("official solutions insert Aivoya at 02 and shift following section ids", () => {
  assert.match(page, /\{\/\* 02 Aivoya[\s\S]*?id="sol-2"[\s\S]*?Aivoya 智能获客/);
  assert.match(page, /id="sol-3"[\s\S]*?<span className="seg-num purple">03<\/span>/);
  assert.match(page, /id="sol-4"[\s\S]*?<span className="seg-num teal">04<\/span>/);
  assert.match(page, /id="sol-5"[\s\S]*?<span className="seg-num dark">05<\/span>/);
  assert.match(client, /src\?: string[\s\S]*?src \?\? `https:\/\/engintel-assets\.oss-cn-beijing\.aliyuncs\.com\/solutions\/solution-\$\{index \+ 1\}\.png`/);
  assert.equal(existsSync(new URL("../public/solutions/aivoya-growth-dashboard.png", import.meta.url)), true);
});

test("official five-step story uses local videos and keeps content visible without animation support", () => {
  assert.match(client, /const STORY_ANCHORS = \["sol-1", "sol-2", "sol-3", "sol-4", "sol-5"\]/);
  assert.match(client, /const src = `\/solutions\/about-\$\{index \+ 1\}\.mp4`/);
  assert.equal(existsSync(new URL("../public/solutions/about-5.mp4", import.meta.url)), true);
  assert.match(css, /\.official-root\.has-reveal-animations \.reveal\s*\{\s*opacity:\s*0;/);
  assert.doesNotMatch(css, /\.official-root \.reveal\s*\{\s*opacity:\s*0;/);
  assert.match(client, /if\s*\(!\("IntersectionObserver" in window\)\)\s*return;/);
  assert.match(client, /root\.classList\.add\("has-reveal-animations"\)/);
});
