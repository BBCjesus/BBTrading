import {useEffect,useState} from "react";
import {useMarketEnhancement} from "@/hooks/useMarketEnhancement";
import {isEnhancedSymbol,marketQuoteSymbol} from "@/lib/marketAccess";
import {backend} from "@/lib/backend";
import {parseSearch,MARKET_TAG} from "@/lib/symbolSearch";
import type {WatchItem} from "@/lib/watchBoard";

export type WatchCandidate={symbol:string;name:string;kind:WatchItem["kind"];market:string;source:string};
type Catalog={symbol:string;name:string;group:string};
type Contract={symbol:string;base:string;name:string};
const aliases:Record<string,string>={usIXIC:"纳斯达克 nasdaq nasidake",NDX:"纳斯达克100 nasdaq nasidake",SPX:"标普500 biaopu",usDJI:"道琼斯 daoqiongsi",bj899050:"北证50 北交所 beizheng beijiaosuo",sh000001:"上证 shangzheng",sz399001:"深证 shenzheng",sz399006:"创业板 chuangyeban",GC:"黄金 huangjin gold",SI:"白银 baiyin silver",BZ:"原油 yuanyou brent",TNX:"美债 meizhai",DXY:"美元 meiyuan",hkHSI:"恒生 hengsheng",hkHSTECH:"恒生科技 hengshengkeji",KS200:"韩国 hanguo",N225:"日经 rijing"};
export function catalogMatches(query:string,catalog:Catalog[],contracts:Contract[]):WatchCandidate[]{
 const q=query.trim().toLowerCase();if(!q)return [];
 return [...catalog.filter(c=>`${c.symbol} ${c.name} ${aliases[c.symbol]||""}`.toLowerCase().includes(q)).map(c=>({symbol:c.symbol,name:c.name,kind:"index" as const,market:c.group,source:c.symbol==="KS200"?"东方财富":/^(sh|sz|hk|us)/.test(c.symbol)?"腾讯报价 · 历史按周期选源":"国内优先 · 按品种选源"})),
 ...contracts.filter(c=>`${c.symbol} ${c.base} ${c.base==="XAG"?"白银 baiyin":c.base==="XAUT"||c.base==="XAU"?"黄金 huangjin":""}`.toLowerCase().includes(q)).map(c=>({symbol:`binance:${c.symbol}`,name:c.name,kind:"contract" as const,market:"币安 · USDT永续",source:"币安 USDⓈ-M"}))];
}
export function WatchSymbolSearch({value,picked,onChange,onPick,label="搜索自选标的"}:{label?:string;value:string;picked:WatchCandidate|null;onChange:(v:string)=>void;onPick:(v:WatchCandidate)=>void}){
 const enhanced=useMarketEnhancement();
 const selected=picked&&(enhanced||!isEnhancedSymbol(picked.symbol,picked.kind))?picked:null;
 const [local,setLocal]=useState<{query:string;items:WatchCandidate[];errors:string[]}|null>(null);
 const [stocks,setStocks]=useState<{query:string;items:WatchCandidate[];error:string}|null>(null);
 const [retry,setRetry]=useState(0);const query=value.trim();
 useEffect(()=>{if(!query||selected)return;const ctl=new AbortController();let live=true;
  const timer=setTimeout(()=>{
   const read=async(url:string)=>{const r=await fetch(url,{signal:ctl.signal});const d=await r.json();if(!r.ok||d.error)throw new Error("目录连接失败");return d;};
   void Promise.allSettled([read("/api/board?mode=catalog"),enhanced?read("/api/board?mode=contracts"):Promise.resolve({items:[]})]).then(([a,b])=>{if(live)setLocal({query,items:catalogMatches(query,a.status==="fulfilled"?a.value.items:[],b.status==="fulfilled"?b.value.items:[]),errors:[...(a.status==="rejected"?["指数目录暂不可用"]:[]),...(b.status==="rejected"?["币安合约目录暂不可用"]:[])]});});
   void backend.runTool<unknown>("search",{query},ctl.signal).then(out=>{if(!live)return;const d=parseSearch(out);setStocks({query,items:d.ok?d.matches.filter(m=>enhanced||m.market!=="US").map(m=>({symbol:marketQuoteSymbol(m.symbol,m.market),name:m.name,kind:"stock",market:`${MARKET_TAG[m.market]} · ${/ETF|基金/i.test(m.name+" "+m.kind)?"ETF/基金":"股票"}`,source:m.market==="CN"?"腾讯报价 · 腾讯/东财图表":"国内优先 · 历史按周期选源"})):[],error:d.ok?"":"股票搜索暂不可用"});}).catch(()=>{if(live)setStocks({query,items:[],error:"股票搜索连接失败"});});
  },300);return()=>{live=false;ctl.abort();clearTimeout(timer);};
 },[query,selected,retry,enhanced]);
 const readyLocal=local?.query===query,readyStocks=stocks?.query===query;
 const items=[...(readyLocal?local.items:[]),...(readyStocks?stocks.items:[])].filter(c=>enhanced||!isEnhancedSymbol(c.symbol,c.kind)).sort((a,b)=>Number(b.symbol.replace("binance:","").toLowerCase()===query.toLowerCase())-Number(a.symbol.replace("binance:","").toLowerCase()===query.toLowerCase()));
 const errors=[...(readyLocal?local.errors:[]),...(readyStocks&&stocks.error?[stocks.error]:[])];
 return <div className="w-full space-y-2"><input aria-label={label} value={value} maxLength={30} onChange={e=>onChange(e.target.value)} placeholder={enhanced?"搜索代码、名称或拼音，如 AAPL、宁德时代、纳斯达克":"搜索代码、名称或拼音，如 宁德时代、恒生、纳斯达克"} className="w-full max-w-xl rounded border border-border bg-background p-2"/>
 {query&&selected?<p className="text-primary">✓ {selected.name} · {selected.symbol.replace("binance:","")} · {selected.market} · {selected.source}</p>:query&&<>
 {(!readyLocal||!readyStocks)&&<p role="status" className="text-muted-foreground">正在搜索…</p>}
 {!!items.length&&<div role="listbox" aria-label="标的搜索结果" className="max-h-64 overflow-y-auto rounded border border-border">{items.slice(0,40).map(c=><button type="button" role="option" aria-selected={false} key={`${c.kind}:${c.symbol}`} onClick={()=>onPick(c)} className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left hover:bg-muted/30"><span><span className="block">{c.name} · {c.symbol.replace("binance:","")}</span><span className="text-muted-foreground">{c.market} · {c.source}</span></span><span className="shrink-0 text-primary">选择</span></button>)}</div>}
 {readyLocal&&readyStocks&&!items.length&&<p role="status" className="text-muted-foreground">{errors.length?"暂未取得匹配结果，部分数据源连接失败。":"未找到匹配标的，请检查名称或完整代码。"}</p>}
 {!!errors.length&&<p role="alert" className="text-warning">{errors.join("；")} <button type="button" className="underline" onClick={()=>{setLocal(null);setStocks(null);setRetry(x=>x+1);}}>重试</button></p>}
 </>}
 </div>;
}
