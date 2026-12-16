import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { backend } from "@/lib/backend";
import { storageGet, storageSet } from "@/lib/storage";
import { accountAmount, accountInputTime, accountMoney, accountMonthSummary, accountRecordAmounts, accountSignedAmount, accountTime, type AccountChange, type AccountRecord, type AccountsState, type PersonalAccount } from "@/lib/personalAccounts";

const control = "rounded-md border border-border bg-background px-3 py-2 text-sm";
const button = control + " shrink-0 whitespace-nowrap hover:border-primary disabled:cursor-wait disabled:opacity-50";
const columnLabels = ["日期（北京时间）", "入金", "出金", "备注", "操作"];
const defaultColumns = [228, 104, 104, 0, 144];
const minimumColumns = [210, 80, 80, 120, 144];
const profitTone = (value: number | null) => value === null || value === 0 ? "" : value > 0 ? "text-success" : "text-danger";
type Draft = { at: string; deposit: string; withdrawal: string; note: string; recordId?: string };
const newDraft = (month: string): Draft => ({ at: month === accountInputTime().slice(0, 7) ? accountInputTime() : month + "-01T00:00:00", deposit: "", withdrawal: "", note: "" });

function AccountDetail({ account, month, revision, onSaved, reload }: { account: PersonalAccount; month: string; revision: number; onSaved: (state: AccountsState, recordedMonth?: string) => void; reload: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => newDraft(month));
  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [profitEditorOpen, setProfitEditorOpen] = useState(false);
  const [profitDraft, setProfitDraft] = useState("");
  const [profitNote, setProfitNote] = useState("");
  const columnKey = "bbtrading-account-flow-columns-v1:" + account.id;
  const [columns, setColumns] = useState<number[]>(() => {
    try {
      const saved: unknown = JSON.parse(storageGet(columnKey) ?? "null");
      if (Array.isArray(saved) && saved.length === columnLabels.length && saved.every((value, index) =>
        typeof value === "number" && Number.isFinite(value) && value >= minimumColumns[index]! && value <= 3000)) return saved;
    } catch { /* 旧的或无效的界面偏好回到默认列宽。 */ }
    return defaultColumns;
  });
  const [previewColumns, setPreviewColumns] = useState<number[]>();
  const drag = useRef<{ x: number; widths: number[] } | null>(null);
  const widths = previewColumns ?? columns;
  const flexible = widths.includes(0);
  const tableWidth = widths.reduce((sum, width) => sum + (width || 180), 0);
  const resizedColumns = (start: number[], index: number, delta: number) => start.map((width, column) =>
    column === index ? Math.min(3000, Math.max(minimumColumns[index]!, width + delta)) : width);
  const saveColumns = (next: number[]) => { setColumns(next); storageSet(columnKey, JSON.stringify(next)); };
  const summary = accountMonthSummary(account, month);
  const changeDraft = (patch: Partial<Draft>) => { setDraft(old => ({ ...old, ...patch })); setError(""); setNotice(""); };
  const resetDraft = () => { setEditorOpen(false); setDraft(newDraft(month)); setError(""); setNotice(""); };
  const addRecord = () => { setDraft(newDraft(month)); setEditorOpen(true); setError(""); setNotice(""); };
  const edit = (record: AccountRecord) => {
    const row = accountRecordAmounts(record);
    setDraft({ at: accountInputTime(record.at),
      deposit: row.deposit ? (row.deposit / 100).toFixed(2) : "", withdrawal: row.withdrawal ? (row.withdrawal / 100).toFixed(2) : "", note: record.note, recordId: record.id });
    setEditorOpen(true);
    setError(""); setNotice("");
    requestAnimationFrame(() => document.getElementById("account-entry")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  async function saveProfit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const profit = accountSignedAmount(profitDraft);
    if (profit === null) { setError("请填写净盈亏，盈利填正数、亏损填负数，最多两位小数。"); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      onSaved(await backend.saveAccount({ action: "monthlyProfit", revision, accountId: account.id, month, profit, note: profitNote }));
      setProfitEditorOpen(false); setNotice("月度盈亏已保存。");
    } catch (e) { setError(e instanceof Error ? e.message : "保存失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    const deposit = draft.deposit.trim() ? accountAmount(draft.deposit) : 0;
    const withdrawal = draft.withdrawal.trim() ? accountAmount(draft.withdrawal) : 0;
    if (deposit === null || withdrawal === null) {
      setError("请填写有效金额，最多两位小数、上限 10 亿，金额不能为负数。"); return;
    }
    if (deposit === 0 && withdrawal === 0) {
      setError("请至少填写一笔大于零的入金或出金。"); return;
    }
    const ms = Date.parse(draft.at + "+08:00");
    if (!Number.isFinite(ms) || ms > Date.now()) { setError("请填写有效的北京时间，不能晚于当前时间。"); return; }
    const original = account.records.find(record => record.id === draft.recordId);
    const row = { revision, accountId: account.id, at: new Date(ms).toISOString(), assets: original ? accountRecordAmounts(original).assets : null, deposit, withdrawal, note: draft.note };
    const change: AccountChange = draft.recordId ? { ...row, action: "editRow", recordId: draft.recordId } : { ...row, action: "row" };
    setBusy(true);
    try {
      onSaved(await backend.saveAccount(change), draft.at.slice(0, 7));
      setDraft(newDraft(month));
      setEditorOpen(false);
      setNotice("已保存，账户汇总已更新。");
    } catch (e) { setError(e instanceof Error ? e.message : "保存失败，请重试。"); }
    finally { setBusy(false); }
  }
  const records = [...summary.records].reverse().sort((a, b) => b.at.localeCompare(a.at));
  const editorRow = <tr key={draft.recordId ?? "entry"} id="account-entry" className="border-b border-border bg-primary/5">
    <td className="px-2 py-2"><input aria-label="记录时间（北京时间）" type="datetime-local" step="1" required disabled={busy} value={draft.at}
      onChange={e => changeDraft({ at: e.target.value })} className={control + " w-full min-w-0 !px-2 !text-xs"} /></td>
    {(["deposit", "withdrawal"] as const).map((field, index) => <td key={field} className="px-2 py-2">
      <input aria-label={`${["入金", "出金"][index]}（${account.currency}）`} type="text" inputMode="decimal" disabled={busy}
        placeholder="0.00" value={draft[field]} onChange={e => changeDraft({ [field]: e.target.value })} className={control + " w-full min-w-0 !px-2"} />
    </td>)}
    <td className="px-2 py-2"><input aria-label="备注（选填）" type="text" maxLength={500} disabled={busy} placeholder="备注（选填）" value={draft.note}
      onChange={e => changeDraft({ note: e.target.value })} className={control + " w-full min-w-0 !px-2"} /></td>
    <td className="px-2 py-2"><div className="flex flex-nowrap gap-1">
      <button type="submit" disabled={busy} className={button + " !px-2 border-primary text-primary"}>{busy ? "保存中…" : "保存"}</button>
      <button type="button" disabled={busy} className={button + " !px-2"} onClick={resetDraft}>取消</button>
    </div></td>
  </tr>;
  return <div className="space-y-5">
    {([
      [
        ["累计入金", summary.cumulativeDeposits], ["累计出金", summary.cumulativeWithdrawals],
        ["累计净投入", summary.cumulativeNetDeposit], ["累计已实现净盈亏", summary.cumulativeProfit],
      ], [
        ["当月入金", summary.deposits], ["当月出金", summary.withdrawals],
        ["当月净投入", summary.netDeposit], ["当月已实现净盈亏", summary.profit],
      ],
    ] as const).map((metrics, index) => <div key={index} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(([label, value]) => <section key={label} className="glass min-w-0 p-4">
        <h2 className="text-xs text-muted-foreground">{label}</h2>
        <p className={`mt-2 break-all text-xl font-semibold tabular-nums ${label.endsWith("已实现净盈亏") ? profitTone(value) : ""}`}>{accountMoney(value)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{account.currency}</p>
      </section>)}
    </div>)}
    <section className="glass p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-medium">月度已实现净盈亏</h2>
        <span className={"text-sm tabular-nums " + profitTone(summary.profit)}>{summary.profit === null ? "未记录" : accountMoney(summary.profit) + " " + account.currency}</span>
        <button type="button" className={button} disabled={busy || editorOpen || profitEditorOpen} onClick={() => {
          setProfitDraft(summary.profit === null ? "" : (summary.profit / 100).toFixed(2)); setProfitNote(summary.profitNote);
          setProfitEditorOpen(true); setError(""); setNotice("");
        }}>{summary.profit === null ? "记录盈亏" : "更正盈亏"}</button>
      </div>
      {profitEditorOpen ? <form onSubmit={saveProfit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">净盈亏（{account.currency}）
          <input aria-label={`月度净盈亏（${account.currency}）`} required inputMode="decimal" disabled={busy} placeholder="盈利正数，亏损负数" value={profitDraft} onChange={e => setProfitDraft(e.target.value)} className={control + " w-48"} />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">备注
          <input aria-label="月度盈亏备注" maxLength={500} disabled={busy} value={profitNote} onChange={e => setProfitNote(e.target.value)} className={control} />
        </label>
        <button type="submit" disabled={busy} className={button + " border-primary text-primary"}>{busy ? "保存中…" : "保存盈亏"}</button>
        <button type="button" disabled={busy} className={button} onClick={() => { setProfitEditorOpen(false); setError(""); }}>取消</button>
      </form> : summary.profitNote && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{summary.profitNote}</p>}
    </section>
    <section className="glass overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="font-medium">出入金明细</h2>
        <div className="flex items-center gap-3"><span className="text-xs text-muted-foreground">{records.length} 条记录 · {account.currency}</span>
          <button type="button" className={button + " border-primary text-primary"} disabled={busy || editorOpen || profitEditorOpen} onClick={addRecord}>新增记录</button>
        </div>
      </div>
      <form onSubmit={save}>
        <div className="overflow-x-auto"><table className="table-fixed border-collapse text-left text-sm [&_th]:border-r [&_td]:border-r [&_th]:border-border [&_td]:border-border [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0"
          style={{ width: flexible ? "100%" : tableWidth, minWidth: tableWidth }}>
          <colgroup>{columnLabels.map((label, index) => <col key={label} style={{ width: widths[index] || undefined }} />)}</colgroup>
          <thead className="border-y border-border bg-muted/20 text-xs text-muted-foreground"><tr>{columnLabels.map((label, index) => <th key={label} scope="col" className="relative whitespace-nowrap px-2 py-3 font-medium">
            {label}
            <button type="button" aria-label={`调整${label}列宽`} title="拖动调整列宽"
              className={`absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none hover:bg-primary/40 focus-visible:bg-primary/40 ${index === columnLabels.length - 1 ? "right-0" : "-right-1"}`}
              onPointerDown={event => {
                if (!event.isPrimary || event.button !== 0) return;
                const row = event.currentTarget.closest("tr");
                if (!row) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, widths: Array.from(row.cells, cell => cell.getBoundingClientRect().width) };
              }}
              onPointerMove={event => {
                if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                setPreviewColumns(resizedColumns(drag.current.widths, index, event.clientX - drag.current.x));
              }}
              onPointerUp={event => {
                if (!drag.current) return;
                if (event.clientX !== drag.current.x) saveColumns(resizedColumns(drag.current.widths, index, event.clientX - drag.current.x));
                drag.current = null; setPreviewColumns(undefined);
              }}
              onLostPointerCapture={() => { drag.current = null; setPreviewColumns(undefined); }}
              onKeyDown={event => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                const row = event.currentTarget.closest("tr");
                if (!row) return;
                event.preventDefault();
                saveColumns(resizedColumns(Array.from(row.cells, cell => cell.getBoundingClientRect().width), index, event.key === "ArrowLeft" ? -8 : 8));
              }} />
          </th>)}</tr></thead>
          <tbody>
            {editorOpen && !draft.recordId && editorRow}
            {!editorOpen && !records.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">暂无记录</td></tr>}
            {records.map(record => {
              if (editorOpen && record.id === draft.recordId) return editorRow;
              const row = accountRecordAmounts(record);
              return <tr key={record.id} className="border-b border-border/60 last:border-0">
                <td className="overflow-hidden whitespace-nowrap px-2 py-3 text-xs tabular-nums" title={accountTime(record.at)}>{accountTime(record.at)}</td>
                <td className="overflow-hidden whitespace-nowrap px-2 py-3 tabular-nums" title={accountMoney(row.deposit)}>{row.deposit ? accountMoney(row.deposit) : "—"}</td>
                <td className="overflow-hidden whitespace-nowrap px-2 py-3 tabular-nums" title={accountMoney(row.withdrawal)}>{row.withdrawal ? accountMoney(row.withdrawal) : "—"}</td>
                <td className="whitespace-pre-wrap break-words px-2 py-3">{record.note || "—"}</td>
                <td className="px-2 py-3"><button type="button" className="whitespace-nowrap text-primary hover:underline disabled:opacity-50" disabled={busy || editorOpen || profitEditorOpen} onClick={() => edit(record)}>更正</button></td>
              </tr>;
            })}
          </tbody>
        </table></div>
      </form>
      {error && <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm text-danger">{error}<button type="button" disabled={busy} className="underline" onClick={reload}>刷新账户数据</button></div>}
      {notice && <p role="status" className="px-4 py-3 text-sm text-success">{notice}</p>}
    </section>
  </div>;
}

export function Accounts() {
  const [params, setParams] = useSearchParams();
  const currentMonth = accountInputTime().slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get("month") ?? "") ? params.get("month")! : currentMonth;
  const [state, setState] = useState<AccountsState | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void backend.accounts(controller.signal).then(setState).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "暂时无法读取账户。");
    });
    return () => controller.abort();
  }, [refresh]);
  const account = state?.accounts.find(item => item.id === params.get("account")) ?? state?.accounts[0];
  const reload = () => setRefresh(value => value + 1);
  return <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h1 className="text-xl font-semibold">个人账户</h1><p className="mt-1 text-sm text-muted-foreground">记录每月出入金和已实现净盈亏。</p></div>
      <label className="flex items-center gap-2 text-sm">月份<input type="month" aria-label="选择月份" value={month} max={currentMonth} className={control} onChange={e => {
        if (!e.target.value) return; const next = new URLSearchParams(params); next.set("month", e.target.value); setParams(next);
      }} /></label>
      <button type="button" className={button} onClick={reload}>刷新数据</button>
    </header>
    {error && <p role="alert" className="rounded-md border border-danger/40 p-3 text-sm text-danger">{error}</p>}
    {!state && !error && <p role="status" className="text-sm text-muted-foreground">正在读取账户…</p>}
    {state && <div role="group" aria-label="选择账户" className="grid gap-3 sm:grid-cols-2">
      {state.accounts.map(item => <button type="button" key={item.id} aria-pressed={account?.id === item.id}
        onClick={() => setParams({ account: item.id, month })} className="glass flex items-center justify-between gap-4 border border-border p-4 text-left aria-pressed:border-primary aria-pressed:bg-primary/5">
        <span className="font-medium">{item.name}<span className="ml-2 text-xs text-muted-foreground">{item.currency}</span></span>

      </button>)}
    </div>}
    {state && account && <AccountDetail key={account.id + month} account={account} month={month} revision={state.revision} onSaved={(nextState, recordedMonth) => {
      setState(nextState);
      if (recordedMonth && recordedMonth !== month) {
        const next = new URLSearchParams(params); next.set("month", recordedMonth); setParams(next);
      }
    }} reload={reload} />}
    <p className="text-xs text-muted-foreground">各账户独立核算，不同币种不直接合计。数据保存在当前实例，关闭或刷新页面后仍可读取。</p>
  </div>;
}
