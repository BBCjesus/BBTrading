import {execFile} from "node:child_process";
import path from "node:path";
import {readWatchBoard} from "./watch_board.ts";
// 公开版按页面请求接收国内资讯；后台调度仍须显式启用。
export const NEWS_RECEIVING_PAUSED = false;
type NewsResult={items:Record<string,unknown>[];sources:{source:string;ok:boolean;message?:string;count?:number}[];note:string;fetched_at:number;paused?:boolean};
const cache=new Map<string,{at:number;value:NewsResult}>();
const pending=new Map<string,Promise<NewsResult>>();
export function retainNews(value:NewsResult,previous?:NewsResult):NewsResult {
 if(!previous)return value;
 const failed=new Set(value.sources.filter(source=>!source.ok).map(source=>source.source));
 if(!failed.size)return value;
 const retained=previous.items.filter(item=>failed.has(String(item.source)));
 if(!retained.length)return value;
 const items=[...new Map([...retained,...value.items].map(item=>[item.id,item])).values()];
 return {...value,items,fetched_at:value.sources.some(source=>source.ok)?value.fetched_at:previous.fetched_at,
  note:value.note+" 部分来源更新失败，保留该来源旧条目及原发布时间。"};
}
export function newsRequest(query:Record<string,string>):{mode:string;arg:string;category:string} {
 const mode=query.mode||"flash",category=query.category||"announcements",arg=mode==="calendar"?query.date||new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(new Date()):mode==="watch"?query.symbol||"":"";
 if(!["flash","calendar","watch","ipo","lockup"].includes(mode)||!["announcements","major","questions","reports","news"].includes(category))throw new Error("请选择有效的资讯栏目。");
 if(mode==="watch"&&!/^(?:\d{6}|\d{5}\.HK|binance:[A-Z0-9]{2,20}USDT|(?:sh|sz|hk|us)[A-Za-z0-9]{2,20}|[A-Z][A-Z0-9.-]{0,20})$/.test(arg))throw new Error("请从自选名单中选择标的。");
 if(mode==="calendar"&&(!/^20\d{2}-\d{2}-\d{2}$/.test(arg)||!Number.isFinite(Date.parse(arg))||new Date(arg).toISOString().slice(0,10)!==arg))throw new Error("请选择有效日期。");
 return {mode,arg,category};
}
export function newsData(root:string,query:Record<string,string>,options:{newspaper?:boolean;archive?:boolean}={}):Promise<NewsResult>{
 const {mode,arg,category}=newsRequest(query);const key=JSON.stringify([path.resolve(root),mode,arg,mode==="watch"?category:""]);const old=cache.get(key);
 if((NEWS_RECEIVING_PAUSED&&!options.newspaper&&!options.archive)||query.cache_only==="1")return Promise.resolve({...old?.value,items:old?.value.items??[],sources:old?.value.sources??[],fetched_at:old?.value.fetched_at??0,note:NEWS_RECEIVING_PAUSED?"资讯接收已暂停。":"仅显示已有缓存。",paused:NEWS_RECEIVING_PAUSED});
 const ttl=mode==="flash"?60000:mode==="calendar"?300000:600000;
 if(old&&Date.now()-old.at<(query.refresh==="1"?10000:old.value.sources.some(s=>s.ok)?ttl:30000))return Promise.resolve(old.value);
 const running=pending.get(key);if(running)return running;
 const task=new Promise<NewsResult>((resolve,reject)=>execFile(process.env.BBTRADING_PYTHON || path.join(root,".venv","Scripts","python.exe"),[path.join(root,"scripts","local","news_hub.py"),mode,arg,category],{windowsHide:true,timeout:55000,maxBuffer:2*1024*1024},(error,stdout)=>{
  if(error){reject(new Error("资讯服务连接失败，请稍后重试。"));return;}
  try{const parsed=JSON.parse(stdout) as NewsResult;if(!Array.isArray(parsed.items)||!Array.isArray(parsed.sources))throw new Error();const value=retainNews(parsed,old?.value);if(cache.size>=48)cache.delete(cache.keys().next().value!);cache.set(key,{at:Date.now(),value});resolve(value);}catch{reject(new Error("资讯数据格式异常，请稍后重试。"));}
 }));pending.set(key,task);void task.finally(()=>pending.delete(key)).catch(()=>{});return task;
}
export function newsWatch(dataRoot:string){return readWatchBoard(dataRoot).items.map(i=>({symbol:i.symbol,name:i.name,kind:i.kind}));}
