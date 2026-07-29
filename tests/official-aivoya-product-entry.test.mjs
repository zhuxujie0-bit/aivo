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

test("official homepage keeps four readable card columns and applies the centered Aivoya logo theme", () => {
  assert.match(css, /\.official-root \.product-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(css, /@media \(max-width:\s*1259px\)\s*\{[\s\S]*?\.official-root \.product-cards-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*1fr\)/);
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-icon\s*\{[^}]*background:\s*#063c31;[^}]*align-items:\s*center;[^}]*justify-content:\s*center;/s);
});

test("official products use the approved wide four-card layout and four-product copy", () => {
  assert.match(page, /const productHeading = "四大AI引擎，全链路赋能"/);
  assert.match(page, /const productSubheading = "从企业大脑到内容生产，四大引擎覆盖企业 AI 落地全链路"/);
  assert.match(page, /className="container products-container"/);
  assert.match(css, /\.official-root \.products-container\s*\{[^}]*max-width:\s*1600px;/s);
  assert.match(css, /@media \(max-width:\s*1259px\)\s*\{[\s\S]*?\.official-root \.product-cards-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*1fr\)/);
});

test("Aivoya compass mark stays centered in its square product tile", () => {
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-img\s*\{[^}]*object-fit:\s*cover;[^}]*object-position:\s*center;/s);
  assert.match(css, /\.official-root \.product-entry-card\.aivoya \.card-logo-icon\s*\{[^}]*overflow:\s*hidden;/s);
});

test("official reveal content remains visible when client animation setup does not run", () => {
  assert.match(css, /\.official-root\.has-reveal-animations \.reveal\s*\{\s*opacity:\s*0;/);
  assert.doesNotMatch(css, /\.official-root \.reveal\s*\{\s*opacity:\s*0;/);
  assert.match(client, /if\s*\(!\("IntersectionObserver" in window\)\)\s*return;/);
  assert.match(client, /root\.classList\.add\("has-reveal-animations"\)/);
});

test("official solutions insert Aivoya at 02 and shift following section ids", () => {
  assert.match(page, /\{\/\* 02 Aivoya[\s\S]*?id="sol-2"[\s\S]*?Aivoya 智能获客/);
  assert.match(page, /id="sol-3"[\s\S]*?<span className="seg-num purple">03<\/span>/);
  assert.match(page, /id="sol-4"[\s\S]*?<span className="seg-num teal">04<\/span>/);
  assert.match(page, /id="sol-5"[\s\S]*?<span className="seg-num dark">05<\/span>/);
  assert.match(client, /src\?: string[\s\S]*?imageSrc = src \?\?/);
  assert.equal(existsSync(new URL("../public/solutions/aivoya-growth-dashboard.png", import.meta.url)), true);
});
