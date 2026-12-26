import { useMarketEnhancement } from "@/hooks/useMarketEnhancement";
import { isEnhancedSymbol } from "@/lib/marketAccess";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { PlotCoordinates } from "@/components/ui/EChart";
import type { CustomSeriesOption } from "echarts/charts";
import { PanelBottom } from "@/components/PanelBottom";
import { usePalette } from "@/components/ui/chartPalette";
import { request, type Item, type Plot } from "@/components/MarketBoard";
import { WatchSymbolSearch, type WatchCandidate } from "@/components/WatchSymbolSearch";
import { marketChartOption, type ChartZoom } from "@/lib/marketChart";
import type { Decision, DecisionMarket, MarketAnchor, MarketDrawing } from "@/lib/decisionWorkspace";

const Chart = lazy(async () => ({ default: (await import("@/components/ui/EChart")).EChart }));
const button = "rounded border border-border px-2 py-1 text-xs hover:border-primary aria-pressed:border-primary aria-pressed:text-primary disabled:opacity-50";
const periods = [["intraday", "分时"], ["m15", "15分"], ["h1", "1小时"], ["h4", "4小时"], ["day", "日K"], ["five", "5日"], ["week", "周K"], ["month", "月K"]];
const tools = { text: "文本", line: "直线", ray: "射线", fib: "斐波那契回撤", select: "区域选择" };
const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const colors = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#0ea5e9", "#a855f7"];
const defaultFontSize = 13;
const clampFontSize = (size: number) => Math.max(8, Math.min(96, Math.round(size)));
const noDrawings: MarketDrawing[] = [];
const priceLabel = (price: number) => price.toLocaleString("zh-CN", { maximumFractionDigits: 6 });

function drawingSeries(bars: Plot["bars"], drawings: MarketDrawing[], first: MarketAnchor | null, color: string, drawingActive: boolean, selectedId?: string, groupIds: readonly string[] = [], shift: [number, number] = [0, 0]): CustomSeriesOption {
  const indexes = new Map(bars.map((bar, index) => [bar[0], index]));
  return {
    type: "custom", coordinateSystem: "cartesian2d", silent: drawingActive, clip: true, z: 10,
    dimensions: ["drawing"], encode: { x: -1, y: -1, tooltip: -1 }, tooltip: { show: false },
    data: Array.from({ length: drawings.length + Number(Boolean(first)) }, (_, index) => index),
    renderItem(params, api) {
      function point(anchor: MarketAnchor, move = false) {
        const index = indexes.get(anchor.time);
        if (index === undefined) return undefined;
        const [center, y] = api.coord([index, anchor.price]);
        const step = anchor.offset ? api.coord([index + 1, anchor.price])[0]! - center! : 0;
        const x = center! + (anchor.offset ?? 0) * step;
        return Number.isFinite(x) && Number.isFinite(y) ? { x: x! + (move ? shift[0] : 0), y: y! + (move ? shift[1] : 0) } : undefined;
      }
      const drawing = drawings[params.dataIndex];
      if (!drawing) {
        const position = first && point(first);
        if (!position) return;
        return { type: "circle", silent: true, shape: { cx: position.x, cy: position.y, r: 4 }, style: { fill: color } };
      }
      const selected = drawing.id === selectedId;
      const name = "market-drawing:" + drawing.id;
      if (drawing.kind === "text") {
        const position = point(drawing.anchor, groupIds.includes(drawing.id));
        if (!position) return;
        const fontSize = drawing.fontSize ?? defaultFontSize;
        return { type: "text", name: "market-text:" + drawing.id, z2: 20, x: position.x, y: position.y,
          style: { text: drawing.text, fill: drawing.color || color, font: `${selected ? "bold " : ""}${fontSize}px sans-serif`, lineHeight: Math.ceil(fontSize * 1.3) } };
      }
      const move = groupIds.includes(drawing.id);
      const start = point(drawing.start, move), end = point(drawing.end, move);
      if (!start || !end) return;
      const trend = { type: "line" as const, name, shape: { x1: start.x, y1: start.y, x2: end.x, y2: end.y },
        style: { stroke: selected && drawing.kind !== "fib" ? "#f97316" : color, lineWidth: selected ? 2.5 : 1.5, lineDash: drawing.kind === "fib" ? [5, 4] : undefined } };
      const handles = (selected ? ([["start", start], ["end", end]] as const).map(([part, point]) => ({
          type: "circle" as const, name: `market-endpoint:${part}:${drawing.id}`, x: point.x, y: point.y, z2: 10,
          shape: { cx: 0, cy: 0, r: 6 },
          style: { fill: color, stroke: "#f97316", lineWidth: 2 },
        })) : []);
      let tip = end;
      if (drawing.kind === "ray") {
        const grid = params.coordSys;
        if (grid.type !== "cartesian2d" || !("x" in grid) || !("y" in grid) || !("width" in grid) || !("height" in grid)) return;
        const { x, y, width, height } = grid as { x: number; y: number; width: number; height: number };
        const dx = end.x - start.x, dy = end.y - start.y;
        const horizontal = dx === 0 ? Infinity : ((dx > 0 ? x + width : x) - start.x) / dx;
        const vertical = dy === 0 ? Infinity : ((dy > 0 ? y + height : y) - start.y) / dy;
        const extent = Math.min(horizontal, vertical);
        if (!Number.isFinite(extent) || extent <= 0) return;
        tip = { x: start.x + dx * extent, y: start.y + dy * extent };
      }
      if (drawing.kind !== "fib") {
        const shape = { x1: 0, y1: 0, x2: tip.x - start.x, y2: tip.y - start.y };
        return { type: "group", children: [
          { type: "group", name: "market-line:" + drawing.id, x: start.x, y: start.y, children: [
            { ...trend, name: "market-drawing:" + drawing.id, shape, z2: 4 },
            { ...trend, name: "market-line-hit:" + drawing.id, shape, z2: 4,
              style: { stroke: "rgba(0,0,0,0.001)", lineWidth: 18 } },
          ] },
          ...handles,
        ] };
      }
      const left = Math.min(start.x, end.x);
      const right = Math.max(start.x, end.x);
      return { type: "group", name, children: [
        ...levels.flatMap((level, index) => {
          const y = end.y + (start.y - end.y) * level;
          const previous = end.y + (start.y - end.y) * (levels[index - 1] ?? level);
          const price = drawing.end.price + (drawing.start.price - drawing.end.price) * level;
          const stroke = colors[index]!;
          return [
            { type: "rect" as const, silent: true, z2: -1, shape: { x: left, y: Math.min(y, previous), width: right - left, height: Math.abs(y - previous) }, style: { fill: stroke, opacity: 0.12 } },
            { type: "line" as const, silent: true, shape: { x1: left, y1: y, x2: right, y2: y }, style: { stroke, lineWidth: selected ? 2 : 1 } },
            { type: "text" as const, silent: true, style: { x: left + 4, y: y - 2, text: `${level} (${priceLabel(price)})`, fill: stroke, font: "11px sans-serif", verticalAlign: "bottom" as const } },
          ];
        }),
        trend,
        ...handles,
      ] };
    },
  };
}

function MarketChart({ market, period, update, snapshot }: {
  market: DecisionMarket; period: string; update: (change: (market: DecisionMarket) => DecisionMarket) => void;
  snapshot?: Plot;
}) {
  const palette = usePalette();
  const chartPalette = palette;
  const enhanced = useMarketEnhancement();
  const [plot, setPlot] = useState<Plot | undefined>(snapshot);
  const [zoom, setZoom] = useState<ChartZoom | null>(null);
  const [tool, setTool] = useState<MarketDrawing["kind"] | "select">();
  const [first, setFirst] = useState<MarketAnchor | null>(null);
  const [height, setHeight] = useState(market.chartHeight ?? 365);
  const chartRegion = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [selectionBox, setSelectionBox] = useState<{ x1: number; y1: number; x2: number; y2: number }>();
  const [groupShift, setGroupShift] = useState<[number, number]>([0, 0]);
  const selectionDrag = useRef<{ pointer: number; mode: "box" | "move"; x: number; y: number; box?: { x1: number; y1: number; x2: number; y2: number } } | null>(null);
  useEffect(() => { setGroupIds([]); setSelectionBox(undefined); setGroupShift([0, 0]); }, [period, market.symbol]);
  const coordinates = useRef<PlotCoordinates>(null);
  const [editor, setEditor] = useState<{ id?: string; text: string; point: [number, number]; fontSize: number; color: string }>();
  const resizeText = useRef<{ pointer: number; x: number; y: number; fontSize: number } | null>(null);
  const textDrag = useRef<{ pointer: number; x: number; y: number; point: [number, number] } | null>(null);
  const [hover, setHover] = useState<number>();
  const drawings = market.drawings?.[period] ?? noDrawings;
  const selected = drawings.find(item => item.id === selectedId);
  const displayedDrawings = useMemo(() => editor?.id ? drawings.filter(item => item.id !== editor.id) : drawings, [drawings, editor?.id]);

  useEffect(() => {
    if (snapshot) { setPlot(snapshot); return; }
    if (!enhanced && isEnhancedSymbol(market.symbol)) { setPlot({bars: [], error: "增强行情已关闭，历史标注保留；可在行情页管理标的中开启。"}); return; }
    const ctl = new AbortController();
    request<Plot>({ mode: "chart", symbol: market.symbol, period }, ctl.signal)
      .then(data => { if (!ctl.signal.aborted) setPlot(data); })
      .catch(() => { if (!ctl.signal.aborted) setPlot({ bars: [], error: "行情加载失败，请重试。" }); });
    return () => ctl.abort();
  }, [market.symbol, period, snapshot, enhanced]);

  const movingAverages = market.movingAverages ?? [5, 10, 20];
  const option = useMemo(() => {
    const bars = plot?.bars ?? [];
    const base = marketChartOption(bars, period, movingAverages, chartPalette, plot?.session_dates, zoom,
      period === "intraday" && plot?.interval_minutes === 1 ? { previousClose: plot.previous_close } : undefined);
    return {
      ...base,
      grid: [{ left: 54, right: 112, top: 35, bottom: 112 }, { left: 54, right: 112, bottom: 47, height: 48 }],
      yAxis: base.yAxis.slice(0, 2).map(axis => ({ ...axis, name: "" })),
      dataZoom: base.dataZoom.map(zoom => zoom.type === "slider" ? { ...zoom, left: 54, right: 112 } : zoom),
      series: [...base.series, drawingSeries(bars, displayedDrawings, first, palette.strong, Boolean(tool), selectedId, groupIds, groupShift),
        { name: "当前价格", type: "line", data: bars.map(() => null), markLine: { symbol: ["none", "roundRect"], symbolSize: [0, [58, 25]], silent: true, lineStyle: { color: palette.text, type: "dashed", opacity: .5 }, label: { show: true, position: "end", distance: 5, color: palette.strong, backgroundColor: palette.tooltipBg, borderColor: palette.strong, borderWidth: 1, borderRadius: 5, padding: [4, 7], formatter: () => { const last = bars.at(-1)?.[2]; return typeof last === "number" ? priceLabel(last) : ""; } }, data: bars.length && typeof bars.at(-1)?.[2] === "number" ? [{ yAxis: bars.at(-1)![2]! }] : [] } }],
    };
  }, [plot, period, chartPalette, palette.strong, palette.text, palette.tooltipBg, zoom, displayedDrawings, first, tool, selectedId, groupIds, groupShift, movingAverages]);

  function changeDrawings(change: (items: MarketDrawing[]) => MarketDrawing[]) {
    update(current => ({
      ...current, drawings: { ...current.drawings, [period]: change(current.drawings?.[period] ?? []) },
    }));
  }

  function cancel() { setTool(undefined); setFirst(null); setEditor(undefined); setGroupIds([]); setSelectionBox(undefined); setGroupShift([0, 0]); }
  function place(index: number, price: number) {
    const time = plot?.bars[index]?.[0];
    if (!tool || tool === "text" || tool === "select" || typeof time !== "number") return;
    const point = { time, price };
    if (!first) { setFirst(point); return; }
    if (first.time === point.time && (tool === "fib" || first.price === point.price)) return;
    const drawing: MarketDrawing = { id: crypto.randomUUID(), kind: tool, start: first, end: point };
    changeDrawings(items => [...items, drawing]);
    cancel();
  }
  function moveDrawing(id: string, part: "text" | "start" | "end" | "line", [index, price, offset]: [number, number, number]) {
    const bars = plot?.bars ?? [];
    if (!bars.length) return false;
    // The chart leaves room to the right of the latest candle. Keep drawings there
    // anchored to the nearest available candle and preserve the extra x distance as offset.
    const anchorIndex = Math.max(0, Math.min(index, bars.length - 1));
    const anchorOffset = offset + index - anchorIndex;
    const time = bars[anchorIndex]?.[0];
    if (typeof time !== "number") return false;
    const anchor = { time, price, offset: anchorOffset };
    const drawing = drawings.find(item => item.id === id);
    if (part === "line" && (drawing?.kind === "line" || drawing?.kind === "ray")) {
      const startIndex = bars.findIndex(bar => bar[0] === drawing.start.time);
      const endIndex = bars.findIndex(bar => bar[0] === drawing.end.time);
      const endPosition = endIndex + anchorIndex - startIndex + anchorOffset + (drawing.end.offset ?? 0) - (drawing.start.offset ?? 0);
      const nextIndex = Math.round(endPosition);
      const endTime = bars[nextIndex]?.[0];
      if (startIndex < 0 || endIndex < 0 || typeof endTime !== "number") return false;
      const end = { time: endTime, price: drawing.end.price + price - drawing.start.price, offset: endPosition - nextIndex };
      changeDrawings(items => items.map(item => item.id === id ? { ...drawing, start: anchor, end } : item));
      return true;
    }
    changeDrawings(items => items.map(item => {
      if (item.id !== id) return item;
      if (part === "text" && item.kind === "text") return { ...item, anchor };
      if ((part === "start" || part === "end") && item.kind !== "text") return { ...item, [part]: anchor };
      return item;
    }));
    return true;
  }
  function openText(drawing?: Extract<MarketDrawing, { kind: "text" }>) {
    const index = drawing && plot?.bars.findIndex(bar => bar[0] === drawing.anchor.time);
    const point = drawing && index !== undefined && index >= 0
      ? coordinates.current?.toPixel([index, drawing.anchor.price, drawing.anchor.offset ?? 0]) : undefined;
    setFirst(null);
    setSelectedId(undefined);
    setTool("text");
    setEditor({ id: drawing?.id, text: drawing?.text ?? "", point: point ?? [66, 48],
      fontSize: drawing?.fontSize ?? defaultFontSize, color: drawing?.color ?? "" });
  }
  function saveText() {
    if (!editor?.text.trim()) return;
    const position = coordinates.current?.toData(editor.point);
    const time = position && plot?.bars[position[0]]?.[0];
    if (!position || typeof time !== "number") return;
    const drawing: MarketDrawing = { id: editor.id ?? crypto.randomUUID(), kind: "text", anchor: { time, price: position[1], offset: position[2] }, text: editor.text.trim(), fontSize: editor.fontSize, color: editor.color || undefined };
    changeDrawings(items => editor.id ? items.map(item => item.id === editor.id ? drawing : item) : [...items, drawing]);
    cancel();
  }

  function selectDrawing(id: string | undefined, edit: boolean) {
    const drawing = drawings.find(item => item.id === id);
    if (edit && drawing?.kind === "text") { openText(drawing); return; }
    setSelectedId(drawing?.id);
    if (drawing) chartRegion.current?.focus({ preventScroll: true });
  }

  function anchorPixel(anchor: MarketAnchor) {
    const index = plot?.bars.findIndex(bar => bar[0] === anchor.time) ?? -1;
    return index < 0 ? undefined : coordinates.current?.toPixel([index, anchor.price, anchor.offset ?? 0]);
  }

  function selectedInBox(box: { x1: number; y1: number; x2: number; y2: number }) {
    const left = Math.min(box.x1, box.x2), right = Math.max(box.x1, box.x2);
    const top = Math.min(box.y1, box.y2), bottom = Math.max(box.y1, box.y2);
    return drawings.filter(item => {
      const points = item.kind === "text" ? [anchorPixel(item.anchor)] : [anchorPixel(item.start), anchorPixel(item.end)];
      const visible = points.filter((point): point is [number, number] => Boolean(point));
      if (!visible.length) return false;
      const xs = visible.map(point => point[0]), ys = visible.map(point => point[1]);
      return Math.min(...xs) <= right && Math.max(...xs) >= left && Math.min(...ys) <= bottom && Math.max(...ys) >= top;
    }).map(item => item.id);
  }

  function moveGroup(dx: number, dy: number) {
    if (!dx && !dy) return false;
    const moved = new Map<string, MarketDrawing>();
    function moveAnchor(anchor: MarketAnchor) {
      const pixel = anchorPixel(anchor);
      const next = pixel && coordinates.current?.toData([pixel[0] + dx, pixel[1] + dy]);
      const time = next && plot?.bars[next[0]]?.[0];
      return typeof time === "number" && next ? { time, price: next[1], offset: next[2] } : undefined;
    }
    for (const item of drawings) {
      if (!groupIds.includes(item.id)) continue;
      if (item.kind === "text") {
        const anchor = moveAnchor(item.anchor);
        if (!anchor) return false;
        moved.set(item.id, { ...item, anchor });
      } else {
        const start = moveAnchor(item.start), end = moveAnchor(item.end);
        if (!start || !end) return false;
        moved.set(item.id, { ...item, start, end });
      }
    }
    if (!moved.size) return false;
    changeDrawings(items => items.map(item => moved.get(item.id) ?? item));
    return true;
  }

  if (!plot) return <p role="status" className="p-4 text-sm text-muted-foreground">正在读取行情…</p>;
  if (plot.bars.length < 2) return <p role="status" className="p-4 text-sm text-muted-foreground">{plot.error || "该周期暂无可绘制的行情，请尝试切换周期。"}</p>;
  const bar = plot.bars[hover ?? plot.bars.length - 1];
  return <div className="space-y-2" onKeyDown={event => {
    if (event.key === "Escape") { cancel(); setSelectedId(undefined); }
    if (event.key === "Delete" && tool === "select" && groupIds.length) {
      event.preventDefault();
      changeDrawings(items => items.filter(item => !groupIds.includes(item.id)));
      setGroupIds([]); setSelectionBox(undefined);
    }
    if (event.key === "Delete" && selected && !editor && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault();
      changeDrawings(items => items.filter(item => item.id !== selected.id));
      setSelectedId(undefined);
    }
  }}>
    <div className="flex flex-wrap items-center gap-1">
      {(Object.keys(tools) as (keyof typeof tools)[]).map(kind => <button key={kind} type="button" className={button} aria-pressed={tool === kind}
        onClick={() => {
          if (tool === kind) cancel();
          else if (kind === "text") openText();
          else { cancel(); setSelectedId(undefined); setTool(kind); }
        }}>{tools[kind]}</button>)}
      {tool && <button type="button" className={button} onClick={cancel}>取消绘制</button>}
      {!tool && selected && <span className="text-xs text-muted-foreground">按 Delete 删除{selected.kind === "text" ? " · 双击编辑" : selected.kind === "fib" ? " · 拖动白虚线两端调整范围" : " · 拖动线身或端点"}</span>}
      {tool && tool !== "text" && <span role="status" className="text-xs text-muted-foreground">{tool === "select" ? "框选标注，拖动选框一起移动；Delete 删除" : first ? "点选第二个位置" : "点选起点"}</span>}
    </div>
    {!(["intraday", "five"].includes(period)) && <div className="flex flex-wrap items-center gap-1" aria-label="均线显示">
      {[5, 10, 20].map((n, index) => <button key={n} type="button" className={button} aria-pressed={movingAverages.includes(n)}
        style={{ color: ["#eab308", "#e879f9", "#38bdf8"][index], opacity: movingAverages.includes(n) ? 1 : .55 }}
        onClick={() => update(current => ({ ...current, movingAverages: movingAverages.includes(n) ? movingAverages.filter(value => value !== n) : [...movingAverages, n].sort((a, b) => a - b) }))}>MA{n}</button>)}
    </div>}
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {plot.source && <span className="text-xs text-muted-foreground">{plot.source}</span>}
      {plot.coverage_note && <span className="text-xs text-muted-foreground">{plot.coverage_note}</span>}
      <aside aria-label="K线固定信息卡" className="ml-auto max-w-full rounded border border-border bg-muted/30 px-2 py-1 text-[11px]">
        <dl className="flex flex-wrap justify-end gap-x-3 gap-y-0.5 font-mono tabular-nums">
          <div className="flex items-baseline gap-1"><dt className="text-muted-foreground">时间</dt><dd className="whitespace-nowrap">{bar ? new Date(Number(bar[0]) * 1000).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "—"}</dd></div>
          {([ ["开", 1], ["高", 4], ["低", 3], ["收", 2], ["成交量", 5] ] as const).map(([label, column]) => {
            const value = bar?.[column] ?? null;
            const display = column === 5 && value !== null && Math.abs(value) >= 1e8 ? `${(value / 1e8).toFixed(2)}亿` : column === 5 && value !== null && Math.abs(value) >= 1e4 ? `${(value / 1e4).toFixed(2)}万` : value == null ? "—" : priceLabel(value);
            const change = column === 2 || column === 5
              ? Number(bar?.[2]) - Number(bar?.[1])
              : Number(value) - Number(bar?.[2]);
            const tone = change > 0 ? "text-danger" : change < 0 ? "text-success" : "text-muted-foreground";
            return <div key={label} className="flex items-baseline gap-1"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className={`font-medium ${tone}`}>{column === 2 && bar?.[1] ? `${(((Number(value) / Number(bar[1])) - 1) * 100) > 0 ? "+" : ""}${((Number(value) / Number(bar[1]) - 1) * 100).toFixed(2)}%　` : ""}{display}</dd></div>;
          })}
        </dl>
      </aside>
    </div>
    <div ref={chartRegion} tabIndex={0} style={{ minHeight: 250 }} aria-label="行情绘图区" className={tool && tool !== "text" ? "relative cursor-crosshair outline-none" : "relative outline-none"}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">正在打开图表…</p>}>
        <Chart option={option} height={height} coordinates={coordinates} onDrawingSelect={tool ? undefined : selectDrawing} onPlotClick={tool && tool !== "text" && tool !== "select" ? place : undefined} onDrawingMove={tool ? undefined : moveDrawing} onZoomPercent={setZoom} onAxisIndex={setHover} />
      </Suspense>
      {tool === "select" && <div className="absolute inset-x-0 top-0 z-10 touch-none cursor-crosshair" style={{ height }}
        onPointerDown={event => {
          if (event.button !== 0) return;
          chartRegion.current?.focus({ preventScroll: true });
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
          const box = selectionBox;
          const inside = box && groupIds.length && x >= Math.min(box.x1, box.x2) && x <= Math.max(box.x1, box.x2) && y >= Math.min(box.y1, box.y2) && y <= Math.max(box.y1, box.y2);
          event.currentTarget.setPointerCapture(event.pointerId);
          selectionDrag.current = { pointer: event.pointerId, mode: inside ? "move" : "box", x, y, box };
          if (!inside) { setSelectionBox({ x1: x, y1: y, x2: x, y2: y }); setGroupIds([]); }
        }}
        onPointerMove={event => {
          const drag = selectionDrag.current;
          if (!drag || drag.pointer !== event.pointerId) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
          if (drag.mode === "box") setSelectionBox({ x1: drag.x, y1: drag.y, x2: x, y2: y });
          else setGroupShift([x - drag.x, y - drag.y]);
        }}
        onPointerUp={event => {
          const drag = selectionDrag.current;
          if (!drag || drag.pointer !== event.pointerId) return;
          selectionDrag.current = null;
          if (drag.mode === "box") {
            const bounds = event.currentTarget.getBoundingClientRect();
            const box = { x1: drag.x, y1: drag.y, x2: event.clientX - bounds.left, y2: event.clientY - bounds.top };
            const ids = selectedInBox(box);
            setGroupIds(ids); setSelectionBox(ids.length ? box : undefined);
          } else if (drag.box) {
            const [dx, dy] = groupShift;
            if (moveGroup(dx, dy)) setSelectionBox({ x1: drag.box.x1 + dx, y1: drag.box.y1 + dy, x2: drag.box.x2 + dx, y2: drag.box.y2 + dy });
            setGroupShift([0, 0]);
          }
        }}
        onPointerCancel={() => { selectionDrag.current = null; setGroupShift([0, 0]); }}>
        {selectionBox && <div className="pointer-events-none absolute border border-sky-400 bg-sky-400/10"
          style={{ left: Math.min(selectionBox.x1, selectionBox.x2) + groupShift[0], top: Math.min(selectionBox.y1, selectionBox.y2) + groupShift[1], width: Math.abs(selectionBox.x2 - selectionBox.x1), height: Math.abs(selectionBox.y2 - selectionBox.y1) }} />}
      </div>}
      {editor && <form className="absolute z-20 w-44 rounded border border-primary bg-background shadow-lg" style={{ left: editor.point[0], top: editor.point[1] }}
        onSubmit={event => { event.preventDefault(); saveText(); }}>
        <div className="cursor-move touch-none border-b border-border px-2 py-1 text-xs text-muted-foreground"
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            textDrag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, point: editor.point };
            event.preventDefault();
          }}
          onPointerMove={event => {
            const drag = textDrag.current;
            if (!drag || drag.pointer !== event.pointerId) return;
            const point: [number, number] = [drag.point[0] + event.clientX - drag.x, drag.point[1] + event.clientY - drag.y];
            if (coordinates.current?.toData(point)) setEditor(current => current && { ...current, point });
          }}
          onLostPointerCapture={() => { textDrag.current = null; }}>拖动文本框</div>
        <div className="flex flex-wrap items-center gap-2 px-2 pt-1 text-xs">
          <label>字号 <select aria-label="字号" className="rounded border border-border bg-background"
            value={editor.fontSize} onChange={event => {
              const fontSize = Number(event.currentTarget.value);
              setEditor(current => current && { ...current, fontSize });
            }}>
            {[...new Set([8, 10, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96, editor.fontSize])]
              .sort((a, b) => a - b).map(size => <option key={size}>{size}</option>)}
          </select></label>
          <label className="flex items-center gap-1">颜色 <input type="color" aria-label="文字颜色" className="h-5 w-6 cursor-pointer bg-transparent"
            defaultValue={editor.color || (/^#[0-9a-f]{6}$/i.test(palette.strong) ? palette.strong : "#ffffff")} onInput={event => {
              const color = event.currentTarget.value;
              setEditor(current => current && { ...current, color });
            }} /></label>
        </div>
        <textarea aria-label="图表文本" autoFocus rows={3} placeholder="输入文字" className="block w-full resize-none bg-transparent p-2 outline-none" style={{ fontSize: editor.fontSize, color: editor.color || undefined }}
          value={editor.text} onChange={event => {
            const text = event.currentTarget.value;
            setEditor({ ...editor, text });
          }} />
        <div className="flex items-center justify-end gap-1 p-1">
          <button type="button" className={button} onClick={cancel}>取消</button>
          <button type="submit" disabled={!editor.text.trim()} className={button}>保存文字</button>
          <span className="cursor-nwse-resize touch-none select-none px-1 text-xs text-muted-foreground" title="拖动调整字号" aria-label="拖动调整字号"
            onPointerDown={event => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              resizeText.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, fontSize: editor.fontSize };
              event.preventDefault();
            }}
            onPointerMove={event => {
              const drag = resizeText.current;
              if (!drag || drag.pointer !== event.pointerId) return;
              const fontSize = clampFontSize(drag.fontSize + (event.clientX - drag.x + event.clientY - drag.y) / 4);
              setEditor(current => current && { ...current, fontSize });
            }}
            onLostPointerCapture={() => { resizeText.current = null; }}>◢</span>
        </div>
      </form>}
    </div>
    <PanelBottom panel={chartRegion} label={`调整 ${market.name} K 线图高度`}
      onChange={next => setHeight(Math.max(250, next))}
      onCommit={chartHeight => update(current => ({ ...current, chartHeight }))} />

  </div>;
}

function MarketCard({ market, update, remove, frozen, snapshot }: {
  market: DecisionMarket; update: (change: (market: DecisionMarket) => DecisionMarket) => void; remove: () => void;
  frozen: boolean; snapshot?: NonNullable<Decision["marketSnapshot"]>["markets"][string];
}) {
  const [quote, setQuote] = useState<Item>();
  const [revision, setRevision] = useState(0);
  const period = market.period ?? "day";
  useEffect(() => {
    if (market.collapsed || frozen) return;
    const ctl = new AbortController();
    request<{ items: Item[] }>({ mode: "watch", symbols: JSON.stringify([market.symbol]) }, ctl.signal)
      .then(data => { if (!ctl.signal.aborted) setQuote(data.items.find(item => item.key === market.symbol)); })
      .catch(() => { if (!ctl.signal.aborted) setQuote(undefined); });
    return () => ctl.abort();
  }, [market.symbol, market.collapsed, revision, frozen]);
  const shownQuote = frozen ? snapshot?.quote : quote;
  return <article className="min-w-0 rounded border border-border">
    <header className="flex flex-wrap items-center gap-2 p-2 text-xs">
      <button type="button" aria-expanded={!market.collapsed} className="min-w-0 flex-1 truncate text-left font-semibold hover:text-primary"
        onClick={() => update(current => ({ ...current, collapsed: !current.collapsed }))}>
        {market.collapsed ? "▸" : "▾"} {market.name} · {market.symbol.replace("binance:", "")}
      </button>
      <span className="tabular-nums">{shownQuote?.price == null ? "—" : priceLabel(shownQuote.price)} {shownQuote?.change_pct == null ? "" : `${shownQuote.change_pct > 0 ? "+" : ""}${shownQuote.change_pct.toFixed(2)}%`}</span>
      {!frozen && <button type="button" className={button} onClick={() => {
        const hasDrawings = Object.values(market.drawings ?? {}).some(items => items.length);
        const message = hasDrawings ? `确定移除「${market.name}」及它的行情标注？` : `确定移除「${market.name}」的行情？`;
        if (window.confirm(message)) remove();
      }}>移除行情</button>}
    </header>
    {!market.collapsed && <div className="space-y-2 border-t border-border p-2">
      <div className="flex flex-wrap gap-1">
        {periods.filter(([key]) => !frozen || key === snapshot?.period).map(([key, label]) => <button key={key} type="button" className={button} aria-pressed={period === key} disabled={frozen}
          onClick={() => update(current => ({ ...current, period: key }))}>{label}</button>)}
        {!frozen && <button type="button" className={button} onClick={() => setRevision(value => value + 1)}>刷新行情</button>}
      </div>
      {frozen && !snapshot ? <p className="text-xs text-muted-foreground">这张卡完成时尚未保存行情快照，无法还原当时的 K 线。</p>
        : <MarketChart key={period + ":" + revision} market={market} period={period} update={update} snapshot={frozen ? snapshot?.plot : undefined} />}
    </div>}
  </article>;
}

export function DecisionMarkets({ decision, update }: { decision: Decision; update: (change: (decision: Decision) => Decision) => void }) {
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const markets = decision.markets ?? [];
  function add(candidate: WatchCandidate) {
    if (markets.some(market => market.symbol === candidate.symbol)) {
      setMessage("这个标的已在行情区。");
      return;
    }
    update(current => ({ ...current, markets: [...(current.markets ?? []), candidate] }));
    setMessage(""); setQuery(""); setSearch(false);
  }
  return <section aria-label="选择行情" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
    <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
      <h2 className="text-sm font-semibold">选择行情</h2>
      {decision.completedAt === undefined && <button type="button" className={button} aria-expanded={search} onClick={() => { setSearch(!search); setMessage(""); }}>{search ? "收起搜索" : "添加行情"}</button>}
    </header>
    <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
      {search && decision.completedAt === undefined && <WatchSymbolSearch label="搜索股票或合约" value={query} picked={null} onChange={value => { setQuery(value); setMessage(""); }} onPick={add} />}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
      {markets.map(market => <MarketCard key={market.symbol} market={market} frozen={decision.completedAt !== undefined}
        snapshot={decision.marketSnapshot?.markets[market.symbol]} update={change => update(current => ({
        ...current, markets: (current.markets ?? []).map(item => item.symbol === market.symbol ? change(item) : item),
      }))} remove={() => update(current => ({
        ...current, markets: (current.markets ?? []).filter(item => item.symbol !== market.symbol),
      }))} />)}
    </div>
  </section>;
}
