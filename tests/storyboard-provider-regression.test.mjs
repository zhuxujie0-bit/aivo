import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const routeUrl = new URL("../src/app/api/storyboard-video/route.ts", import.meta.url);
const providerUrl = new URL("../src/lib/storyboard-provider.ts", import.meta.url);

async function loadShotHasRealPerson() {
  let source;

  try {
    source = await readFile(providerUrl, "utf8");
  } catch {
    // Before the helper is extracted, exercise the production implementation in the route.
    const routeSource = await readFile(routeUrl, "utf8");
    const asStrStart = routeSource.indexOf("const asStr");
    const asStrEnd = routeSource.indexOf("\nconst sleep", asStrStart);
    const helperStart = routeSource.indexOf("function shotHasRealPerson");
    const helperEnd = routeSource.indexOf("\n\n// 单次直出", helperStart);

    source = `${routeSource.slice(asStrStart, asStrEnd)}\n\n${routeSource.slice(helperStart, helperEnd)}\nexport { shotHasRealPerson };`;
  }

  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}#${Date.now()}`);
}

test("product presenter routes explicit presenter shots to FAL", async () => {
  const { shotHasRealPerson } = await loadShotHasRealPerson();

  assert.equal(
    shotHasRealPerson(
      {
        scene: "女主播面对镜头展示智能手表的心率检测功能",
        camera: "半身对镜口播",
      },
      "product",
    ),
    true,
  );
});

test("product presenter keeps narration-only product close-ups on Ark", async () => {
  const { shotHasRealPerson } = await loadShotHasRealPerson();

  assert.equal(
    shotHasRealPerson(
      {
        scene: "智能手表产品特写，展示金属表壳纹理",
        camera: "微距推进",
        dialogue: "支持全天心率监测。",
      },
      "product",
    ),
    false,
  );
});
