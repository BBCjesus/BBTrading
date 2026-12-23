import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Globe, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { storageGet, storageSet } from "@/lib/storage";
import { intradayAverage, marketChartOption, parseMaPeriods } from "@/lib/marketChart";
import { usePalette } from "@/components/ui/chartPalette";
import { WatchSymbolSearch, type WatchCandidate } from "@/components/WatchSymbolSearch";
const Chart = lazy(async () => ({ default: (await import("@/components/ui/EChart")).EChart }));
export const MARKET_GROUPS = ["A股", "亚太", "美股", "币安合约", "商品宏观"] as const;
type MarketGroupName = (typeof MARKET_GROUPS)[number];
const groupSources: Record<MarketGroupName, string[]> = {
 "A股": ["A股"], "亚太": ["港股", "海外"], "美股": ["美股"],
 "商品宏观": ["商品宏观"], "币安合约": ["币安合约"],
};
type CustomMarketItem = { symbol: string; name: string; kind: WatchCandidate["kind"]; group: MarketGroupName };
type GlobalMarketConfig = { hidden: string[]; custom: CustomMarketItem[] };
const GLOBAL_MARKET_CONFIG_KEY = "bb-global-market-config:v1";
export function readGlobalMarketConfig(): GlobalMarketConfig {
 try {
  const raw = JSON.parse(storageGet(GLOBAL_MARKET_CONFIG_KEY) ?? "null");
  if (!raw || typeof raw !== "object") return { hidden: [], custom: [] };
  const hidden = Array.isArray(raw.hidden) ? raw.hidden.filter((key: unknown): key is string => typeof key === "string") : [];
  const custom = Array.isArray(raw.custom) ? raw.custom.flatMap((item: unknown): CustomMarketItem[] => {
   if (!item || typeof item !== "object") return [];
   const value = item as CustomMarketItem;
   const oldGroup = String(value.group);
   const group = oldGroup === "A股/港股" ? (/^hk|\.HK$/i.test(value.symbol) ? "亚太" : "A股")
    : oldGroup === "海外" ? (["N225","KS200"].includes(value.symbol) ? "亚太" : "美股") : oldGroup;
   return typeof value.symbol === "string" && typeof value.name === "string" && ["stock","index","contract"].includes(value.kind) && MARKET_GROUPS.includes(group as MarketGroupName)
    ? [{ ...value, group: group as MarketGroupName }] : [];
  }) : [];
  return { hidden, custom };
 } catch { return { hidden: [], custom: [] }; }
}
export type Item = { key: string; name: string; price: number | null; change: number | null; change_pct: number | null; quote_time: string | number | null; source: string; note: string; marketGroup?: MarketGroupName; volume?: number; previous_volume?: number; volume_change_pct?: number; volume_unit?: string; volume_note?: string; volume_source?: string; volume_date?: number; previous_volume_date?: number; funding_rate?: number; mark_price?: number };
export type Plot = { bars: (number | null)[][]; source?: string; session_dates?: string[]; interval_minutes?: number; previous_close?: number; coverage_note?: string; error?: string };
const tone = (x: number | null, group: string, symbol = "") => x == null || x === 0 ? "text-muted-foreground" : (x > 0) === !(["A股","港股","A股/港股"].includes(group) || group === "亚太" && /^hk|\.HK$/i.test(symbol)) ? "text-success" : "text-danger";
const number = (x: number | null) => x == null ? "—" : x.toLocaleString("zh-CN", { maximumFractionDigits: 3 });
const signed = (x: number | null) => x == null ? "—" : `${x > 0 ? "+" : ""}${number(x)}`;
const difference = (value: number | null | undefined, base: number | null | undefined) =>
 value == null || base == null ? null : value - base;
const timestamp = (x: string | number | null) => typeof x === "number" ? new Date(x * 1000).toLocaleString("zh-CN", { hour12: false }) : x ? x.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, "$1-$2-$3 $4:$5:$6") : "未提供";
export async function request<T>(params: Record<string, string>, signal: AbortSignal): Promise<T> {
 const r = await fetch(`/api/board?${new URLSearchParams(params)}`, { signal });
 if (!r.ok) throw new Error("行情连接失败，请稍后重试"); return r.json();
}
export function MarketBoard() {
 const [refresh, setRefresh] = useState(0), [selected, setSelected] = useState<Item | null>(null);
 const [config,setConfig]=useState<GlobalMarketConfig>(readGlobalMarketConfig),[manage,setManage]=useState(false);
 const [addGroup,setAddGroup]=useState<MarketGroupName>("A股"),[code,setCode]=useState(""),[candidate,setCandidate]=useState<WatchCandidate|null>(null),[configError,setConfigError]=useState("");
 useEffect(()=>storageSet(GLOBAL_MARKET_CONFIG_KEY,JSON.stringify(config)),[config]);
 function addGlobalItem(){
  if(!candidate){setConfigError("请先从搜索结果中选择一个标的。");return;}
  const group=candidate.kind==="contract"?"币安合约":addGroup;
  if(config.custom.some(item=>item.symbol===candidate.symbol&&item.group===group)){setConfigError("该标的已经在这个分组中。");return;}
  setConfig(current=>({hidden:current.hidden.filter(key=>key!==candidate.symbol),custom:[...current.custom,{symbol:candidate.symbol,name:candidate.name,kind:candidate.kind,group}]}));
  setCode("");setCandidate(null);setConfigError("");
 }
 function removeGlobalItem(symbol:string){setConfig(current=>({hidden:[...new Set([...current.hidden,symbol])],custom:current.custom.filter(item=>item.symbol!==symbol)}));}
 return <section className="glass mb-3 overflow-hidden" aria-labelledby="market-board-title">
  <div className="workspace-panel-head"><h2 id="market-board-title" className="flex items-center gap-2"><Globe className="h-4 w-4 text-primary"/> 全球市场</h2><div className="flex items-center gap-3"><button type="button" onClick={()=>{setManage(!manage);setConfigError("");}} aria-pressed={manage} className={`flex items-center gap-1 text-xs ${manage?"text-primary":"text-muted-foreground"}`}><Pencil className="h-3.5 w-3.5"/>{manage?"完成管理":"管理标的"}</button><button onClick={()=>setRefresh(x=>x+1)} className="flex items-center gap-1 text-xs text-muted-foreground" aria-label="刷新市场行情"><RefreshCw className="h-3.5 w-3.5"/>刷新全部</button></div></div>
  {manage&&<form onSubmit={event=>{event.preventDefault();addGlobalItem();}} className="space-y-2 border-b border-border bg-muted/15 p-3">
   <div className="flex flex-wrap items-center gap-2 text-xs"><label htmlFor="global-market-group">添加到</label><select id="global-market-group" value={addGroup} onChange={event=>setAddGroup(event.target.value as MarketGroupName)} className="rounded border border-border bg-background px-2 py-1.5">{MARKET_GROUPS.map(group=><option key={group}>{group}</option>)}</select><button type="submit" disabled={!candidate} className="inline-flex items-center gap-1 rounded border border-primary bg-primary/10 px-3 py-1.5 text-primary disabled:opacity-50"><Plus className="h-3.5 w-3.5"/>添加标的</button></div>
   <WatchSymbolSearch value={code} picked={candidate} onChange={value=>{setCode(value);setCandidate(null);setConfigError("");}} onPick={value=>{setCandidate(value);if(value.kind==="contract")setAddGroup("币安合约");setConfigError("");}} label="搜索要加入全球市场的标的"/>
   {configError&&<p role="alert" className="text-xs text-warning">{configError}</p>}
   <p className="text-[10px] text-muted-foreground">右侧 × 可将代码从全球市场隐藏；配置保存在本机。DD373“其他”是独立走势模块，不在此处管理。</p>
  </form>}
  {MARKET_GROUPS.map(group=><MarketGroup key={group} group={group} refresh={refresh} select={setSelected} manage={manage} customItems={config.custom} hiddenSymbols={config.hidden} onRemove={removeGlobalItem}/>)}
  <OtherMarkets refresh={refresh} />
  <p className="border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">点击查看走势及来源。按报价时间判断新旧，刷新不代表逐笔实时；商品为期货参考价，合约按24小时口径。</p>
  {selected && <Details key={selected.key} item={selected} close={()=>setSelected(null)}/>}
 </section>;
}

type CoinTrend = { points: { date: string; ratio: number | null }[]; quote?: { ratio: number }; checkedAt?: number; error?: string };
const coinTrendRefreshMs = 10 * 60_000;

function OtherMarkets({ refresh }: { refresh: number }) {
 const [collapsed, setCollapsed] = useState(() => storageGet("bb-market-collapsed-其他") === "true");
 const [trend, setTrend] = useState<CoinTrend>();
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 const handledRefresh = useRef(0);
 const palette = usePalette();
 useEffect(() => {
  if (collapsed) return;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  async function load() {
   if (!document.hidden) {
    setBusy(true);
    try {
     const manual = refresh !== handledRefresh.current;
     handledRefresh.current = refresh;
     const response = await request<CoinTrend>(manual ? { mode: "dd373", refresh: "1" } : { mode: "dd373" }, controller.signal);
     if (!controller.signal.aborted) {
      setError(response.error ?? "");
      if (!response.error) setTrend(response);
     }
    } catch {
     if (!controller.signal.aborted) setError("DD373 游戏币走势暂不可用，请稍后刷新。");
    } finally {
     if (!controller.signal.aborted) setBusy(false);
    }
   }
   if (!controller.signal.aborted) timer = setTimeout(load, document.hidden ? 30_000 : coinTrendRefreshMs);
  }
  void load();
  return () => { controller.abort(); clearTimeout(timer); };
 }, [collapsed, refresh]);

 const latest = trend?.points.filter(point => point.ratio != null).at(-1);
 const quote = trend?.quote?.ratio;
 const displayRatio = quote ?? latest?.ratio;
 const option = useMemo(() => ({
  animation: false,
  grid: { left: 48, right: 24, top: 12, bottom: 28 },
  tooltip: {
   trigger: "axis" as const, renderMode: "richText" as const,
   backgroundColor: palette.tooltipBg, textStyle: { color: palette.tooltipText },
   valueFormatter: (value: unknown) => typeof value === "number" ? `1 元 = ${value.toFixed(2)} 万金币` : "无数据",
  },
  xAxis: { type: "category" as const, data: trend?.points.map(point => point.date.slice(5)), axisLabel: { color: palette.text } },
  yAxis: { type: "value" as const, scale: true, splitNumber: 4, axisLabel: { color: palette.text }, splitLine: { lineStyle: { color: palette.grid } } },
  series: [{
   name: "游戏币比例", type: "line" as const, data: trend?.points.map(point => point.ratio),
   connectNulls: false, symbolSize: 5, lineStyle: { color: palette.primary, width: 1.5 },
   itemStyle: { color: palette.primary }, areaStyle: { color: palette.primary, opacity: 0.12 },
  }],
 }), [trend, palette]);

 return <section aria-label="其他" className="border-t border-border">
  <div className="flex items-center gap-3 bg-muted/20 px-3 py-1">
   <h3><button type="button" aria-expanded={!collapsed} aria-controls="market-group-other"
     className="flex min-h-6 items-center gap-1.5 rounded text-xs font-semibold text-primary hover:text-foreground focus-visible:outline-primary"
     onClick={() => { setCollapsed(!collapsed); storageSet("bb-market-collapsed-其他", String(!collapsed)); }}>
     {collapsed ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}其他
   </button></h3>
   {!collapsed && busy && <span className="text-[10px] text-muted-foreground">更新中…</span>}
  </div>
  {!collapsed && <div id="market-group-other" className="max-w-[640px] px-3 py-2">
   <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
    <p className="text-xs font-semibold">地下城与勇士 · 安徽2区 · 游戏币</p>
    <a href="https://www.dd373.com/" target="_blank" rel="noreferrer" className="text-[11px] text-muted-foreground hover:text-primary">DD373 · 7 日走势</a>
   </div>
   {displayRatio != null && <p className="mt-1 text-xs text-muted-foreground">
    1 元 = <strong className="font-mono text-primary">{displayRatio.toFixed(2)}</strong> 万金币 · {quote != null ? "当前在售参考价" : `走势最新 ${latest?.date}`}
    {quote != null && trend?.checkedAt != null && ` · 取数 ${new Date(trend.checkedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}`}
   </p>}
   {error && <p role="status" className="mt-1 text-xs text-warning">{error}{latest && " 当前保留上次数据。"}</p>}
   {latest && <Suspense fallback={<p className="text-xs text-muted-foreground">正在加载走势图…</p>}>
    <Chart height={152} option={option} />
   </Suspense>}
  </div>}
 </section>;
}

function MarketGroup({group,refresh,select,manage,customItems,hiddenSymbols,onRemove}:{group:MarketGroupName;refresh:number;select:(item:Item)=>void;manage:boolean;customItems:CustomMarketItem[];hiddenSymbols:string[];onRemove:(symbol:string)=>void}) {
 const [sourceItems,setSourceItems]=useState<Record<string,Item[]>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [customQuotes,setCustomQuotes]=useState<Item[]>([]);
 const sources = groupSources[group];
 const personalItems=useMemo(()=>customItems.filter(item=>item.group===group),[customItems,group]);
 const customSymbols=personalItems.map(item=>item.symbol).join(",");
 const combinedItems=[...sources.flatMap(source => sourceItems[source] ?? []),...customQuotes].filter(item=>!hiddenSymbols.includes(item.key));
 const items=[...new Map(combinedItems.map(item=>[item.key,item])).values()];
 const storageKey = `bb-market-collapsed-${group}`;
 const [collapsed, setCollapsed] = useState(() => storageGet(storageKey) === "true");
 const toggle = () => {
  const next = !collapsed;
  setCollapsed(next);
  storageSet(storageKey, String(next));
 };
 useEffect(()=>{
  if (collapsed) return;
  const ctl=new AbortController();let timer:ReturnType<typeof setTimeout>;
  const load=async()=>{
   if(document.hidden){timer=setTimeout(load,30000);return;}
   setBusy(true);
   try{
    const tasks=[...sources.map(source => request<{items:Item[]}>({group:source},ctl.signal)),...(customSymbols?[request<{items:Item[]}>( {mode:"watch",symbols:JSON.stringify(customSymbols.split(","))},ctl.signal)]:[])];
    const results = await Promise.allSettled(tasks);
    if(!ctl.signal.aborted){
     setSourceItems(previous => {
      const next = {...previous};
      results.slice(0,sources.length).forEach((result,index) => { if(result.status==="fulfilled") next[sources[index]!]=result.value.items; });
      return next;
     });
     let customFailed=false;
     if(customSymbols){
      const result=results[sources.length];
      if(result?.status==="fulfilled"){
       const quotes=new Map(result.value.items.map(item=>[item.key,item]));
       setCustomQuotes(personalItems.map(item=>({...quotes.get(item.symbol),key:item.symbol,name:item.name||quotes.get(item.symbol)?.name||item.symbol,marketGroup:group,price:quotes.get(item.symbol)?.price??null,change:quotes.get(item.symbol)?.change??null,change_pct:quotes.get(item.symbol)?.change_pct??null,quote_time:quotes.get(item.symbol)?.quote_time??null,source:quotes.get(item.symbol)?.source??"",note:quotes.get(item.symbol)?.note??"暂未取得行情"})));
      }else{
       customFailed=true;
       setCustomQuotes(personalItems.map(item=>({key:item.symbol,name:item.name,price:null,change:null,change_pct:null,quote_time:null,source:"",note:"行情暂不可用",marketGroup:group})));
      }
     }else setCustomQuotes([]);
     setError(results.some((result,index) => index<sources.length&&result.status==="rejected")||customFailed);
    }
   }
   catch{if(!ctl.signal.aborted)setError(true);}
   finally{if(!ctl.signal.aborted){setBusy(false);timer=setTimeout(load,group==="币安合约"?30000:60000);}}
  };
  void load();return()=>{ctl.abort();clearTimeout(timer);};
 },[group,sources,refresh,collapsed,customItems,customSymbols]);
 return <section aria-label={group} className="border-t border-border">
  <div className="flex items-center gap-3 bg-muted/20 px-3 py-1">
   <h3><button type="button" onClick={toggle} aria-expanded={!collapsed} aria-controls={`market-group-${group}`} aria-label={`${collapsed ? "展开" : "折叠"}${group}行情`} title={collapsed ? "展开行情" : "折叠行情"} className="flex min-h-6 items-center gap-1.5 rounded text-xs font-semibold text-primary hover:text-foreground focus-visible:outline-primary">
    {collapsed ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true"/> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true"/>}{group}
   </button></h3>
   {!collapsed&&busy&&<span className="text-[10px] text-muted-foreground">更新中…</span>}
   {!collapsed&&error&&<span role="alert" className="text-[10px] text-warning">刷新失败，已有报价保持原时间</span>}
  </div>
  <div id={`market-group-${group}`} hidden={collapsed}>
  <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] px-1">
   {items.map(i=><div key={i.key} className="group relative min-w-0">
    <button onClick={()=>select({...i,marketGroup:group})} title={`${i.source} · ${timestamp(i.quote_time)} · ${i.note}`} className="min-w-0 w-full rounded px-2 py-1.5 text-left hover:bg-muted/40 focus-visible:outline-primary">
    <p className={`truncate text-[11px] ${group==="币安合约"?"font-semibold":""}`}>{i.name}</p>
    <p className={`mt-0.5 font-mono text-[15px] font-semibold tabular-nums ${tone(i.change_pct,group,i.key)}`}>{number(i.price)}{i.key==="TNX"&&i.price!==null?"%":""}</p>
    <p className={`mt-0.5 font-mono text-[10px] ${tone(i.change_pct,group,i.key)}`}>{signed(i.change)} <span className="ml-1">{i.key==="TNX"?"百分点":i.change_pct==null?"—":`${signed(i.change_pct)}%`}</span></p>
    <p className="mt-0.5 truncate text-[9px] text-muted-foreground">{i.price===null?"暂未取到行情":timestamp(i.quote_time)}</p>
    </button>
    {manage&&<button type="button" aria-label={`从全球市场移除${i.name}`} title="从全球市场移除" onClick={()=>onRemove(i.key)} className="absolute right-1 top-1 z-10 grid h-5 w-5 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow hover:border-destructive hover:text-destructive"><X className="h-3 w-3"/></button>}
   </div>)}
   {!items.length&&<p role="status" className="col-span-full px-3 py-3 text-xs text-muted-foreground">{busy?"正在获取行情…":"尚无可用行情，请刷新"}</p>}
  </div>
  </div>
 </section>;
}
export function Details({ item, close }: { item: Item; close: ()=>void }) {
 const dialog = useRef<HTMLDialogElement>(null);
 const palette = usePalette();
 const greenUp = item.marketGroup === "美股" || item.marketGroup === "币安合约" || item.marketGroup === "亚太" && !/^hk|\.HK$/i.test(item.key);
 const chartPalette = useMemo(() => greenUp ? { ...palette, rise: palette.fall, fall: palette.rise } : palette, [palette, greenUp]);
 const [zoom,setZoom] = useState<{start:number;end:number}|null>(null);
 const [hoverIndex,setHoverIndex] = useState<number | null>(null);
 const [ma,setMa] = useState<number[]>(()=>parseMaPeriods(storageGet("bb-chart-ma") ?? "5,10,20") ?? [5,10,20]);
 const [maText,setMaText] = useState(()=>ma.join(","));
 const [maError,setMaError] = useState("");
 const applyMa = () => {
  const next=parseMaPeriods(maText);
  if(next===null){setMaError("最多6条均线，周期为2至300的整数，用逗号分隔；留空关闭均线。");return;}
  setMa(next);storageSet("bb-chart-ma",next.join(","));setMaError("");
 };
 const [period,setPeriod]=useState("day"), [data,setData]=useState<Plot | null>(null), [busy,setBusy]=useState(true);
 useEffect(()=>{ dialog.current?.showModal(); },[]);
 useEffect(()=>{ const ctl=new AbortController(); setBusy(true);setData(null);setHoverIndex(null);setZoom(null);request<Plot>({mode:"chart",symbol:item.key,period},ctl.signal).then(d=>{if(!ctl.signal.aborted)setData(d);}).catch(()=>{if(!ctl.signal.aborted)setData({bars:[],error:"图表连接失败，请尝试其他周期"});}).finally(()=>{if(!ctl.signal.aborted)setBusy(false);});return()=>ctl.abort(); },[item.key,period]);
 const bars=data?.bars ?? [];
 const index=hoverIndex!==null&&hoverIndex<bars.length?hoverIndex:bars.length-1;
 const active=bars[index];
 const averageLine=useMemo(()=>intradayAverage(data?.bars??[],data?.session_dates),[data]);
 const localIntraday=/^(?:(?:sh|sz|bj)?\d{6}|\d{5}\.HK|hk(?:HSI|HSTECH))$/.test(item.key);
 const cardMarket = /^(?:(?:sh|sz|bj)?\d{6}|\d{4,5}\.HK|hk(?:\d{4,5}|HSI|HSTECH))$/i.test(item.key) ? "A股" : "美股";
 const isSessionChart = period === "intraday" || period === "five";
 const sessionDates = data?.session_dates;
 let previousClose = bars[index - 1]?.[2];
 if (isSessionChart) {
  let first = index;
  while (first > 0 && sessionDates?.[first] === sessionDates?.[first - 1]) first--;
  previousClose = first > 0 ? bars[first - 1]?.[2] : period === "intraday" ? data?.previous_close : undefined;
 }
 const closeMove = difference(active?.[2], previousClose);
 const closePercent = closeMove != null && previousClose != null && previousClose > 0
  ? (closeMove / previousClose) * 100 : null;
 const interval=period==="intraday"?data?.interval_minutes??5:5;
 const option=useMemo(()=>marketChartOption(data?.bars??[],period,ma,chartPalette,data?.session_dates,zoom,
  period==="intraday"&&data?.interval_minutes===1?{previousClose:data.previous_close}:undefined),[data,period,ma,chartPalette,zoom]);
 return <dialog ref={dialog} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}} className="w-[min(960px,95vw)] max-h-[90vh] overflow-auto rounded-xl border border-border bg-card relative p-5 text-foreground shadow-xl backdrop:bg-black/60">
  <div className="grid items-start gap-4 pt-4 sm:grid-cols-[minmax(0,1fr)_172px]">
   <div className="min-w-0">
  <div className="flex justify-between gap-4"><div><h2 className="text-xl font-semibold">{item.name}</h2><p className="mt-1 text-xs text-muted-foreground">{item.key} · {item.source || "来源暂不可用"} · 报价时间 {timestamp(item.quote_time)}</p></div><button onClick={close} className="absolute right-3 top-3" aria-label="关闭行情详情"><X className="h-5 w-5"/></button></div>
  <p className="mt-3 text-xs text-muted-foreground">{item.note}{item.mark_price!==undefined ? ` · 标记价格 ${item.mark_price}` : ""}</p>
  <div className="my-4 flex flex-wrap gap-2">{[["intraday","分时"],["m15","15分"],["h1","1小时"],["h4","4小时"],["day","日K"],["five","5日"],["week","周K"],["month","月K"]].map(([p,label])=><button key={p} onClick={()=>setPeriod(p!)} aria-pressed={period===p} className={`rounded border px-3 py-1 text-xs ${period===p ? "border-primary text-primary" : "border-border"}`}>{label}</button>)}</div>
  <div className="mb-3 space-y-2 text-xs">
   {!["intraday","five"].includes(period)&&<form onSubmit={e=>{e.preventDefault();applyMa();}} className="flex flex-wrap items-center gap-2">
    <label htmlFor="chart-ma">均线周期</label><input id="chart-ma" value={maText} onChange={e=>setMaText(e.target.value)} placeholder="5,10,20" className="w-36 rounded border border-border bg-background px-2 py-1.5"/>
    <button className="rounded border border-border px-3 py-1.5">应用</button><span className="text-muted-foreground">按当前K线周期计算；留空关闭，点击图例可隐藏单条均线</span>
   </form>}
   {maError&&<p role="alert" className="text-warning">{maError}</p>}
  </div>
   </div>
   <aside aria-label="K线固定信息卡" className="w-[172px] rounded-lg border border-border bg-muted/30 p-3 text-xs shadow-sm">
    <dl className="space-y-1 font-mono tabular-nums">
     <div className="flex items-start justify-between gap-2 border-b border-border pb-2"><dt className="text-muted-foreground">时间</dt><dd className="whitespace-pre-line text-right text-[11px] leading-4">{active?timestamp(active[0]??null).replace(" ","\n"):"—"}</dd></div>
     {([["开",1],["高",4],["低",3],["收",2],["成交量",5]] as const).map(([label,column])=>{
      const value=active?.[column]??null;
      const display=column===5&&value!==null&&Math.abs(value)>=1e8?`${(value/1e8).toFixed(2)}亿`:column===5&&value!==null&&Math.abs(value)>=1e4?`${(value/1e4).toFixed(2)}万`:number(value);
      const move = column === 5 && value != null ? difference(active?.[2], active?.[1]) : difference(value, previousClose);
      return <div key={label} className="flex justify-between gap-2">
       <dt className="shrink-0 text-muted-foreground">{label}</dt>
       <dd className={`flex flex-wrap items-baseline justify-end gap-x-3 text-right font-medium ${tone(move, cardMarket, item.key)}`}>
        {column === 2 && closePercent != null && <span className="whitespace-nowrap text-[11px]">
         {closePercent > 0 ? "+" : ""}{closePercent.toFixed(2)}%
        </span>}
        <span className="whitespace-nowrap">{display}</span>
       </dd>
      </div>;
     })}
     {isSessionChart && <div className="flex justify-between gap-2 text-yellow-500"><dt>分时均值</dt><dd>{number(averageLine[index]??null)}</dd></div>}
    </dl>
    <p className="mt-2 border-t border-border pt-1 text-[10px] leading-4 text-muted-foreground">移动十字线更新数值</p>
   </aside>
  </div>
  <div className="min-w-0">
  {busy ? <p role="status" className="py-20 text-center text-muted-foreground">正在获取真实历史数据…</p> : bars.length < 2 ? <p role="alert" className="py-20 text-center text-muted-foreground">{data?.error || (bars.length === 1 ? "仅取得1条数据，历史数据不足，暂不能展示走势。请尝试其他周期。" : "该周期没有可用历史数据")}</p> : <Suspense fallback={<p>加载图表…</p>}><Chart height={480} option={option} onAxisIndex={setHoverIndex} onZoomPercent={setZoom}/></Suspense>}
  </div>
  <p className="mt-2 text-xs text-muted-foreground">高低点按当前可见范围标记；分时为采样高低点。右侧框内价格为最新返回K线收盘价或采样价，不代表逐笔实时价。</p>
  {!busy&&bars.length>1&&!bars.some(b=>typeof b[5]==="number"&&b[5]>0)&&<p className="mt-2 text-xs text-muted-foreground">该数据源未提供有效成交量，成交量区域不补造数值。</p>}
  <p className="mt-3 text-xs text-muted-foreground">{["intraday","five"].includes(period)?`蓝线为价格，黄线为当日${interval}分钟采样的累计算术均值，非成交均价或指数领先线。`:"均线在本机计算，不增加行情请求。"} 成交量保留数据源单位，各市场不可直接比较。</p>
  {["five","day","week","month"].includes(period)&&<p className="mt-2 text-xs text-muted-foreground">图表右轴以{period==="five"?"五日图":"本次加载历史"}起点开盘价 {number(bars[0]?.[1]??null)} 为 0%。信息卡的收盘涨跌幅以上一{period==="five"?"交易日":"根 K 线"}收盘价为基准。</p>}
  {data?.coverage_note&&<p className="mt-2 text-xs text-muted-foreground">{data.coverage_note}</p>}
  {data?.source&&<p className="mt-3 text-xs text-muted-foreground">{data.source}{["intraday","five"].includes(period)&&` · ${interval}分钟采样${period==="intraday"&&localIntraday&&interval===5?"（备用）":""}`}{period==="intraday"&&data.previous_close!=null&&` · 昨收 ${number(data.previous_close)}`}</p>}
 </dialog>;
}
