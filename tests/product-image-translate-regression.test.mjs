import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import ts from "typescript";

async function loadTypeScriptModule(path) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: path,
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, "utf8").toString("base64")}#${Date.now()}-${Math.random()}`;
  return import(moduleUrl);
}

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("product image translation protects brands, specs, units and model-like text", async () => {
  const { shouldProtectProductImageText } = await loadTypeScriptModule("src/lib/product-image-translate.ts");

  assert.equal(shouldProtectProductImageText("AIVO CLEAN"), true);
  assert.equal(shouldProtectProductImageText("120g"), true);
  assert.equal(shouldProtectProductImageText("$19.90"), true);
  assert.equal(shouldProtectProductImageText("SKU-A12"), true);
  assert.equal(shouldProtectProductImageText("细腻泡沫 温和不紧绷"), false);
});

test("product image translation prompt supports faithful and commerce modes", async () => {
  const { buildProductImageTranslatePrompt } = await loadTypeScriptModule("src/lib/product-image-translate.ts");

  const faithful = buildProductImageTranslatePrompt({
    targetLang: "English",
    mode: "faithful",
    protectedTerms: ["AIVO", "120g"],
  });
  const commerce = buildProductImageTranslatePrompt({
    targetLang: "English",
    mode: "commerce",
    protectedTerms: ["AIVO", "120g"],
  });

  assert.match(faithful, /Translate visible product-image text into English/);
  assert.match(faithful, /Keep these protected terms unchanged: AIVO, 120g/);
  assert.match(faithful, /faithful translation/i);
  assert.match(commerce, /e-commerce optimized/i);
  assert.match(commerce, /shorter target-language copy/i);
  assert.match(commerce, /Do not alter the product, background, layout, lighting, colors or non-text elements/);
});

test("layout risk estimator flags translated copy that will overflow its source box", async () => {
  const { estimateTranslatedTextLayoutRisk } = await loadTypeScriptModule("src/lib/product-image-translate.ts");

  const risk = estimateTranslatedTextLayoutRisk({
    sourceText: "早晚洗脸这一步",
    translatedText: "This one cleansing step, morning and night",
    boxWidth: 310,
    fontSize: 30,
  });

  assert.equal(risk.protected, false);
  assert.equal(risk.suggestedLines >= 2, true);
  assert.equal(risk.flags.includes("TEXT_EXPANDS"), true);
  assert.equal(risk.flags.includes("FONT_TOO_SMALL"), true);

  const protectedRisk = estimateTranslatedTextLayoutRisk({
    sourceText: "120g",
    translatedText: "120g",
    boxWidth: 96,
    fontSize: 20,
  });

  assert.equal(protectedRisk.protected, true);
  assert.deepEqual(protectedRisk.flags, ["PROTECTED_TERM"]);
});

test("product image translation is exposed in ai toolbox and uses the shared prompt builder", async () => {
  const toolbox = await read("src/app/agent/aiTool/page.tsx");
  const page = await read("src/app/agent/aiTool/translate/page.tsx");
  const route = await read("src/app/api/ai-tool/translate/route.ts");
  const assetPage = await read("src/app/agent/asset/page.tsx");

  assert.match(toolbox, /产品图翻译/);
  assert.match(toolbox, /\/agent\/aiTool\/translate/);
  assert.match(toolbox, /已上线\$\{TOOLS\.length\}个工具/);
  assert.doesNotMatch(page, /即将上线/);
  assert.match(page, /开始翻译（10算力）/);
  assert.match(route, /buildProductImageTranslatePrompt/);
  assert.match(assetPage, /key:\s*"translate", label:\s*t\("产品图翻译"/);
  assert.match(assetPage, /agent-aiTool-product-image-translate/);
  assert.match(assetPage, /case "agent-aiTool-translate"/);
});
