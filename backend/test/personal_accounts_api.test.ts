import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApiServer } from "../src/api.ts";
test("账户默认可用且保留鉴权、校验、保存和重新读取，使用隔离虚构数据", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-account-api-"));
  const token = "synthetic-account-test-token";
  const server = createApiServer({ repoRoot: path.resolve("."), dataRoot: root, python: "unused", node: process.execPath }, { token });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/accounts`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const post = (input: unknown) => fetch(url, { method: "POST", headers, body: JSON.stringify(input) });
  try {
    assert.equal((await fetch(url)).status, 401);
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
