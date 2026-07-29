import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import CreateHero from "../src/components/create/CreateHero";

test("the create promo fills the available content width without viewport math", () => {
  const markup = renderToStaticMarkup(
    <CreateHero mode="image" onModeChange={() => {}} />,
  );

  assert.match(
    markup,
    /position:relative;width:100%;max-width:none;margin-left:0;min-height:38px/,
  );
});
