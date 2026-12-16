import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApiServer } from "../src/api.ts";
import { instanceFeatures } from "../src/instance_features.ts";

test("账户默认关闭且严格显式开启；关闭时 GET/POST 均不读取或修改账户文件", async () => {
  assert.equal(instanceFeatures({}).personalAccounts, false);
  for (const value of ["0", "true", "yes", ""]) assert.equal(instanceFeatures({ BBTRADING_PERSONAL_ACCOUNTS: value }).personalAccounts, false);
  assert.equal(instanceFeatures({ BBTRADING_PERSONAL_ACCOUNTS: "1" }).personalAccounts, true);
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

test("账户 HTTP 接口鉴权、校验、保存及重新读取，使用隔离虚构数据", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-account-api-"));
  const token = "synthetic-account-test-token";
  const server = createApiServer({ repoRoot: path.resolve("."), dataRoot: root, python: "unused", node: process.execPath }, { token, features: { personalAccounts: true } });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/accounts`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const post = (input: unknown) => fetch(url, { method: "POST", headers, body: JSON.stringify(input) });
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.deepEqual(await (await fetch(url.replace("/accounts", "/features"), { headers })).json(), { personalAccounts: true });
    assert.equal((await fetch(url, { method: "POST", headers: { ...headers, Origin: "https://foreign.invalid" }, body: "{}" })).status, 403);
    const initial = await (await fetch(url, { headers })).json();
    assert.equal(initial.accounts.length, 2);
    const input = { action: "opening", revision: 0, accountId: "binance", at: "2026-12-01T01:00:00.000Z", amount: 10000 };
    assert.equal((await post({ ...input, amount: -1 })).status, 400);
    const response = await post(input);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).accounts[0].summary.totalAssets, 10000);
    assert.equal((await post(input)).status, 409);
    const saved = await (await fetch(url, { headers })).json();
    assert.equal(saved.revision, 1);
    assert.equal(saved.accounts[0].opening.amount, 10000);
    const combined = await post({ action: "row", revision: 1, accountId: "a-shares", at: "2026-12-01T01:00:00.000Z", assets: 1100000, deposit: 1200000, withdrawal: 200000, note: "同一行" });
    assert.equal(combined.status, 200);
    const account = (await combined.json()).accounts.find((item: { id: string }) => item.id === "a-shares");
    assert.equal(account.records.length, 1);
    assert.equal(account.summary.profit, 100000);
    assert.equal(account.summary.totalAssets, 1100000);
    const monthly = await post({ action: "monthlyProfit", revision: 2, accountId: "a-shares", month: "2026-12", profit: -5000, note: "已扣费用" });
    assert.equal(monthly.status, 200);
    const updated = (await monthly.json()).accounts.find((item: { id: string }) => item.id === "a-shares");
    assert.equal(updated.monthlyProfits[0].profit, -5000);
    assert.equal(updated.records.length, 1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
