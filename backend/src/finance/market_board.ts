import { execFile } from "node:child_process";
import path from "node:path";
const cache = new Map<string, { at: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();
export async function boardData(root: string, query: Record<string, string>): Promise<unknown> {
 const mode = ["chart","catalog","contracts","watch","dd373"].includes(query.mode) ? query.mode : "quotes";
 const standalone = ["catalog","contracts","dd373"].includes(mode);
 const arg = mode === "chart" ? query.symbol : mode === "watch" ? query.symbols : standalone ? mode : query.group;
 const period = query.period || "day";
 const allowed = mode === "chart" ? ["sh000001","sz399001","sz399006","sz399673","sh000688","sh000680","sh000300","hkHSI","hkHSTECH","usIXIC","NDX","SPX","usDJI","N225","KS200","GC","SI","BZ","DXY","TNX","QQQUSDT","SQQQUSDT","XAGUSDT"] : ["A股","港股","美股","海外","商品宏观","币安合约"];
 const symbolOk=(s:string)=>allowedSymbols.includes(s)||/^(?:binance:[A-Z0-9]{2,20}USDT|\d{6}|\d{5}\.HK|[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?)$/.test(s);
 const allowedSymbols=["sh000001","sz399001","sz399006","sz399673","sh000688","sh000680","sh000300","hkHSI","hkHSTECH","usIXIC","NDX","SPX","usDJI","N225","KS200","GC","SI","BZ","DXY","TNX","QQQUSDT","SQQQUSDT","XAGUSDT"];
 let valid=false;
 if(mode==="watch"){try{const keys=JSON.parse(arg||"null");valid=Array.isArray(keys)&&keys.length<=100&&keys.every(k=>typeof k==="string"&&symbolOk(k));}catch{}}
 else valid=standalone||(mode==="chart"?!!arg&&symbolOk(arg):!!arg&&allowed.includes(arg));
 if (!arg || !valid || arg.length > 5000 || !["day", "week", "month", "intraday", "five", "m15", "h1", "h4"].includes(period)) throw new Error("Invalid board request");
 const key = JSON.stringify([mode, arg, mode !== "chart" ? "" : period]);
 const ttl = mode === "dd373" ? 10 * 60_000
  : mode === "catalog" ? 3600000 : mode === "contracts" ? 300000 : mode === "watch" ? 30000 : mode === "quotes" ? (arg === "币安合约" ? 30000 : 60000) : mode === "chart" && ["intraday", "five", "m15", "h1", "h4"].includes(period) ? 60000 : 900000;
 const old = cache.get(key);
 const refreshTrend = mode === "dd373" && query.refresh === "1";
 if (!refreshTrend && old && Date.now() - old.at < ttl) return old.value;
 const running = pending.get(key); if (running) return running;
 const task = new Promise<unknown>((resolve, reject) => {
  execFile(process.env.BBTRADING_PYTHON || path.join(root, ".venv", "Scripts", "python.exe"), [path.join(root, "scripts", "local", "market_board.py"), mode, arg, period], { timeout: 65000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
   if (err) { reject(new Error("Data source unavailable")); return; }
   try {
    const value = JSON.parse(stdout);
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
