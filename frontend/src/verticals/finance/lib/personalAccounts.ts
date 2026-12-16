export type AccountId = "binance" | "a-shares";
export type AccountRecordKind = "deposit" | "withdrawal" | "valuation";
type RecordBase = {
  id: string;
  at: string;
  note: string;
};
export type AccountRecord = RecordBase & (
  { kind: AccountRecordKind; amount: number }
  | { kind: "entry"; assets: number | null; deposit: number; withdrawal: number }
);
export interface PersonalAccount {
  id: AccountId;
  name: string;
  currency: "USDT" | "CNY";
  opening: { at: string; amount: number } | null;
  records: AccountRecord[];
  monthlyProfits: { month: string; profit: number; note: string }[];
  summary: {
    totalAssets: number | null;
    deposits: number;
    withdrawals: number;
    profit: number | null;
    valuationAt: string | null;
    pendingFlow: number;
  };
}
export interface AccountsState { revision: number; accounts: PersonalAccount[] }
export type AccountChange = { revision: number; accountId: AccountId } & (
  { action: "row"; at: string; assets: number | null; deposit: number; withdrawal: number; note: string }
  | { action: "editRow"; at: string; recordId: string; assets: number | null; deposit: number; withdrawal: number; note: string }
  | { action: "monthlyProfit"; month: string; profit: number; note: string }
);

export function accountMonthSummary(account: PersonalAccount, month: string) {
  const records = account.records.filter(record => {
    const row = accountRecordAmounts(record);
    return accountInputTime(record.at).startsWith(month + "-") && (row.deposit > 0 || row.withdrawal > 0);
  });
  const deposits = records.reduce((total, record) => total + accountRecordAmounts(record).deposit, 0);
  const withdrawals = records.reduce((total, record) => total + accountRecordAmounts(record).withdrawal, 0);
  const monthly = account.monthlyProfits.find(item => item.month === month);
  const cumulativeDeposits = account.records.reduce((total, record) => total + accountRecordAmounts(record).deposit, 0);
  const cumulativeWithdrawals = account.records.reduce((total, record) => total + accountRecordAmounts(record).withdrawal, 0);
  const cumulativeProfit = account.monthlyProfits.length ? account.monthlyProfits.reduce((total, item) => total + item.profit, 0) : null;
  return { records, deposits, withdrawals, netDeposit: deposits - withdrawals, profit: monthly?.profit ?? null, profitNote: monthly?.note ?? "",
    cumulativeDeposits, cumulativeWithdrawals, cumulativeNetDeposit: cumulativeDeposits - cumulativeWithdrawals, cumulativeProfit };
}

export function accountSignedAmount(text: string): number | null {
  const value = text.trim();
  const negative = value.startsWith("-");
  const amount = accountAmount(value.replace(/^[+-]/, ""));
  return amount === null ? null : negative ? -amount : amount;
}

export function accountRecordAmounts(record: AccountRecord) {
  return record.kind === "entry" ? record : {
    assets: record.kind === "valuation" ? record.amount : null,
    deposit: record.kind === "deposit" ? record.amount : 0,
    withdrawal: record.kind === "withdrawal" ? record.amount : 0,
  };
}

export function accountAmount(text: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(text.trim())) return null;
  const [whole, fraction = ""] = text.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return amount <= 100_000_000_000 ? amount : null;
}

export const accountMoney = (minor: number | null) => minor === null ? "—" : (minor / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const accountInputTime = (at = new Date().toISOString()) => new Date(Date.parse(at) + 8 * 3_600_000).toISOString().slice(0, 19);
export const accountTime = (at: string | null) => at ? accountInputTime(at).replace("T", " ") : "尚未记录";
