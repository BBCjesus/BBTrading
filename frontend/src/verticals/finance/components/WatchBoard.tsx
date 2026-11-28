import { useEffect, useRef, useState } from "react";
import { Plus, Pencil, RefreshCw, Star, X } from "lucide-react";
import { WatchSymbolSearch, type WatchCandidate } from "./WatchSymbolSearch";
import { Details, type Item } from "./MarketBoard";
import { loadWatch } from "@/lib/watchlist";
import { putItem,removeGroup,normalizeWatchBoard,watchPriceTone,type WatchBoardState,type WatchColorMode } from "@/lib/watchBoard";
import { storageGet,storageSet } from "@/lib/storage";
async function json<T>(url:string,init?:RequestInit):Promise<T>{let r:Response;try{r=await fetch(url,init);}catch{throw new Error("无法连接本地服务，请检查服务是否运行后重试。");}let d;try{d=await r.json();}catch{throw new Error("服务响应异常，请稍后重试。");}if(!r.ok)throw new Error(d.error&&d.error!=="internal"?d.error:"服务暂时不可用，请稍后重试。");return d;}
const volumeText=(n:number|null|undefined)=>n==null?"—":n>=1e8?`${(n/1e8).toFixed(2)}亿`:n>=1e4?`${(n/1e4).toFixed(2)}万`:n.toLocaleString("zh-CN",{maximumFractionDigits:2});
const watchColumns="220px 120px 120px 160px 160px";
const price=(n:number|null|undefined)=>n==null?"—":n.toLocaleString("zh-CN",{maximumFractionDigits:3});
export function WatchBoard(){
 const [state,setState]=useState<WatchBoardState|null>(null),[active,setActive]=useState("all"),[edit,setEdit]=useState(false),[add,setAdd]=useState(false);
 const [error,setError]=useState(""),[saving,setSaving]=useState(false),[refresh,setRefresh]=useState(0);
 const [colorMode,setColorMode]=useState<WatchColorMode>(()=>{const value=storageGet("bb-watch-color-mode");return value==="red-up"||value==="green-up"?value:"market";});
 const [groupName,setGroupName]=useState(""),[newGroup,setNewGroup]=useState("");
 const [code,setCode]=useState(""),[name,setName]=useState(""),[candidate,setCandidate]=useState<WatchCandidate|null>(null);
 const [quotes,setQuotes]=useState<Record<string,Item>>({}),[quoteError,setQuoteError]=useState("");
 const [selected,setSelected]=useState<Item|null>(null),[sort,setSort]=useState<"default"|"rise"|"fall">("default");
 const [context,setContext]=useState<{symbol:string;x:number;y:number}|null>(null),contextMenu=useRef<HTMLDivElement>(null);
 useEffect(()=>{let live=true;json<WatchBoardState>("/api/watch-board").then(d=>{if(live)setState(normalizeWatchBoard(!d.initialized?{...d,items:loadWatch().map(symbol=>({symbol,name:symbol,kind:"stock",groups:[]}))}:d));}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[]);
 useEffect(()=>{setGroupName(state?.groups.find(g=>g.id===active)?.name??"");},[active,state]);
 const symbols=state?.items.map(i=>i.symbol).sort().join(",")??"";
 useEffect(()=>{
  if(!symbols){setQuotes({});return;}
  const ctl=new AbortController();let timer:ReturnType<typeof setTimeout>;
  const load=async()=>{if(document.hidden){timer=setTimeout(load,30000);return;}
   try{const d=await json<{items:Item[]}>(`/api/board?${new URLSearchParams({mode:"watch",symbols:JSON.stringify(symbols.split(","))})}`,{signal:ctl.signal});if(!ctl.signal.aborted){setQuotes(Object.fromEntries(d.items.map(i=>[i.key,i])));setQuoteError("");}}
   catch{if(!ctl.signal.aborted)setQuoteError("报价刷新失败，已有数据可能过期。");}
   finally{if(!ctl.signal.aborted)timer=setTimeout(load,30000);}
  };void load();return()=>{ctl.abort();clearTimeout(timer);};
 },[symbols,refresh]);
 async function save(next:WatchBoardState){setSaving(true);setError("");try{const d=await json<WatchBoardState>("/api/watch-board",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(next)});setState(d);return true;}catch(e){setError(e instanceof Error?e.message:"保存失败");return false;}finally{setSaving(false);}}
 useEffect(()=>{if(!context)return;const outside=(event:PointerEvent)=>{if(!contextMenu.current?.contains(event.target as Node))setContext(null);};const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setContext(null);};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[context]);
 async function toggleContextGroup(symbol:string,groupId:string){if(!state)return;const item=state.items.find(value=>value.symbol===symbol);if(!item)return;const groups=item.groups.includes(groupId)?item.groups.filter(id=>id!==groupId):[...item.groups,groupId];if(await save({...state,items:state.items.map(value=>value.symbol===symbol?{...value,groups}:value)}))setContext(null);}
 async function addItem(){if(!state)return;setError("");if(!candidate){setError("请先从搜索结果选择标的。");return;}const {symbol,kind}=candidate;
  setSaving(true);
  try{const d=await json<{items:Item[]}>(`/api/board?${new URLSearchParams({mode:"watch",symbols:JSON.stringify([symbol])})}`);const q=d.items[0];if(!q||q.price==null)throw new Error(kind==="contract"?"合约已在币安目录中确认，但当前未能取得报价，请稍后重试或检查网络。":"暂未取得该标的报价，请检查市场与代码后重试");
   const ok=await save(putItem(state,{symbol,name:name.trim()||candidate.name||q.name||symbol,kind,groups:active==="all"?[]:[active]}));
   if(ok){setQuotes(prev=>({...prev,[symbol!]:q}));setCode("");setName("");setCandidate(null);setAdd(false);}
  }catch(e){setError(e instanceof Error?e.message:"添加失败");}finally{setSaving(false);}}
 const shown=(state?.items??[]).filter(i=>active==="all"||i.groups.includes(active));
 const rows=sort==="default"?shown:[...shown].sort((a,b)=>{const x=quotes[a.symbol]?.change_pct,y=quotes[b.symbol]?.change_pct;return x==null?1:y==null?-1:sort==="rise"?y-x:x-y;});
 const group=state?.groups.find(g=>g.id===active);
 return <section className="glass mb-3 overflow-hidden" aria-label="我的自选">
  <div className="workspace-panel-head flex-wrap" style={{justifyContent:"flex-start",columnGap:20}}><h2 className="flex items-center gap-2"><Star className="h-4 w-4 text-primary"/>我的自选 <span className="text-xs text-muted-foreground">（{state?.items.length??0}）</span></h2><div className="flex flex-wrap items-center gap-3 text-xs"><label className="flex items-center gap-1.5 text-muted-foreground">涨跌色<select aria-label="自选涨跌颜色" value={colorMode} onChange={event=>{const value=event.target.value as WatchColorMode;setColorMode(value);storageSet("bb-watch-color-mode",value);}} className="rounded border border-border bg-background px-2 py-1.5 text-foreground"><option value="market">按市场默认</option><option value="red-up">涨红跌绿</option><option value="green-up">涨绿跌红</option></select></label><button onClick={()=>setRefresh(x=>x+1)} aria-label="刷新自选报价"><RefreshCw className="h-3.5 w-3.5"/></button><button onClick={()=>{setAdd(!add);setError("");}} className="flex items-center gap-1 text-primary"><Plus className="h-3.5 w-3.5"/>添加标的</button><button onClick={()=>setEdit(!edit)} aria-pressed={edit} className="flex items-center gap-1"><Pencil className="h-3.5 w-3.5"/>{edit?"完成编辑":"编辑分组"}</button></div></div>
  <div className="flex gap-1 overflow-x-auto border-b border-border px-3 pt-1" role="tablist" aria-label="自选分组">{[{id:"all",name:"全部"},...(state?.groups??[])].map(g=><button key={g.id} role="tab" aria-selected={active===g.id} onClick={()=>setActive(g.id)} className={`shrink-0 border-b-2 px-3 py-2 text-sm ${active===g.id?"border-primary font-semibold text-primary":"border-transparent text-muted-foreground"}`}>{g.name}</button>)}</div>
  {error&&<p role="alert" className="px-4 py-2 text-xs text-warning">{error}</p>}
  {edit&&state&&<div className="space-y-3 border-b border-border bg-muted/20 p-3 text-xs">
   <form onSubmit={async e=>{e.preventDefault();const text=newGroup.trim();if(!text)return;if(state.groups.some(g=>g.name===text)){setError("分组名称已存在");return;}if(await save({...state,groups:[...state.groups,{id:crypto.randomUUID(),name:text}]}))setNewGroup("");}} className="flex flex-wrap gap-2"><input aria-label="新分组名称" maxLength={24} value={newGroup} onChange={e=>setNewGroup(e.target.value)} placeholder="例如 我的持仓" className="rounded border border-border bg-background px-2 py-1.5"/><button disabled={saving} className="rounded border border-border px-3">创建分组</button></form>
   {group&&<div className="flex flex-wrap gap-2"><input aria-label="修改分组名称" maxLength={24} value={groupName} onChange={e=>setGroupName(e.target.value)} className="rounded border border-border bg-background px-2 py-1.5"/><button disabled={saving||!groupName.trim()} onClick={()=>void save({...state,groups:state.groups.map(g=>g.id===active?{...g,name:groupName.trim()}:g)})} className="rounded border border-border px-3">保存名称</button><button disabled={saving} onClick={async()=>{if(await save(removeGroup(state,active)))setActive("all");}} className="text-muted-foreground">删除此分组（保留全部标的）</button></div>}
   <p className="text-muted-foreground">每个标的可以加入多个分组；“全部”汇总去重显示。分组与自选保存在本机，不操作交易。</p>
  </div>}
  {add&&<form onSubmit={e=>{e.preventDefault();void addItem();}} className="flex flex-wrap items-center gap-2 border-b border-border p-3 text-xs">
   <WatchSymbolSearch value={code} picked={candidate} onChange={v=>{setCode(v);setCandidate(null);setName("");setError("");}} onPick={c=>{setCandidate(c);setError("");}}/>
   <input aria-label="自选显示名称" value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder="显示名称（可选）" className="rounded border border-border bg-background p-2"/><button disabled={saving||!candidate} className="rounded bg-primary/15 px-3 py-2 text-primary">{saving?"正在保存…":"加入自选"}</button><button type="button" onClick={()=>setAdd(false)} aria-label="关闭添加标的"><X className="h-4 w-4"/></button>
  </form>}
  {quoteError&&<p role="status" className="px-4 py-2 text-xs text-warning">{quoteError}</p>}
  <div className="overflow-x-auto"><div style={{gridTemplateColumns:watchColumns}} className="grid min-w-[860px] justify-start gap-4 border-b border-border px-4 py-2 text-xs text-muted-foreground"><span>名称 / 代码</span><span className="text-right">最新价</span><button onClick={()=>setSort(sort==="default"?"rise":sort==="rise"?"fall":"default")} className="text-right">涨跌幅 {sort==="rise"?"↓":sort==="fall"?"↑":"↕"}</button><span className="text-right">成交量（日累计）</span><span className="text-right" title="最近交易日累计成交量与上一交易日全日量比较，非同一时刻同比；币安按UTC自然日">较前一日全日量</span></div>
  {!state?<p role="status" className="p-5 text-sm text-muted-foreground">{error?"自选读取失败，请刷新重试":"正在读取自选…"}</p>:!rows.length?<p className="p-5 text-sm text-muted-foreground">{active==="all"?"还没有自选，点击“添加标的”加入股票、指数或合约。":"此分组暂无标的，可直接添加，或在“全部”中编辑分组归属。"}</p>:rows.map(i=>{const q=quotes[i.symbol],change=q?.change_pct,tone=watchPriceTone(i,change,colorMode),volumeTone=q?.volume_change_pct==null||q?.volume_change_pct===0?"text-foreground":colorMode==="green-up"?(q.volume_change_pct>0?"text-success":"text-danger"):(q.volume_change_pct>0?"text-danger":"text-success");return <div key={i.symbol} className="border-b border-border/50 last:border-0">
   <button onContextMenu={event=>{event.preventDefault();setContext({symbol:i.symbol,x:event.clientX,y:event.clientY});}} onClick={()=>setSelected(q?{...q,key:i.symbol,name:i.name}: {key:i.symbol,name:i.name,price:null,change:null,change_pct:null,quote_time:null,source:"",note:"报价暂未取得"})} style={{gridTemplateColumns:watchColumns}} className={`grid w-full min-w-[860px] justify-start items-center gap-4 px-4 py-1.5 text-left hover:bg-muted ${context?.symbol===i.symbol?"bg-muted":""}`}>
    <span className="min-w-0 leading-tight"><span className={`block truncate text-sm font-semibold ${tone}`}>{i.name}</span><span className="block truncate text-[11px] font-normal text-foreground/65">{i.symbol.replace('binance:','')} · {i.kind==="contract"?"永续合约 · USDT":i.kind==="index"?"指数/宏观":"股票/ETF"}</span></span>
    <span className={`text-right font-mono text-base font-bold tabular-nums ${tone}`}>{price(q?.price)}</span><span className={`justify-self-end rounded px-2 py-1 text-right font-mono text-sm font-bold tabular-nums ${tone}`}>{change==null?"—":`${change>0?"+":""}${change.toFixed(2)}%`}</span>
    <span title={`${q?.volume_note||"成交量暂不可用"}；来源：${q?.volume_source||"—"}`} className={`text-right font-mono text-sm font-semibold tabular-nums ${volumeTone}`}><span className="block">{volumeText(q?.volume)}</span><span className="text-[10px] font-normal text-muted-foreground">{q?.volume!=null?`${q.volume_unit||"源单位"} · ${q.volume_date?new Date(q.volume_date*1000).toLocaleDateString("zh-CN",{timeZone:i.kind==="contract"?"UTC":undefined}):""}`:""}</span></span>
    <span title={q?.volume_note||"成交量暂不可用"} className={`text-right font-mono text-sm font-semibold tabular-nums ${volumeTone}`}><span className="block">{q?.volume_change_pct==null?"—":`${q.volume_change_pct>0?"+":""}${q.volume_change_pct.toFixed(2)}%`}</span><span className="text-[10px] font-normal text-muted-foreground">{q?.previous_volume!=null?`前日 ${volumeText(q.previous_volume)}`:""}</span></span>
   </button>
   <p className="px-4 pb-1 text-[9px] leading-tight text-muted-foreground">{q?.price==null?q?.note||"正在获取报价…":`${q.source} · ${q.quote_time?typeof q.quote_time==="number"?new Date(q.quote_time*1000).toLocaleString("zh-CN"):q.quote_time:"未提供报价时间"}${i.kind==="contract"?" · 24小时口径":""}`}</p>
   {edit&&state&&<div className="flex flex-wrap items-center gap-3 px-4 py-2 text-[11px]">{state.groups.map(g=><label key={g.id} className="flex items-center gap-1"><input type="checkbox" disabled={saving} checked={i.groups.includes(g.id)} onChange={e=>void save({...state,items:state.items.map(x=>x.symbol===i.symbol?{...x,groups:e.target.checked?[...x.groups,g.id]:x.groups.filter(id=>id!==g.id)}:x)})}/>{g.name}</label>)}<button disabled={saving} onClick={()=>void save({...state,items:state.items.filter(x=>x.symbol!==i.symbol)})} className="ml-auto text-muted-foreground">从全部移除</button></div>}
  </div>;})}
  </div>
  {context&&state&&<div ref={contextMenu} data-watch-context-menu role="menu" aria-label="自选分组操作" onContextMenu={event=>event.preventDefault()}
    style={{left:Math.max(8,Math.min(context.x,window.innerWidth-236)),top:Math.max(8,Math.min(context.y,window.innerHeight-280))}}
    className="fixed z-[100] max-h-[70vh] w-56 overflow-y-auto rounded-md border border-border bg-card p-2 shadow-xl">
    <p className="px-2 py-1 text-xs font-semibold">添加到 / 移出分组</p>
    {active!=="all"&&state.items.find(value=>value.symbol===context.symbol)?.groups.includes(active)&&<button type="button" role="menuitem" disabled={saving}
      onClick={()=>void toggleContextGroup(context.symbol,active)} className="mb-1 w-full rounded bg-destructive/10 px-2 py-1.5 text-left text-sm text-destructive hover:bg-destructive/15 disabled:opacity-50">
      从“{group?.name??"当前分组"}”移除
    </button>}
    {active==="all"&&<button type="button" role="menuitem" disabled={saving}
      onClick={async()=>{if(await save({...state,items:state.items.filter(value=>value.symbol!==context.symbol)}))setContext(null);}}
      className="mb-1 w-full rounded bg-destructive/10 px-2 py-1.5 text-left text-sm text-destructive hover:bg-destructive/15 disabled:opacity-50">
      从全部自选移除
    </button>}
    {state.groups.length?state.groups.map(g=>{const item=state.items.find(value=>value.symbol===context.symbol);const included=Boolean(item?.groups.includes(g.id));return <button key={g.id} type="button" role="menuitemcheckbox" aria-checked={included} disabled={saving}
      onClick={()=>void toggleContextGroup(context.symbol,g.id)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted/40 disabled:opacity-50">
      <span className="w-4 text-primary">{included?"✓":"＋"}</span><span className="min-w-0 flex-1 truncate">{g.name}</span><span className="text-[10px] text-muted-foreground">{included?"已加入":"加入"}</span>
    </button>;}):<p className="px-2 py-2 text-xs text-muted-foreground">还没有分组，请先点“编辑分组”创建“关注”“持仓”或其他分组。</p>}
    <p className="mt-1 border-t border-border px-2 pt-2 text-[10px] leading-4 text-muted-foreground">“持仓”这里只是自选分组，不会记入真实交易台账。</p>
  </div>}
  {!!rows.length&&<p className="px-4 py-2 text-[10px] text-muted-foreground">成交量比较：当日累计对比前一交易日全天，非昨日同时刻；币安按 UTC 日统计，非滚动24小时量。</p>}
  {selected&&<Details key={selected.key} item={selected} close={()=>setSelected(null)}/>}
 </section>;
}
