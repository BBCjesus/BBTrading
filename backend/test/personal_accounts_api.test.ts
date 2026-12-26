import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApiServer } from "../src/api.ts";
import { instanceFeatures } from "../src/instance_features.ts";

test("公开版账户始终关闭，旧开关不能开启；GET/POST 不读取或修改账户文件", async () => {
  assert.equal(instanceFeatures({}).personalAccounts, false);
  for (const value of ["0", "true", "yes", ""]) assert.equal(instanceFeatures({ BBTRADING_PERSONAL_ACCOUNTS: value }).personalAccounts, false);
  assert.equal(instanceFeatures({ BBTRADING_PERSONAL_ACCOUNTS: "1" }).personalAccounts, false);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-accounts-off-"));
  const file = path.join(root, "personal-accounts.json");
  fs.writeFileSync(file, "must-not-read");
  const token = "synthetic-account-disabled-token";
  const server = createApiServer({ repoRoot: path.resolve("."), dataRoot: root, python: "unused", node: process.execPath }, { token, features: instanceFeatures({}) });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    assert.equal((await fetch(base + "/features")).status, 401);
    assert.deepEqual(await (await fetch(base + "/features", { headers })).json(), { personalAccounts: false });
    assert.equal((await fetch(base + "/accounts", { headers })).status, 404);
    assert.equal((await fetch(base + "/accounts", { headers, method: "POST", body: "{}" })).status, 404);
    assert.equal(fs.readFileSync(file, "utf8"), "must-not-read");
  } finally {
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("公开版即使旧调用方传入启用选项也不能访问账户", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-public-accounts-"));
  const token = "synthetic-public-account-test-token";
  const server = createApiServer({ repoRoot: path.resolve("."), dataRoot: root, python: "unused", node: process.execPath }, { token, features: { personalAccounts: true } });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    assert.equal((await fetch(base + "/accounts")).status, 401);
    assert.deepEqual(await (await fetch(base + "/features", { headers })).json(), { personalAccounts: false });
    for (const method of ["GET", "POST"]) {
      assert.equal((await fetch(base + "/accounts", { method, headers, ...(method === "POST" ? { body: "{}" } : {}) })).status, 404);
    }
    assert.deepEqual(fs.readdirSync(root), [], "不初始化账户文件");
  } finally {
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
