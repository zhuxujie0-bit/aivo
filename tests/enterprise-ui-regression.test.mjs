import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function read(path) { return readFile(new URL(`../${path}`, import.meta.url), "utf8"); }

test("enterprise pricing shows exact child-account limits and keeps custom contact-led", async () => {
  const wallet = await read("src/components/Pay/WalletPanel.tsx");
  assert.match(wallet, /audience: "20人以内"/);
  assert.match(wallet, /audience: "40人以内"/);
  assert.match(wallet, /name: "定制企业"[\s\S]*contact: true/);
  assert.doesNotMatch(wallet, /20[–-]100 人团队|百人以上/);
});

test("user center exposes enterprise account management", async () => {
  const page = await read("src/app/agent/userCenter/page.tsx");
  const panel = await read("src/components/enterprise-account/EnterpriseAccountPanel.tsx");
  assert.match(page, /EnterpriseAccountPanel/);
  assert.match(panel, /\/api\/enterprise\/invites/);
  assert.match(panel, /邀请子账号/);
  assert.match(panel, /共享算力/);
});
