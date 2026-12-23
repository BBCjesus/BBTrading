import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";

// 金额以百分之一记账单位保存，避免浮点误差；两种币种独立核算。
const amount = z.number().int().min(0).max(100_000_000_000);
const timestamp = z.string().datetime().refine(value => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value;
});
const accountId = z.enum(["binance", "a-shares"]);
const openingSchema = z.object({ at: timestamp, amount }).strict();
const recordFields = { at: timestamp, kind: z.enum(["deposit", "withdrawal", "valuation"]), amount, note: z.string().trim().max(500) };
const rowFields = { at: timestamp, assets: amount.nullable(), deposit: amount, withdrawal: amount, note: recordFields.note };
const recordSchema = z.union([
  z.object({ id: z.string().uuid(), ...recordFields }).strict(),
  z.object({ id: z.string().uuid(), kind: z.literal("entry"), ...rowFields }).strict(),
]);
const monthlyProfitSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), profit: z.number().int().min(-100_000_000_000).max(100_000_000_000), note: recordFields.note }).strict();
const accountSchema = z.object({ id: accountId, opening: openingSchema.nullable(), records: z.array(recordSchema).max(10_000), monthlyProfits: z.array(monthlyProfitSchema).max(1200).default([]) }).strict();
const stateSchema = z.object({ version: z.union([z.literal(1), z.literal(2), z.literal(3)]), revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1), accounts: z.array(accountSchema).length(2) }).strict();
type Account = z.infer<typeof accountSchema>;
const common = { revision: z.number().int().nonnegative(), accountId };
const actionSchema = z.discriminatedUnion("action", [
  z.object({ ...common, action: z.literal("opening"), ...openingSchema.shape }).strict(),
  z.object({ ...common, action: z.literal("record"), ...recordFields }).strict(),
  z.object({ ...common, action: z.literal("edit"), recordId: z.string().uuid(), ...recordFields }).strict(),
  z.object({ ...common, action: z.literal("row"), ...rowFields }).strict(),
  z.object({ ...common, action: z.literal("editRow"), recordId: z.string().uuid(), ...rowFields }).strict(),
  z.object({ ...common, action: z.literal("monthlyProfit"), ...monthlyProfitSchema.shape }).strict(),
]);
const metadata = {
  binance: { name: "币安账户", currency: "USDT" },
  "a-shares": { name: "A股账户", currency: "CNY" },
};

function validAccount(account: Account): boolean {
  return new Set(account.records.map(record => record.id)).size === account.records.length
    && new Set(account.monthlyProfits.map(item => item.month)).size === account.monthlyProfits.length
    && (!account.records.length || account.opening !== null)
    && account.records.every(record => record.at >= account.opening!.at && (record.kind === "entry"
      ? record.assets !== null || record.deposit > 0 || record.withdrawal > 0
      : record.kind === "valuation" || record.amount > 0));
}

export function validateAccountState(input: unknown): z.infer<typeof stateSchema> {
  const state = stateSchema.parse(input);
  if (new Set(state.accounts.map(account => account.id)).size !== 2 || !state.accounts.every(validAccount)) {
    throw new Error("账户数据校验失败，请保留文件并检查备份。");
  }
  return state;
}

function readState(root: string): z.infer<typeof stateSchema> {
  const file = path.join(root, "personal-accounts.json");
  let raw: string;
  try { raw = fs.readFileSync(file, "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { version: 1, revision: 0, accounts: [
      { id: "binance", opening: null, records: [], monthlyProfits: [] }, { id: "a-shares", opening: null, records: [], monthlyProfits: [] },
    ] };
  }
  return validateAccountState(JSON.parse(raw));
}

function summary(account: Account) {
  if (!account.opening) return { totalAssets: 0, deposits: 0, withdrawals: 0, profit: 0, valuationAt: null, pendingFlow: 0 };
  let assets = account.opening.amount;
  let deposits = 0, withdrawals = 0, pendingFlow = 0;
  let valuationAt = account.opening.at;
  // 相同时间依照录入顺序；一行先计出入金，其总资产快照已包含本行资金流。
  for (const record of [...account.records].sort((a, b) => a.at.localeCompare(b.at))) {
    const deposit = record.kind === "entry" ? record.deposit : record.kind === "deposit" ? record.amount : 0;
    const withdrawal = record.kind === "entry" ? record.withdrawal : record.kind === "withdrawal" ? record.amount : 0;
    const valuation = record.kind === "entry" ? record.assets : record.kind === "valuation" ? record.amount : null;
    deposits += deposit;
    withdrawals += withdrawal;
    assets += deposit - withdrawal;
    pendingFlow += deposit - withdrawal;
    if (valuation !== null) {
      assets = valuation;
      valuationAt = record.at;
      pendingFlow = 0;
    }
  }
  return { totalAssets: assets, deposits, withdrawals, profit: assets + withdrawals - deposits - account.opening.amount, valuationAt, pendingFlow };
}

export function readAccounts(root: string) {
  const state = readState(root);
  return { revision: state.revision, accounts: state.accounts.map(account => ({ ...account, ...metadata[account.id], summary: summary(account) })) };
}

export function updateAccounts(root: string, input: unknown) {
  const parsed = actionSchema.safeParse(input);
  const invalid = (error: string) => ({ status: 400, data: { error } });
  if (!parsed.success) return invalid("账户、日期或金额无效。金额最多两位小数，上限为 10 亿；备注最多 500 字。");
  const change = parsed.data;
  if ("at" in change && Date.parse(change.at) > Date.now()) return invalid("不能记录未来时间，请检查日期。");
  if (change.action === "monthlyProfit" && change.month > new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7)) return invalid("不能记录未来月份的盈亏。");
  const state = readState(root);
  if (state.revision !== change.revision) return { status: 409, data: { error: "另一页面已更新账户，请刷新数据后重试；当前输入仍保留。" } };
  const account = state.accounts.find(item => item.id === change.accountId)!;
  if (change.action === "monthlyProfit") {
    const index = account.monthlyProfits.findIndex(item => item.month === change.month);
    const monthly = { month: change.month, profit: change.profit, note: change.note };
    if (index >= 0) account.monthlyProfits[index] = monthly;
    else {
      if (account.monthlyProfits.length >= 1200) return invalid("月度盈亏已达到 1200 个月上限。");
      account.monthlyProfits.push(monthly);
    }
  } else if (change.action === "opening") {
    account.opening = { at: change.at, amount: change.amount };
  } else {
    // 新界面从零记账；保留旧格式及已有非零期初，避免改变历史数据的盈亏口径。
    if (!account.opening && change.action === "row") account.opening = { at: change.at, amount: 0 };
    if (!account.opening) return invalid("请先设置期初资产和开始记账时间。");
    const record = change.action === "row" || change.action === "editRow"
      ? { kind: "entry" as const, at: change.at, assets: change.assets, deposit: change.deposit, withdrawal: change.withdrawal, note: change.note }
      : { at: change.at, kind: change.kind, amount: change.amount, note: change.note };
    if (change.action === "edit" || change.action === "editRow") {
      const index = account.records.findIndex(item => item.id === change.recordId);
      if (index < 0) return invalid("找不到这条记录，请刷新数据后重试。");
      account.records[index] = { id: change.recordId, ...record };
    } else {
      if (account.records.length >= 10_000) return invalid("该账户已达到 10000 条记录上限。");
      account.records.push({ id: randomUUID(), ...record });
    }
    if ((change.action === "row" || change.action === "editRow") && account.opening.amount === 0) {
      account.opening.at = account.records.reduce((earliest, item) => item.at < earliest ? item.at : earliest, change.at);
    }
  }
  if (!validAccount(account)) return invalid("记录时间不能早于期初时间；请填写总资产，或至少填写一笔大于零的出入金。");
  if (state.accounts.some(item => item.monthlyProfits.length > 0)) state.version = 3;
  else if (state.accounts.some(item => item.records.some(record => record.kind === "entry"))) state.version = 2;
  state.revision++;
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, "personal-accounts.json");
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2), { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally { fs.rmSync(temporary, { force: true }); }
  return { status: 200, data: readAccounts(root) };
}
