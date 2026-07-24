import assert from "node:assert/strict";
import test from "node:test";
import clientErrorModule from "../src/lib/client-error.ts";

const { classifyError } = clientErrorModule;

test("only explicit provider moderation refusals are shown as compliance risks", () => {
  assert.deepEqual(
    classifyError(new Error("Ark create failed (500): invalid content payload")),
    { status: 500, code: "E500", message: "生成失败,请稍后重试。(错误码 E500)" },
  );

  assert.deepEqual(
    classifyError(new Error("content policy violation")),
    { status: 400, code: "E_CONTENT", message: "内容存在合规风险,请调整后重试。" },
  );
});
