import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

for (const path of ["src/app/api/sms/verify/route.ts", "src/app/api/auth/wechat/bind-phone/route.ts"]) {
  test(`${path} accepts enterprise invitation before session cookie`, async () => {
    const source = await read(path);
    assert.match(source, /acceptEnterpriseInvite/);
    assert.ok(source.indexOf("acceptEnterpriseInvite") < source.lastIndexOf("setUserSessionCookies"));
  });
}
