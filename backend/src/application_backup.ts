import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { safePath } from "./service.ts";
import { atomicWrite } from "./fsutil.ts";
import { validateBrowserBackup } from "./browser_backup.ts";
import { validateWatchBoard } from "./finance/watch_board.ts";
import { validateAccountState } from "./finance/personal_accounts.ts";

type Context={dataRoot:string};
type FileEntry={path:string;content:string;sha256:string};
type Business={version:1;scope?:"bb";files:FileEntry[]};
export type ApplicationBackup={format:"bbtrading-application-backup";version:1;createdAt:string;browser:Record<string,unknown>;business:Business;sha256:string};
type Operation={id:string;createdAt:string;state:"prepared"|"applying"|"completed"|"rolled-back";mode:"full"|"browser";beforeDigest:string;afterDigest?:string;target:Business|null;undoOf?:string};
const LIMIT=128*1024*1024, FILE_LIMIT=32*1024*1024, MAX_FILES=4000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const roots=["watch-board.json","personal-accounts.json","ledger","knowledge","news-archive","newspaper","runs"];
const hash=(value:string|Buffer)=>crypto.createHash("sha256").update(value).digest("hex");
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
export class BackupError extends Error {}
export function allowedBusinessFile(name:string):boolean {
 if(name.includes("\\")||name.split("/").some(part=>!part||part==="."||part===".."||/[. ]$/.test(part)))return false;
 return name==="watch-board.json"||name==="personal-accounts.json"||/^ledger\/[a-z][a-z0-9_]{0,31}\.json$/.test(name)
  ||name==="knowledge/manifest.json"
  ||/^knowledge\/companies\/[A-Z]{2}_[A-Za-z0-9._-]{1,32}\/(?:latest\.md|runs\/[A-Za-z0-9_-]+\.md)$/.test(name)
  ||/^knowledge\/reports\/(?:manifest\.json|files\/[a-f0-9]{32}\.(?:pdf|docx|txt|md)|texts\/[a-f0-9]{32}\.txt)$/.test(name)
  ||/^news-archive\/(?:calendar-20\d{2}-\d{2}-\d{2}|watch-\d{6})\.json$/.test(name)
  ||/^newspaper\/(?:issue-(?:(?:(?:daily|weekly)-)?20\d{2}-\d{2}-\d{2}(?:-\d{2})?|range-(?:hourly|daily|weekly)-\d{12}-\d{12})|evidence)\.json$/.test(name)
  ||/^runs\/[A-Za-z0-9_-]{1,96}\/(?:report\.md|manifest\.json|evidence\.json)$/.test(name);
}
function noCredentials(value:unknown):void {
 if(Array.isArray(value)){for(const item of value)noCredentials(item);return;}
 if(!object(value))return;
 for(const [key,item]of Object.entries(value)){
  if(/^(?:api[_-]?key|authorization|access[_-]?token|refresh[_-]?token|password|cookie|client[_-]?secret)$/i.test(key))throw new BackupError("业务记录中发现凭据字段，未导出或恢复，请先检查记录内容。");
  noCredentials(item);
 }
}
function validateFiles(business:unknown):Business {
 if(!object(business)||business.version!==1||(business.scope!==undefined&&business.scope!=="bb")||!Array.isArray(business.files)||business.files.length>MAX_FILES)throw new BackupError("本机业务备份格式不正确。");
 const seen=new Set<string>();let total=0;
 const files=business.files.map(raw=>{
  if(!object(raw)||typeof raw.path!=="string"||!allowedBusinessFile(raw.path)||seen.has(raw.path.toLowerCase())||typeof raw.content!=="string"||typeof raw.sha256!=="string")throw new BackupError("备份含重复或未允许的文件路径。");
  seen.add(raw.path.toLowerCase());
  if(raw.content.length>Math.ceil(FILE_LIMIT/3)*4)throw new BackupError("单个业务文件超过32 MiB。");
  const bytes=Buffer.from(raw.content,"base64");total+=bytes.length;
  if(bytes.toString("base64")!==raw.content||hash(bytes)!==raw.sha256)throw new BackupError("备份文件校验失败，未恢复。");
  if(total>64*1024*1024)throw new BackupError("本机业务文件总量超过64 MiB，请先单独保护大型资料。");
  if(raw.path.endsWith(".json")){
   let parsed:unknown;try{parsed=JSON.parse(bytes.toString("utf8"));}catch{throw new BackupError("业务JSON文件损坏，未恢复。");}
   noCredentials(parsed);
   if(raw.path==="watch-board.json")try{validateWatchBoard(parsed);}catch{throw new BackupError("自选及分组格式不正确，未恢复。");}
   if(raw.path==="personal-accounts.json")try{validateAccountState(parsed);}catch{throw new BackupError("个人账户格式或金额无效，未导出或恢复。");}
   if(raw.path==="knowledge/reports/manifest.json"){
    if(!object(parsed)||!Array.isArray(parsed.reports)||parsed.reports.some(row=>!object(row)||typeof row.file!=="string"||typeof row.text_file!=="string"||!/^files\/[a-f0-9]{32}\.(?:pdf|docx|txt|md)$/.test(row.file)||!/^texts\/[a-f0-9]{32}\.txt$/.test(row.text_file)))throw new BackupError("资料库索引路径无效。");
   }
  }
  return {path:raw.path,content:raw.content,sha256:raw.sha256};
 });
 const reportIndex=files.find(file=>file.path==="knowledge/reports/manifest.json");
 if(reportIndex){const parsed=JSON.parse(Buffer.from(reportIndex.content,"base64").toString("utf8"));for(const row of parsed.reports)if(!seen.has("knowledge/reports/"+row.file)||!seen.has("knowledge/reports/"+row.text_file))throw new BackupError("资料库缺少索引引用的原文件或提取文本。");}
 return {version:1,...(business.scope==="bb"?{scope:"bb" as const}:{}),files};
}
export function captureBusiness(ctx:Context,validate=true):Business {
 const files:FileEntry[]=[];let total=0;
 function walk(relative:string,depth=0){
  const absolute=safePath(ctx,...relative.split("/"));
  if(!fs.existsSync(absolute))return;
  const stat=fs.lstatSync(absolute);
  if(stat.isSymbolicLink())throw new BackupError("业务目录含链接，已停止备份。");
  if(stat.isDirectory()){
   if(depth>4)return;
   if(!/^(?:ledger|knowledge|knowledge\/companies|knowledge\/companies\/[A-Z]{2}_[A-Za-z0-9._-]{1,32}(?:\/runs)?|knowledge\/reports(?:\/(?:files|texts))?|news-archive|newspaper|runs(?:\/[A-Za-z0-9_-]{1,96})?)$/.test(relative))return;
   for(const name of fs.readdirSync(absolute).sort())walk(relative+"/"+name,depth+1);
  }else if(allowedBusinessFile(relative)){
   if(!stat.isFile()||stat.nlink!==1||stat.size>FILE_LIMIT||files.length>=MAX_FILES)throw new BackupError("业务文件包含链接，或大小、数量超出备份限制。");
   total+=stat.size;if(total>64*1024*1024)throw new BackupError("本机业务文件总量超过64 MiB，未生成或恢复备份。");
   const bytes=fs.readFileSync(absolute);files.push({path:relative,content:bytes.toString("base64"),sha256:hash(bytes)});
  }
 }
 for(const root of roots)walk(root);
 return validate?validateFiles({version:1,scope:"bb",files}):{version:1,scope:"bb",files};
}
function browser(value:unknown):Record<string,unknown>{
 if(Buffer.byteLength(JSON.stringify(value)??"")>64*1024*1024)throw new BackupError("浏览器业务数据超过64 MiB。");
 const result=validateBrowserBackup(value);noCredentials(result);return result;
}
function payloadHash(value:Omit<ApplicationBackup,"sha256">):string{return hash(JSON.stringify([value.format,value.version,value.createdAt,value.browser,value.business]));}
function create(browserSnapshot:Record<string,unknown>,business:Business):ApplicationBackup {
 const value={format:"bbtrading-application-backup" as const,version:1 as const,createdAt:new Date().toISOString(),browser:browserSnapshot,business};
 const snapshot={...value,sha256:payloadHash(value)};
 if(Buffer.byteLength(JSON.stringify(snapshot))>LIMIT)throw new BackupError("完整备份超过128 MiB，未生成文件。");
 return snapshot;
}
export function inspectBackup(input:unknown){
 const raw=object(input)&&input.snapshot?input.snapshot:input;
 if(!object(raw))throw new BackupError("备份格式不正确。");
 if(Buffer.byteLength(JSON.stringify(raw))>LIMIT)throw new BackupError("完整备份超过128 MiB。");
 if(raw.format==="legion-browser-backup"){
  const snapshot=browser(raw);return {mode:"browser" as const,browser:snapshot,business:null,summary:{cards:(snapshot.indexedDB as {decisions:unknown[]}).decisions.length,files:0,mode:"browser"}};
 }
 if(raw.format!=="bbtrading-application-backup"||raw.version!==1||typeof raw.createdAt!=="string"||!Number.isFinite(Date.parse(raw.createdAt))||typeof raw.sha256!=="string")throw new BackupError("不支持的完整备份版本。");
 const checkedBrowser=browser(raw.browser),business=validateFiles(raw.business);
 const value={format:raw.format as ApplicationBackup["format"],version:1 as const,createdAt:raw.createdAt,browser:checkedBrowser,business};
 if(payloadHash(value)!==raw.sha256)throw new BackupError("完整备份摘要不匹配，未恢复。");
 return {mode:"full" as const,browser:checkedBrowser,business,summary:{cards:(checkedBrowser.indexedDB as {decisions:unknown[]}).decisions.length,files:business.files.length,mode:"full",accountsIncluded:business.files.some(file=>file.path==="personal-accounts.json"),preservesAccounts:business.scope!=="bb"}};
}
const backupPath=(ctx:Context,name:string)=>safePath(ctx,"application-backups",name);
function save(ctx:Context,name:string,value:unknown){const file=backupPath(ctx,name);fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});atomicWrite(file,JSON.stringify(value));}
function read<T>(ctx:Context,name:string):T|null{const file=backupPath(ctx,name);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")) as T:null;}
function operation(ctx:Context,id:unknown):Operation {
 if(typeof id!=="string"||!UUID.test(id))throw new BackupError("恢复任务无效。");
 const value=read<Operation>(ctx,"operation-"+id+".json");if(!value)throw new BackupError("未找到恢复任务，请保留当前页面并检查恢复前副本。");return value;
}
export function restoreLocked(ctx:Context):boolean {
 const active=read<{id:string;state?:string}>(ctx,"active.json");if(!active||active.state==="completed"||active.state==="rolled-back")return false;
 const job=operation(ctx,active.id);
 return job.state==="applying"||job.state==="prepared";
}
export function exportApplicationBackup(ctx:Context,current:unknown){
 if(restoreLocked(ctx))throw new BackupError("恢复任务尚未结束，请先确认恢复结果。");
 const snapshot=create(browser(current),captureBusiness(ctx));save(ctx,"last-export.json",{createdAt:snapshot.createdAt,files:snapshot.business.files.length,cards:(snapshot.browser.indexedDB as {decisions:unknown[]}).decisions.length});return snapshot;
}
export function prepareRestore(ctx:Context,input:unknown,current:unknown){
 if(restoreLocked(ctx))throw new BackupError("已有恢复任务，请勿在多个页面同时恢复。");
 const target=inspectBackup(input),previous=create(browser(current),captureBusiness(ctx));
 const last=backupStatus(ctx).recoveries[0];
 const id=crypto.randomUUID(),job:Operation={id,createdAt:new Date(Math.max(Date.now(),last?Date.parse(last.createdAt)+1:0)).toISOString(),state:"prepared",mode:target.mode,beforeDigest:hash(JSON.stringify(previous.business)),target:target.business};
 save(ctx,"recovery-"+id+".json",previous);save(ctx,"operation-"+id+".json",job);save(ctx,"active.json",{id,state:"prepared"});
 return {id,summary:target.summary,protectedAt:job.createdAt};
}
function replaceBusiness(ctx:Context,target:Business){
 target=validateFiles(target);
 const current=captureBusiness(ctx,false),next=new Set(target.files.map(file=>file.path));
 for(const file of target.files){const dest=safePath(ctx,...file.path.split("/"));fs.mkdirSync(path.dirname(dest),{recursive:true});atomicWrite(dest,Buffer.from(file.content,"base64"));}
 for(const file of current.files)if(!next.has(file.path)&&!(file.path==="personal-accounts.json"&&target.scope!=="bb"))fs.unlinkSync(safePath(ctx,...file.path.split("/")));
}
export function prepareUndo(ctx:Context,id:unknown,current:unknown){
 if(!id||backupStatus(ctx).undoId!==id)throw new BackupError("没有可撤销的上次导入，请刷新页面。");
 const original=operation(ctx,id),previous=recoveryBackup(ctx,id);
 const prepared=prepareRestore(ctx,original.mode==="browser"?previous.browser:previous,current);
 const job=operation(ctx,prepared.id);job.undoOf=original.id;save(ctx,"operation-"+job.id+".json",job);
 return prepared;
}
export function commitRestore(ctx:Context,id:unknown,hooks:{replace?:typeof replaceBusiness}={}){
 const job=operation(ctx,id);
 if(job.state==="completed")return {ok:true,state:job.state};
 if(job.state!=="prepared")throw new BackupError("恢复任务未就绪，请先确认恢复状态。");
 if(read<{id:string}>(ctx,"active.json")?.id!==job.id)throw new BackupError("此恢复任务已被新任务替代，未写入数据。");
 if(hash(JSON.stringify(captureBusiness(ctx)))!==job.beforeDigest)throw new BackupError("本机业务数据已被其他页面修改，已停止恢复。");
 const previous=read<ApplicationBackup>(ctx,"recovery-"+job.id+".json");if(!previous)throw new BackupError("恢复前副本缺失，未写入数据。");
 job.state="applying";save(ctx,"operation-"+job.id+".json",job);save(ctx,"active.json",{id:job.id,state:job.state});
 try{
  if(job.target)(hooks.replace??replaceBusiness)(ctx,job.target);
  job.afterDigest=hash(JSON.stringify(captureBusiness(ctx)));job.state="completed";job.target=null;save(ctx,"operation-"+job.id+".json",job);save(ctx,"active.json",{id:job.id,state:job.state});
  return {ok:true,state:job.state};
 }catch{
  try{replaceBusiness(ctx,previous.business);job.state="rolled-back";job.target=null;save(ctx,"operation-"+job.id+".json",job);save(ctx,"active.json",{id:job.id,state:job.state});}catch{throw new BackupError("本机恢复和回退未完成，请停止修改数据并使用恢复前副本。");}
  throw new BackupError("本机恢复失败，已回退并保留恢复前副本。");
 }
}
export function rollbackRestore(ctx:Context,id:unknown){
 const job=operation(ctx,id);
 if(job.state==="rolled-back")return {ok:true,state:job.state};
 if(restoreLocked(ctx)&&read<{id:string}>(ctx,"active.json")?.id!==job.id)throw new BackupError("另一个恢复任务尚未结束，未执行回退。");
 if(job.state==="completed"&&hash(JSON.stringify(captureBusiness(ctx)))!==job.afterDigest)throw new BackupError("恢复后业务数据已有新修改，未自动覆盖，请使用恢复前副本处理。");
 if(job.state!=="prepared"){
  const previous=read<ApplicationBackup>(ctx,"recovery-"+job.id+".json");if(!previous)throw new BackupError("恢复前副本缺失。");
  replaceBusiness(ctx,previous.business);
 }
 job.state="rolled-back";job.target=null;save(ctx,"operation-"+job.id+".json",job);save(ctx,"active.json",{id:job.id,state:job.state});return {ok:true,state:job.state};
}
export function restoreStatus(ctx:Context,id:unknown){const job=operation(ctx,id);return {id:job.id,state:job.state,mode:job.mode,protectedAt:job.createdAt};}
export function recoveryBackup(ctx:Context,id:unknown){const job=operation(ctx,id);const value=read<ApplicationBackup>(ctx,"recovery-"+job.id+".json");if(!value)throw new BackupError("恢复前副本不存在。");return value;}
export function backupStatus(ctx:Context){
 const dir=backupPath(ctx,"");
 const jobs=fs.existsSync(dir)?fs.readdirSync(dir).filter(name=>/^operation-[a-f0-9-]{36}\.json$/.test(name)).map(name=>read<Operation>(ctx,name)!).filter(Boolean).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)):[];
 const recoveries=jobs.slice(0,5).map(job=>({id:job.id,createdAt:job.createdAt,state:job.state}));
 const locked=restoreLocked(ctx),active=read<{id:string}>(ctx,"active.json");
 const latest=jobs.find(job=>job.state==="completed");
 return {lastExport:read(ctx,"last-export.json"),recoveries,locked,activeId:locked?active?.id:null,undoId:latest&&!latest.undoOf?latest.id:null,limitMiB:128,locations:{business:path.resolve(ctx.dataRoot)}};
}
