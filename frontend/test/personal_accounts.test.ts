import test from "node:test";
import assert from "node:assert/strict";
import { accountAmount, accountInputTime, accountMoney, accountMonthSummary, accountSignedAmount, type PersonalAccount } from "../src/verticals/finance/lib/personalAccounts.ts";

test("按北京时间月份汇总资金流，月度盈亏独立且未记录不等于零", () => {
  const account: PersonalAccount = {
    id: "binance", name: "币安账户", currency: "USDT", opening: null,
    records: [
      { id: "1", at: "2026-11-30T16:00:00.000Z", kind: "entry", assets: 999999, deposit: 10000, withdrawal: 2000, note: "北京时间十二月" },
      { id: "2", at: "2026-12-31T16:00:00.000Z", kind: "deposit", amount: 90000, note: "北京时间一月" },
      { id: "3", at: "2026-12-01T01:00:00.000Z", kind: "valuation", amount: 99999999, note: "旧估值不能算盈利" },
    ], monthlyProfits: [], summary: { totalAssets: 0, deposits: 0, withdrawals: 0, profit: 0, valuationAt: null, pendingFlow: 0 },
  };
  let month = accountMonthSummary(account, "2026-12");
  assert.equal(month.deposits, 10000);
  assert.equal(month.withdrawals, 2000);
  assert.equal(month.netDeposit, 8000);
  assert.equal(month.cumulativeDeposits, 100000);
  assert.equal(month.cumulativeWithdrawals, 2000);
  assert.equal(month.cumulativeNetDeposit, 98000);
  assert.equal(accountMonthSummary(account, "2026-09").cumulativeNetDeposit, 98000, "累计资金覆盖全部历史，不受月份筛选影响");
  assert.equal(month.records.length, 1);
  assert.equal(month.profit, null);
  assert.equal(month.cumulativeProfit, null);
  account.monthlyProfits.push({ month: "2026-12", profit: 0, note: "已核对账单" });
  month = accountMonthSummary(account, "2026-12");
  assert.equal(month.profit, 0);
  assert.equal(month.profitNote, "已核对账单");
  assert.equal(month.cumulativeProfit, 0);
  account.monthlyProfits.push({ month: "2026-09", profit: 12500, note: "历史盈利" }, { month: "2026-10", profit: -2500, note: "历史亏损" });
  assert.equal(accountMonthSummary(account, "2026-12").cumulativeProfit, 10000);
  assert.equal(accountMonthSummary(account, "2026-09").cumulativeProfit, 10000, "累计覆盖该账户所有已记录月份，不随当前月份过滤");
  account.monthlyProfits[1]!.profit = 15000;
  assert.equal(accountMonthSummary(account, "2026-12").cumulativeProfit, 12500, "更正历史月份后累计同步重算");
  assert.equal(accountMonthSummary(account, "2027-01").profit, null);
  assert.equal(accountSignedAmount("-0.29"), -29);
  assert.equal(accountSignedAmount("+120.50"), 12050);
  for (const value of ["", "--1", "1.001", "1e3", "-1000000000.01"]) assert.equal(accountSignedAmount(value), null);
});

test("账户输入按十进制精确转为整数，拒绝超精度、科学计数和越界金额", () => {
  assert.equal(accountAmount("0.29"), 29);
  assert.equal(accountAmount("1234.5"), 123450);
  assert.equal(accountAmount(" 0 "), 0);
  assert.equal(accountAmount("1000000000.00"), 100000000000);
  for (const value of ["", "-1", "NaN", "1e3", "1,000", "1.234", "1000000000.01"]) assert.equal(accountAmount(value), null, value);
  assert.equal(accountMoney(-29), "-0.29");
  assert.equal(accountMoney(null), "—");
  assert.equal(accountInputTime("2026-12-16T01:23:45.000Z"), "2026-12-16T09:23:45");
});
