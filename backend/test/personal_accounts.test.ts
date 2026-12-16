import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readAccounts, updateAccounts } from "../src/finance/personal_accounts.ts";

test("月度已实现盈亏独立记录，支持亏损、零收益和原月更正，不根据出入金推算", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-monthly-profit-"));
  try {
    const change = { accountId: "binance", action: "monthlyProfit", month: "2026-12", profit: -25000, note: "已扣手续费", revision: 0 };
    for (const patch of [{ month: "2026-13" }, { month: "2099-01" }, { profit: 0.1 }, { profit: -100_000_000_001 }]) {
      assert.equal(updateAccounts(root, { ...change, ...patch }).status, 400);
    }
    assert.equal(updateAccounts(root, change).status, 200);
    let account = readAccounts(root).accounts[0]!;
    assert.deepEqual(account.monthlyProfits, [{ month: "2026-12", profit: -25000, note: "已扣手续费" }]);
    assert.equal(account.records.length, 0);
    assert.equal(updateAccounts(root, { ...change, revision: 1, profit: 0 }).status, 200);
    account = readAccounts(root).accounts[0]!;
    assert.equal(account.monthlyProfits.length, 1, "同一月份更正，不重复累加");
    assert.equal(account.monthlyProfits[0]!.profit, 0);
    assert.equal(updateAccounts(root, { accountId: "binance", action: "row", revision: 2, at: "2026-12-01T01:00:00.000Z", assets: null, deposit: 100000, withdrawal: 20000, note: "" }).status, 200);
    assert.equal(readAccounts(root).accounts[0]!.monthlyProfits[0]!.profit, 0);
    assert.equal(readAccounts(root).accounts[1]!.monthlyProfits.length, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "personal-accounts.json"), "utf8")).version, 3);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("新账户从零开始，首笔直接入金且允许跨月补录更早流水，无须期初设置", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-account-zero-"));
  try {
    assert.equal(readAccounts(root).accounts[0]!.summary.totalAssets, 0);
    const base = { accountId: "binance", action: "row", at: "2026-12-02T01:00:00.000Z", assets: null, deposit: 1000000, withdrawal: 0, note: "首笔入金" };
    assert.equal(updateAccounts(root, { ...base, revision: 0 }).status, 200);
    let account = readAccounts(root).accounts[0]!;
    assert.equal(account.summary.totalAssets, 1000000);
    assert.equal(account.summary.profit, 0);
    assert.equal(updateAccounts(root, { ...base, revision: 1, at: "2026-09-20T07:33:42.000Z", deposit: 200000 }).status, 200);
    account = readAccounts(root).accounts[0]!;
    assert.equal(account.summary.totalAssets, 1200000);
    assert.equal(account.summary.profit, 0);
    assert.equal(account.opening!.amount, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "personal-accounts.json"), "utf8")).version, 2);
    assert.equal(account.opening!.at, "2026-09-20T07:33:42.000Z");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("同一行同时保存总资产和出入金，先计资金流再以该行权益核算，兼容旧记录", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-account-rows-"));
  try {
    const base = { accountId: "binance", at: "2026-12-01T01:00:00.000Z" };
    assert.equal(updateAccounts(root, { ...base, action: "opening", revision: 0, amount: 1000000 }).status, 200);
    const row = { ...base, action: "row", revision: 1, assets: 1200000, deposit: 200000, withdrawal: 100000, note: "一行记录" };
    for (const invalid of [{ assets: null, deposit: 0, withdrawal: 0 }, { deposit: -1 }, { withdrawal: 0.1 }]) {
      assert.equal(updateAccounts(root, { ...row, ...invalid }).status, 400);
      assert.equal(readAccounts(root).revision, 1);
    }
    assert.equal(updateAccounts(root, row).status, 200);
    let account = readAccounts(root).accounts[0]!;
    assert.equal(account.records.length, 1);
    assert.equal(account.summary.totalAssets, 1200000);
    assert.equal(account.summary.profit, 100000);
    assert.equal(account.summary.pendingFlow, 0, "快照包含本行出入金，不重复增加资产");
    const id = account.records[0]!.id;
    assert.equal(updateAccounts(root, { ...row, revision: 2, action: "editRow", recordId: id, deposit: 300000 }).status, 200);
    assert.equal(readAccounts(root).accounts[0]!.summary.profit, 0);
    assert.equal(updateAccounts(root, { ...row, revision: 3, assets: null, deposit: 50000, withdrawal: 10000 }).status, 200);
    account = readAccounts(root).accounts[0]!;
    assert.equal(account.summary.totalAssets, 1240000);
    assert.equal(account.summary.profit, 0);
    assert.equal(updateAccounts(root, { ...base, action: "record", revision: 4, kind: "valuation", amount: 1250000, note: "旧格式" }).status, 200);
    assert.equal(readAccounts(root).accounts[0]!.summary.profit, 10000);
    assert.equal(updateAccounts(root, { ...row, revision: 5, action: "editRow", recordId: readAccounts(root).accounts[0]!.records[2]!.id, assets: 0, deposit: 0, withdrawal: 0 }).status, 200);
    account = readAccounts(root).accounts[0]!;
    assert.equal(account.summary.totalAssets, 0, "明确填零总资产应被保留");
    assert.equal(account.records.length, 3);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("账户拒绝非法金额、无期初流水及无效日期，不写入数据", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-accounts-"));
  try {
    const base = { revision: 0, accountId: "binance", action: "opening", at: "2026-12-01T01:00:00.000Z", amount: 10000 };
    for (const patch of [{ amount: -1 }, { amount: 0.1 }, { amount: Number.MAX_SAFE_INTEGER }, { at: "2026-02-30T01:00:00.000Z" }, { accountId: "unknown" }, { action: "record", kind: "deposit", note: "" }]) {
      assert.equal(updateAccounts(root, { ...base, ...patch }).status, 400);
    }
    assert.equal(readAccounts(root).revision, 0);
    assert.equal(fs.existsSync(path.join(root, "personal-accounts.json")), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("期初、出入金、估值、补录及更正计算正确，币种独立且防止并发覆盖", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-accounts-"));
  try {
    let revision = 0;
    const save = (change: Record<string, unknown>) => {
      const result = updateAccounts(root, { revision, accountId: "a-shares", ...change });
      assert.equal(result.status, 200, JSON.stringify(result.data));
      revision++;
      return readAccounts(root).accounts.find(account => account.id === "a-shares")!;
    };
    save({ action: "opening", at: "2026-12-01T01:00:00.000Z", amount: 10000000 });
    save({ action: "record", kind: "deposit", at: "2026-12-02T01:00:00.000Z", amount: 2000000, note: "追加本金" });
    save({ action: "record", kind: "withdrawal", at: "2026-12-03T01:00:00.000Z", amount: 1000000, note: "" });
    let account = save({ action: "record", kind: "valuation", at: "2026-12-04T01:00:00.000Z", amount: 12000000, note: "含持仓市值" });
    assert.equal(account.summary.profit, 1000000);
    assert.equal(account.summary.totalAssets, 12000000);
    account = save({ action: "record", kind: "deposit", at: "2026-12-05T01:00:00.000Z", amount: 500000, note: "" });
    assert.equal(account.summary.totalAssets, 12500000);
    assert.equal(account.summary.profit, 1000000, "后续入金不算盈利");
    assert.equal(account.summary.pendingFlow, 500000);
    account = save({ action: "record", kind: "withdrawal", at: "2026-12-02T02:00:00.000Z", amount: 100000, note: "补录" });
    assert.equal(account.summary.profit, 1100000);
    const record = account.records.find(item => item.note === "补录")!;
    account = save({ action: "edit", recordId: record.id, kind: "withdrawal", at: record.at, amount: 200000, note: "更正" });
    assert.equal(account.summary.profit, 1200000);
    assert.equal(updateAccounts(root, { revision: 0, accountId: "a-shares", action: "opening", at: "2026-12-01T01:00:00.000Z", amount: 1 }).status, 409);
    assert.equal(updateAccounts(root, { revision, accountId: "a-shares", action: "record", kind: "deposit", at: "2026-11-01T01:00:00.000Z", amount: 1, note: "" }).status, 400);
    assert.equal(readAccounts(root).accounts.find(item => item.id === "binance")!.summary.profit, 0);
    assert.deepEqual(readAccounts(root).accounts.map(item => item.currency), ["USDT", "CNY"]);
    assert.equal(readAccounts(root).revision, revision);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("相同时间按录入顺序计算；零资产允许，零出入金拒绝；坏文件不初始化覆盖", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bb-accounts-"));
  try {
    const base = { accountId: "binance", at: "2026-12-01T01:00:00.000Z" };
    assert.equal(updateAccounts(root, { ...base, revision: 0, action: "opening", amount: 0 }).status, 200);
    assert.equal(updateAccounts(root, { ...base, revision: 1, action: "record", kind: "deposit", amount: 0, note: "" }).status, 400);
    assert.equal(updateAccounts(root, { ...base, revision: 1, action: "record", kind: "deposit", amount: 100, note: "" }).status, 200);
    assert.equal(updateAccounts(root, { ...base, revision: 2, action: "record", kind: "valuation", amount: 0, note: "" }).status, 200);
    assert.equal(readAccounts(root).accounts[0]!.summary.profit, -100);
    fs.writeFileSync(path.join(root, "personal-accounts.json"), "broken");
    assert.throws(() => readAccounts(root));
    assert.throws(() => updateAccounts(root, { ...base, revision: 3, action: "opening", amount: 1 }));
    assert.equal(fs.readFileSync(path.join(root, "personal-accounts.json"), "utf8"), "broken");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
