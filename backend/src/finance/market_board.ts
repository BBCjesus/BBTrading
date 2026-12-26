import { execFile } from "node:child_process";
import path from "node:path";
const cache = new Map<string, { at: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();
const retryAfter = new Map<string, number>();
type QuoteData = { items?: { key: string; price: number | null; note?: string; stale?: boolean }[]; bars?: unknown[]; error?: string; stale?: boolean; coverage_note?: string };
export function retainQuotes(value: QuoteData, previous?: QuoteData): QuoteData {
 if(value.error&&previous?.bars?.length)return {...previous,stale:true,coverage_note:"本轮历史更新失败，保留上次完整来源及原数据时间；"+(previous.coverage_note??"")};
 if (!value.items || !previous?.items) return value;
 const prior = new Map(previous.items.map(item=>[item.key,item]));
 return {...value,items:value.items.map(item=>item.price==null&&prior.get(item.key)?.price!=null
  ? {...prior.get(item.key)!,stale:true,note:(prior.get(item.key)!.note??"").replace(/；本轮更新失败.*$/u,"")+"；本轮更新失败，保留原报价时间"} : item)};
}
export async function boardData(root: string, query: Record<string, string>): Promise<unknown> {
 const mode = ["chart","catalog","contracts","watch","dd373"].includes(query.mode) ? query.mode : "quotes";
 const standalone = ["catalog","contracts","dd373"].includes(mode);
 const arg = mode === "chart" ? query.symbol : mode === "watch" ? query.symbols : standalone ? mode : query.group;
 const period = query.period || "day";
 const allowed = mode === "chart" ? ["sh000001","bj899050","sz399001","sz399006","sz399673","sh000688","sh000680","sh000300","hkHSI","hkHSTECH","usIXIC","NDX","SPX","usDJI","N225","KS200","GC","SI","BZ","DXY","TNX","QQQUSDT","SQQQUSDT","XAGUSDT"] : ["A股","港股","美股","海外","商品宏观","币安合约"];
 const symbolOk=(s:string)=>allowedSymbols.includes(s)||/^(?:us[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?|binance:[A-Z0-9]{2,20}USDT|\d{6}|\d{5}\.HK|[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?)$/.test(s);
 const allowedSymbols=["sh000001","bj899050","sz399001","sz399006","sz399673","sh000688","sh000680","sh000300","hkHSI","hkHSTECH","usIXIC","NDX","SPX","usDJI","N225","KS200","GC","SI","BZ","DXY","TNX","QQQUSDT","SQQQUSDT","XAGUSDT"];
 let valid=false;
 if(mode==="watch"){try{const keys=JSON.parse(arg||"null");valid=Array.isArray(keys)&&keys.length<=100&&keys.every(k=>typeof k==="string"&&symbolOk(k));}catch{}}
 else valid=standalone||(mode==="chart"?!!arg&&symbolOk(arg):!!arg&&allowed.includes(arg));
 if (!arg || !valid || arg.length > 5000 || !["day", "week", "month", "intraday", "five", "m15", "h1", "h4"].includes(period)) throw new Error("Invalid board request");
 const key = JSON.stringify([path.resolve(root),mode, arg, mode !== "chart" ? "" : period]);
 const ttl = mode === "dd373" ? 10 * 60_000
  : mode === "catalog" ? 3600000 : mode === "contracts" ? 300000 : mode === "watch" ? 30000 : mode === "quotes" ? (arg === "币安合约" ? 30000 : 60000) : mode === "chart" && ["intraday", "five", "m15", "h1", "h4"].includes(period) ? 60000 : 900000;
 const old = cache.get(key);
 if ((retryAfter.get(key)??0)>Date.now()) {
  if (old) {
   const value = old.value as QuoteData;
   return {...value,stale:true,coverage_note:"来源暂不可用，保留上次完整来源及原数据时间",items:value.items?.map(item=>({...item,stale:true,note:"来源暂不可用，保留上次数据和原报价时间"}))};
  }
  throw new Error("来源暂不可用，请稍后重试。");
 }
 const refreshTrend = mode === "dd373" && query.refresh === "1";
 if (!refreshTrend && old && Date.now() - old.at < ttl) return old.value;
 const running = pending.get(key); if (running) return running;
 const task = new Promise<unknown>((resolve, reject) => {
  execFile(process.env.BBTRADING_PYTHON || path.join(root, ".venv", "Scripts", "python.exe"), [path.join(root, "scripts", "local", "market_board.py"), mode, arg, period], { timeout: 65000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: {...process.env,BBTRADING_NODE:process.execPath} }, (err, stdout) => {
   if (err) {
    retryAfter.set(key,Date.now()+60_000);
    if(old){const value=old.value as QuoteData;resolve({...value,stale:true,coverage_note:"本轮历史更新失败，保留原数据时间",items:value.items?.map(item=>({...item,stale:true,note:"本轮更新失败，保留原报价时间"}))});}
    else reject(new Error("Data source unavailable"));
    return;
   }
   try {
    const parsed = JSON.parse(stdout);
    const value = retainQuotes(parsed,old?.value as QuoteData|undefined) as typeof parsed;
    if(parsed.error||((mode==="watch"||mode==="quotes")&&parsed.items?.length&&parsed.items.every((item:{price?:number|null})=>item.price==null))){
     if(retryAfter.size>=100)retryAfter.delete(retryAfter.keys().next().value!);
     retryAfter.set(key,Date.now()+60_000);
    }else retryAfter.delete(key);
    if (!value.error) {
     const at = Date.now();
     if (mode === "dd373") value.checkedAt = at;
     if (cache.size >= 100) cache.delete(cache.keys().next().value!);
     cache.set(key, { at, value });
    }
    resolve(value);
   } catch { reject(new Error("Invalid data response")); }
  });
 });
 pending.set(key, task);
 try { return await task; } finally { pending.delete(key); }
}
