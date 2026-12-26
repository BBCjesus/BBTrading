import { useMarketEnhancement } from "@/hooks/useMarketEnhancement";
import { isEnhancedSymbol } from "@/lib/marketAccess";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { request, type Item } from "@/components/MarketBoard";
import { PanelBottom } from "@/components/PanelBottom";
import { WatchSymbolSearch } from "@/components/WatchSymbolSearch";
import type { Decision } from "@/lib/decisionWorkspace";
import { bucketLabels, positionLedger, sideLabels, tradeLabels, type PositionTrade } from "@/lib/positionLedger";

const input = "rounded border border-border bg-background px-2 py-1 text-sm";
const button = input + " whitespace-nowrap hover:border-primary";
const rowButton = button + " !px-1.5 !text-xs";
const rationaleInput = input + " block w-full resize-y text-center [field-sizing:content]";
const fmt = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 10 });
const tone = (value: number) => value > 0 ? "text-danger" : value < 0 ? "text-success" : "text-muted-foreground";
const cell = "border border-border px-2 py-1 text-center align-middle";
type Draft = Omit<PositionTrade, "price" | "quantity"> & { price: string; quantity: string };

const planFields = [["takeProfit", "止盈"], ["stopLoss", "止损"], ["expectedPnl", "预计盈亏"]] as const;
const tradeLabelsByColumn = ["序号", "操作目的", "仓位类型", "方向", "成交价", "加减仓", "数量", "本次已实现盈亏", "浮动盈亏", ...planFields.map(([, label]) => label), "逻辑", "操作"];
const tradeWidths = [36, 80, 70, 52, 76, 60, 68, 108, 84, 60, 60, 76, 0, 88];
const summaryLabels = ["当前价格", "开仓均价", "仓位数量", "方向", "盈亏"];
const summaryWidths = [108, 108, 108, 90, 110];

function RowResize({ onResize }: { onResize: (height: number) => void }) {
  const drag = useRef<{ y: number; height: number; row: HTMLTableRowElement } | null>(null);
  return <button type="button" aria-label="调整行高" title="上下拖动调整行高"
    className="absolute -bottom-1 inset-x-0 z-10 h-2 cursor-row-resize touch-none hover:bg-primary/40 focus-visible:bg-primary/40"
    onPointerDown={event => {
      const row = event.currentTarget.closest("tr");
      if (!row || event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { y: event.clientY, height: row.getBoundingClientRect().height, row };
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (start) start.row.style.height = Math.max(26, start.height + event.clientY - start.y) + "px";
    }}
    onPointerUp={event => {
      const start = drag.current;
      if (!start) return;
      drag.current = null;
      if (event.clientY !== start.y) onResize(Math.max(26, start.height + event.clientY - start.y));
      else start.row.style.height = start.height + "px";
    }}
    onLostPointerCapture={() => {
      if (drag.current) drag.current.row.style.height = drag.current.height + "px";
      drag.current = null;
    }}
    onKeyDown={event => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      const row = event.currentTarget.closest("tr");
      if (!row) return;
      event.preventDefault();
      onResize(Math.max(26, row.getBoundingClientRect().height + (event.key === "ArrowUp" ? -8 : 8)));
    }} />;
}

function LedgerTable({ labels, defaults, saved, onResize, headerHeight, onHeaderResize, children }: {
  labels: string[]; defaults: number[]; saved?: number[]; onResize: (widths: number[]) => void;
  headerHeight?: number; onHeaderResize: (height: number) => void; children: ReactNode;
}) {
  const [preview, setPreview] = useState<number[]>();
  const drag = useRef<{ x: number; widths: number[] } | undefined>(undefined);
  const widths = preview ?? saved ?? defaults;
  const flexible = widths.includes(0);
  const logicIndex = labels.indexOf("逻辑");
  // Once resized, every column has a pixel width. The table grows or shrinks with the edited column.
  const width = widths.reduce((sum, value) => sum + (value || 80), 1);
  const tableStyle = { width: flexible ? "100%" : width, minWidth: width };
  const minColumnWidth = (index: number) => labels[index] === "序号" ? 36 : index === logicIndex ? 80 : 44;
  return <table className="table-fixed border-collapse text-sm" style={tableStyle}>
    <colgroup>{labels.map((label, index) => <col key={label} style={{ width: widths[index] || undefined }} />)}</colgroup>
    <thead className="text-xs text-muted-foreground"><tr style={{ height: headerHeight }}>{labels.map((label, index) =>
      <th key={label} scope="col" className={cell + " relative"}>
        {label}
        <button type="button" aria-label={`调整${label}列宽`} title="左右拖动调整列宽"
          className={`absolute -top-px bottom-1 z-20 w-2 cursor-col-resize touch-none hover:bg-primary/40 focus-visible:bg-primary/40 ${index === labels.length - 1 ? "right-0" : "-right-1"}`}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            const row = event.currentTarget.closest("tr");
            if (!row) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, widths: Array.from(row.cells, cell => cell.getBoundingClientRect().width) };
          }}
          onPointerMove={event => {
            const start = drag.current;
            if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            setPreview(start.widths.map((value, column) => column === index ? Math.max(minColumnWidth(index), value + event.clientX - start.x) : value));
          }}
          onPointerUp={event => {
            const start = drag.current;
            if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            if (event.clientX !== start.x) onResize(start.widths.map((value, column) => column === index ? Math.max(minColumnWidth(index), value + event.clientX - start.x) : value));
            drag.current = undefined;
            setPreview(undefined);
          }}
          onLostPointerCapture={() => { drag.current = undefined; setPreview(undefined); }}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const row = event.currentTarget.closest("tr");
            if (!row) return;
            const delta = event.key === "ArrowLeft" ? -8 : 8;
            onResize(Array.from(row.cells, (cell, column) => column === index
              ? Math.max(minColumnWidth(index), cell.getBoundingClientRect().width + delta) : cell.getBoundingClientRect().width));
          }} />
        <RowResize onResize={onHeaderResize} />
      </th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>;
}

export function PositionPlans({ decision, update }: { decision: Decision; update: (change: (decision: Decision) => Decision) => void }) {
  const enhanced = useMarketEnhancement();
  const quoteEnabled = enhanced || !isEnhancedSymbol(decision.positionMarket?.symbol ?? "");
  const frozen = decision.completedAt !== undefined;
  const trades = decision.positionTrades ?? [];
  const market = decision.positionMarket;
  const symbol = market?.symbol;
  const panel = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(decision.positionPlansHeight);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [quote, setQuote] = useState<{ symbol: string; price: number; change: number | null }>();
  const [draft, setDraft] = useState<Draft>();
  const form = useRef<HTMLFormElement>(null);
  const editingId = draft?.id;
  useEffect(() => {
    if (editingId) form.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [editingId]);
  const [error, setError] = useState("");
  const ledger = positionLedger(trades);
  const open = ledger.positions.filter(position => position.quantity > 0);
  const frozenQuote = decision.marketSnapshot?.positionQuote;
  const price = frozen ? symbol && frozenQuote?.symbol === symbol ? frozenQuote.price : undefined
    : quoteEnabled && symbol && quote?.symbol === symbol ? quote.price : undefined;
  const change = price === undefined ? null : frozen ? frozenQuote?.change ?? null : quote?.change ?? null;
  const floating = price === undefined && open.length ? undefined : open.reduce((sum, position) =>
    sum + ((price ?? 0) - position.average) * position.quantity * (position.side === "long" ? 1 : -1), 0);
  const totals = (["long", "short"] as const).flatMap(side => {
    const positions = open.filter(position => position.side === side);
    const quantity = positions.reduce((sum, position) => sum + position.quantity, 0);
    if (!quantity) return [];
    const average = positions.reduce((sum, position) => sum + position.average * (position.quantity / quantity), 0);
    return [{ side, quantity, average }];
  });
  const totalPnl = floating === undefined || ledger.error ? undefined : ledger.realized + floating;
  const resizeColumns = (table: "compactTrades" | "summary") => (widths: number[]) =>
    update(current => ({ ...current, positionLedgerWidths: { ...current.positionLedgerWidths, [table]: widths } }));
  const heights = decision.positionLedgerRowHeights;
  const resizeRow = (id: string) => (height: number) =>
    update(current => ({ ...current, positionLedgerRowHeights: { ...current.positionLedgerRowHeights, [id]: height } }));
  const savedTradeWidths = decision.positionLedgerWidths?.trades?.map((width, index) => index === 0 && width === 48 ? 36 : width);
  const previousTradeWidths = savedTradeWidths?.length === 10
    ? [...savedTradeWidths.slice(0, 7), savedTradeWidths[8]!, 100, savedTradeWidths[7]!, savedTradeWidths[9]!]
    : savedTradeWidths;
  const legacyTradeWidths = previousTradeWidths?.length === 11
    ? [...previousTradeWidths.slice(0, 9), 72, 72, 88, ...previousTradeWidths.slice(9)]
    : previousTradeWidths;
  const displayTradeWidths = decision.positionLedgerWidths?.compactTrades ?? legacyTradeWidths?.map((width, index) => {
    if (index !== 12) return Math.max(index === 0 ? 36 : 44, Math.round(width * 0.9));
    if (!width) return 0;
    return width + legacyTradeWidths.reduce((extra, value, column) =>
      column === 12 ? extra : extra + Math.max(0, value - Math.max(column === 0 ? 36 : 44, Math.round(value * 0.9))), 0);
  });
  const savedSummaryWidths = decision.positionLedgerWidths?.summary;
  const displaySummaryWidths = savedSummaryWidths?.length === 4 ? [summaryWidths[0]!, ...savedSummaryWidths] : savedSummaryWidths;

  useEffect(() => {
    if (!symbol || frozen || !quoteEnabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      if (!document.hidden) {
        try {
          const data = await request<{ items: Item[] }>({ mode: "watch", symbols: JSON.stringify([symbol]) }, controller.signal);
          const item = data.items.find(item => item.key === symbol);
          if (!controller.signal.aborted) setQuote(item?.price != null && Number.isFinite(item.price)
            ? { symbol: item.key, price: item.price, change: item.change_pct } : undefined);
        } catch {
          if (!controller.signal.aborted) setQuote(undefined);
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(load, 30_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [symbol, frozen, quoteEnabled]);

  function edit(change: Partial<Draft>) {
    setDraft(current => current && { ...current, ...change });
    setError("");
  }

  function changeKind(kind: Draft["kind"]) {
    if (!draft) return;
    edit({ kind, bucket: kind !== "close" && draft.bucket === "all" ? "core" : draft.bucket,
      action: kind === "initial" ? "+" : kind === "build" ? draft.action : "-" });
  }

  function save() {
    if (!draft) return;
    const trade: PositionTrade = { ...draft, price: Number(draft.price), quantity: draft.kind === "close" ? 0 : Number(draft.quantity) };
    const next = trades.some(item => item.id === trade.id)
      ? trades.map(item => item.id === trade.id ? trade : item) : [...trades, trade];
    const { error } = positionLedger(next);
    if (error) { setError(error); return; }
    update(current => ({ ...current, positionLedgerVersion: 2, positionTrades: next }));
    setDraft(undefined);
  }

  function remove(trade: PositionTrade) {
    const next = trades.filter(item => item.id !== trade.id);
    const { error } = positionLedger(next);
    if (error) { setError("删除后会导致记录不一致。" + error); return; }
    if (!window.confirm(`删除这笔${tradeLabels[trade.kind]}记录？`)) return;
    update(current => ({ ...current, positionTrades: next }));
    if (draft?.id === trade.id) setDraft(undefined);
    setError("");
  }

  function renderTrade(trade: PositionTrade, index: number) {
    const result = ledger.results.get(trade.id);
    const common = [bucketLabels[trade.bucket], trade.bucket === "all" ? "—" : sideLabels[trade.side], fmt(trade.price)];
    const quantity = result ? fmt(result.quantity) : "—";
    const isReduction = trade.kind === "close" || trade.action === "-";
    const lot = ledger.error ? undefined : ledger.lots.get(trade.id);
    const lotPnl = lot && (lot.remaining === 0 || price !== undefined)
      ? ((price ?? lot.price) - lot.price) * lot.remaining * (lot.side === "long" ? 1 : -1) : undefined;
    const values: ReactNode[] = [index + 1, tradeLabels[trade.kind], ...common, isReduction ? "−" : "+",
      quantity, result ? fmt(result.realized) : "—", lotPnl === undefined ? "—" : fmt(lotPnl),
      ...planFields.map(([key]) => trade[key])];
    const active = draft?.id === trade.id ? draft : undefined;
    if (active) {
      const field = input + " !px-0.5 w-full min-w-0 text-center";
      values[1] = <select aria-label="操作目的" className={field} value={active.kind}
        onChange={event => changeKind(event.target.value as Draft["kind"])}>
        {Object.entries(tradeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>;
      values[2] = <select aria-label="仓位类型" className={field} value={active.bucket}
        onChange={event => edit({ bucket: event.target.value as Draft["bucket"] })}>
        {Object.entries(bucketLabels).filter(([key]) => key !== "all" || active.kind === "close")
          .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>;
      values[3] = active.bucket === "all" ? "—" : <select aria-label="方向" className={field} value={active.side}
        onChange={event => edit({ side: event.target.value as Draft["side"] })}>
        {Object.entries(sideLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>;
      values[4] = <input aria-label="成交价" className={field} type="number" step="any" value={active.price}
        onChange={event => edit({ price: event.target.value })} />;
      values[5] = <select aria-label="加减仓" className={field} value={active.action} disabled={active.kind !== "build"}
        onChange={event => edit({ action: event.target.value as Draft["action"] })}>
        <option value="+">+</option><option value="-">−</option>
      </select>;
      values[6] = active.kind === "close" ? quantity : <input aria-label="数量" className={field} type="number" step="any"
        value={active.quantity} onChange={event => edit({ quantity: event.target.value })} />;
      planFields.forEach(([key, label], index) => {
        values[9 + index] = <input aria-label={label} className={field} type="text" inputMode="decimal"
          value={active[key] ?? ""} onChange={event => edit({ [key]: event.target.value })} />;
      });
    }
    return <tr key={trade.id} style={{ height: heights?.[trade.id] }}>
      {values.map((value, column) => <td key={column} className={cell + " relative whitespace-pre-wrap break-words " +
        (column === 8 ? tone(lotPnl ?? 0) : "")}>
        {value}<RowResize onResize={resizeRow(trade.id)} />
      </td>)}
      <td className={cell + " relative"}>
        {draft?.id === trade.id
          ? <textarea key="draft" aria-label={`第 ${index + 1} 笔逻辑`} rows={1} className={rationaleInput}
              value={draft.rationale} onChange={event => edit({ rationale: event.target.value })} />
          : <textarea key={trade.rationale} aria-label={`第 ${index + 1} 笔逻辑`} rows={1}
              className={rationaleInput} defaultValue={trade.rationale}
              onBlur={event => {
                const rationale = event.currentTarget.value;
                if (rationale === trade.rationale) return;
                update(current => ({ ...current, positionTrades: current.positionTrades?.map(item =>
                  item.id === trade.id ? { ...item, rationale } : item) }));
              }} />}
        <RowResize onResize={resizeRow(trade.id)} />
      </td>
      <td className={cell + " relative px-1"}><div className="flex flex-wrap justify-center gap-1">
        {frozen ? null : active ? <>
          <button type="button" className={rowButton + " text-primary"} onClick={save}>保存</button>
          <button type="button" className={rowButton} onClick={() => { setDraft(undefined); setError(""); }}>取消</button>
        </> : <><button type="button" className={rowButton} onClick={() => {
          setError("");
          setDraft({ ...trade, price: String(trade.price), quantity: String(trade.quantity) });
        }}>编辑</button>
        <button type="button" className={rowButton + " text-destructive"} onClick={() => remove(trade)}>删除</button></>}
      </div><RowResize onResize={resizeRow(trade.id)} /></td>
    </tr>;
  }

  return <div>
    <section ref={panel} aria-label="持仓信息" style={{ height }} className="flex min-h-[7rem] min-w-0 flex-col rounded border border-border bg-card/30">
      <header className="px-3 py-2"><h2 className="text-sm font-semibold">持仓信息</h2></header>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 pb-2">
        <span className="text-sm tabular-nums" title={market && price === undefined ? frozen ? "完成时未留存报价" : "暂未取得报价" : undefined}>现价 {price === undefined ? "—" : fmt(price)}</span>
        <span className={`text-sm tabular-nums ${tone(change ?? 0)}`}>涨跌幅 {change === null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(2)}%`}</span>
        {market && (trades.length || frozen) ? <span className="text-xs text-muted-foreground">{market.name} · {market.symbol.replace("binance:", "")}</span>
          : !frozen && <button type="button" className={button} aria-expanded={picker} onClick={() => { setPicker(!picker); setQuery(""); }}>{market ? `切换行情 · ${market.name}` : "选择行情"}</button>}
        {frozen && <span className="text-xs text-muted-foreground">{decision.marketSnapshot ? "完成时报价" : "完成时未留存报价"}</span>}
        {!frozen && <button type="button" className={button} onClick={() => {
          setError("");
          setDraft({ id: crypto.randomUUID(), kind: open.length ? "build" : "initial", bucket: "core", side: "long", action: "+", price: "", quantity: "", rationale: "" });
        }}>新增操作</button>}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {!quoteEnabled && !frozen && <p role="status" className="text-xs text-muted-foreground">增强行情已关闭，自动报价暂停；已有交易记录和已实现盈亏计算保留。</p>}
        {picker && !frozen && !(market && trades.length) && <div className="space-y-2 rounded border border-border p-2">
          <div className="flex flex-wrap gap-2">{decision.markets?.filter(item=>enhanced||!isEnhancedSymbol(item.symbol)).map(item => <button key={item.symbol} type="button" className={button}
            onClick={() => { if (item.symbol !== symbol) setQuote(undefined); update(current => ({ ...current, positionMarket: { symbol: item.symbol, name: item.name } })); setPicker(false); }}>{item.name} · {item.symbol.replace("binance:", "")}</button>)}</div>
          <WatchSymbolSearch label="搜索持仓行情" value={query} picked={null} onChange={setQuery} onPick={item => {
            if (item.symbol !== symbol) setQuote(undefined);
            update(current => ({ ...current, positionMarket: { symbol: item.symbol, name: item.name } }));
            setPicker(false);
          }} />
        </div>}
        {!frozen && draft && !trades.some(trade => trade.id === draft.id) && <form ref={form} className="sticky left-0 flex flex-wrap items-end gap-2 rounded border border-border p-2 text-xs" onSubmit={event => { event.preventDefault(); save(); }}>
          <label className="grid gap-1">操作目的<select className={input} value={draft.kind} onChange={event => {
            const kind = event.target.value as Draft["kind"];
            edit({ kind, bucket: kind !== "close" && draft.bucket === "all" ? "core" : draft.bucket,
              action: kind === "initial" ? "+" : kind === "build" ? draft.action : "-" });
          }}>{Object.entries(tradeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="grid gap-1">仓位类型<select className={input} value={draft.bucket}
            onChange={event => edit({ bucket: event.target.value as Draft["bucket"] })}>
            {Object.entries(bucketLabels).filter(([key]) => key !== "all" || draft.kind === "close").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {draft.bucket !== "all" && <label className="grid gap-1">方向<select className={input} value={draft.side}
            onChange={event => edit({ side: event.target.value as Draft["side"] })}>
            {Object.entries(sideLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>}
          <label className="grid gap-1">{draft.kind === "close" ? "清仓价" : "成交价"}<input className={input + " w-28"} type="number" step="any" required value={draft.price}
            onChange={event => edit({ price: event.target.value })} /></label>
          {draft.kind !== "close" && <>
            <label className="grid gap-1">加减仓<select className={input} value={draft.action} disabled={draft.kind !== "build"}
              onChange={event => edit({ action: event.target.value as Draft["action"] })}>
              <option value="+">+</option><option value="-">−</option>
            </select></label>
            <label className="grid gap-1">成交数量<input className={input + " w-28"} type="number" step="any" required value={draft.quantity}
              onChange={event => edit({ quantity: event.target.value })} /></label>
          </>}
          {planFields.map(([key, label]) => <label key={key} className="grid gap-1">{label}
            <input className={input + " w-24"} inputMode="decimal" value={draft[key] ?? ""}
              onChange={event => edit({ [key]: event.target.value })} />
          </label>)}
          <label className="grid min-w-40 flex-1 gap-1">逻辑<textarea className={input + " resize-y"} rows={1} value={draft.rationale}
            onChange={event => edit({ rationale: event.target.value })} /></label>
          <button className={button + " text-primary"}>保存</button>
          <button type="button" className={button} onClick={() => { setDraft(undefined); setError(""); }}>取消</button>
        </form>}
        {(error || ledger.error) && <p role="alert" className="text-sm text-destructive">{error || ledger.error}</p>}
        <div className="overflow-x-auto pb-1">
          <LedgerTable labels={tradeLabelsByColumn} defaults={tradeWidths} saved={displayTradeWidths} onResize={resizeColumns("compactTrades")}
            headerHeight={heights?.tradeHeader} onHeaderResize={resizeRow("tradeHeader")}>
            {trades.map(renderTrade)}
            {!trades.length && <tr><td colSpan={tradeLabelsByColumn.length} className="px-2 py-2 text-xs text-muted-foreground">暂无操作记录</td></tr>}
          </LedgerTable>
        </div>
        <section className="border-t border-border pt-2">
          <h3 className="mb-1 text-sm font-medium">合计</h3>
          <LedgerTable labels={summaryLabels} defaults={summaryWidths} saved={displaySummaryWidths} onResize={resizeColumns("summary")}
            headerHeight={heights?.summaryHeader} onHeaderResize={resizeRow("summaryHeader")}>
            <tr className="tabular-nums" style={{ height: heights?.summary }}>
              <td className={cell + " relative break-words"} title={market && price === undefined ? "暂未取得报价" : undefined}>{price === undefined ? "—" : fmt(price)}<RowResize onResize={resizeRow("summary")} /></td>
              <td className={cell + " relative break-words"}>{ledger.error ? "—" : totals.map(({ average }) => fmt(average)).join(" / ") || "—"}<RowResize onResize={resizeRow("summary")} /></td>
              <td className={cell + " relative break-words"}>{ledger.error ? "—" : totals.map(({ quantity }) => fmt(quantity)).join(" / ") || "0"}<RowResize onResize={resizeRow("summary")} /></td>
              <td className={cell + " relative"}>{ledger.error ? "—" : totals.map(({ side }) => sideLabels[side]).join(" / ") || "—"}<RowResize onResize={resizeRow("summary")} /></td>
              <td className={cell + " relative break-words " + tone(totalPnl ?? 0)} title="已实现盈亏加浮动盈亏，未计手续费和合约乘数">
                {totalPnl === undefined ? "—" : fmt(totalPnl)}
                <RowResize onResize={resizeRow("summary")} />
              </td>
            </tr>
          </LedgerTable>
        </section>
      </div>
    </section>
    <PanelBottom panel={panel} label="调整持仓信息高度" onChange={setHeight}
      onCommit={positionPlansHeight => update(current => ({ ...current, positionPlansHeight }))} />
  </div>;
}
