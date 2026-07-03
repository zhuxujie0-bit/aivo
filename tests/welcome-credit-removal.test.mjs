import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function exists(path) {
  try {
    await stat(new URL(`../${path}`, import.meta.url));
    return true;
  } catch (err) {
    if (err && err.code === "ENOENT") return false;
    throw err;
  }
}

test("sidebar does not expose the one-time 100-credit claim", async () => {
  const src = await read("src/components/Sidebar.tsx");
  assert.doesNotMatch(src, /领100算力|Claim 100 Credits|领取中|Claiming/, "sidebar must not render claim badge copy");
  assert.doesNotMatch(src, /\/api\/credits\/claim/, "sidebar must not call the welcome-credit claim endpoint");
  assert.doesNotMatch(src, /claimWelcomeCredit|claimingWelcome|welcomeClaimed/, "sidebar must not keep claim state or handler");
});

test("welcome-credit claim API is removed", async () => {
  assert.equal(await exists("src/app/api/credits/claim/route.ts"), false, "claim endpoint route must be absent");

  const proxySrc = await read("src/proxy.ts");
  assert.doesNotMatch(proxySrc, /\/api\/credits\/claim/, "proxy must not register the removed claim endpoint");

  const creditsSrc = await read("src/lib/credits.ts");
  assert.doesNotMatch(creditsSrc, /claimWelcomeCredit|claim_welcome_credit/, "credits library must not expose the removed claim helper");
});

test("login modal does not advertise the removed 100-credit incentive", async () => {
  const src = await read("src/components/Auth/LoginModal.tsx");
  assert.doesNotMatch(src, /新用户登录即领/, "login modal must not advertise the removed claim incentive");
});
