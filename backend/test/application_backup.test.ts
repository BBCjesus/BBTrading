import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { exportApplicationBackup, inspectBackup, prepareRestore, prepareUndo, backupStatus, commitRestore, rollbackRestore, captureBusiness, recoveryBackup, restoreStatus, restoreLocked, allowedBusinessFile } from "../src/application_backup.ts";

const root=path.resolve(import.meta.dirname,"../../.local/backup-verification");fs.mkdirSync(root,{recursive:true});
const fixture=(title="虚构")=>({format:"legion-browser-backup",version:1,app:"bbtrading",account:"",profile:"11111111-1111-4111-8111-111111111111",tab:"22222222-2222-4222-8222-222222222222",origin:"http://127.0.0.1",capturedAt:new Date().toISOString(),localStorage:{"bb-news-saved-v1":"[]"},sessionStorage:{},indexedDB:{present:true,decisions:[{id:"test",title,createdAt:1,notes:{decision:"虚构笔记"},images:{}}]}});
function context(){return {dataRoot:fs.mkdtempSync(path.join(root,"case-"))};}
function write(ctx:{dataRoot:string},name:string,value:unknown){const dest=path.join(ctx.dataRoot,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,typeof value==="string"?value:JSON.stringify(value));}
const watch=(name:string)=>({revision:1,groups:[{id:"g",name}],items:[{symbol:"600519",name:"虚构",kind:"stock",groups:["g"]}]});

test("撤销只允许最近成功导入，恢复导入前数据并保留旧浏览器备份边界",()=>{
 const source=context(),ctx=context();write(source,"watch-board.json",watch("导入"));write(ctx,"watch-board.json",watch("原"));
 assert.equal(backupStatus(ctx).undoId,null);assert.throws(()=>prepareUndo(ctx,"invalid",fixture()));
 const imported=prepareRestore(ctx,exportApplicationBackup(source,fixture("导入卡")),fixture("原卡"));commitRestore(ctx,imported.id);
 assert.equal(backupStatus(ctx).undoId,imported.id);
 write(ctx,"watch-board.json",watch("导入后修改"));
 const undone=prepareUndo(ctx,imported.id,fixture("导入后卡"));
 assert.equal(recoveryBackup(ctx,undone.id).browser.indexedDB&&((recoveryBackup(ctx,undone.id).browser.indexedDB as {decisions:{title:string}[]}).decisions[0]!.title),"导入后卡");
 commitRestore(ctx,undone.id);assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.dataRoot,"watch-board.json"),"utf8")).groups[0].name,"原");
 assert.equal(backupStatus(ctx).undoId,null);assert.throws(()=>prepareUndo(ctx,imported.id,fixture()));
 const legacy=prepareRestore(ctx,fixture("旧卡"),fixture("原卡"));commitRestore(ctx,legacy.id);
 write(ctx,"watch-board.json",watch("旧导入后修改"));const legacyUndo=prepareUndo(ctx,legacy.id,fixture("当前卡"));commitRestore(ctx,legacyUndo.id);
 assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.dataRoot,"watch-board.json"),"utf8")).groups[0].name,"旧导入后修改");
 assert.equal(backupStatus(ctx).undoId,null);
});

test("完整备份白名单排除模型配置、凭据、日志和运行中间文件",()=>{
 const ctx=context();write(ctx,"watch-board.json",watch("源分组"));write(ctx,"config.json",{apiKey:"SYNTHETIC-PRIVATE"});write(ctx,"newspaper/model.json",{apiKey:"SYNTHETIC-MODEL"});write(ctx,"runs/demo/config.json",{apiKey:"SYNTHETIC-RUN"});write(ctx,"runs/demo/report.md","虚构研究成品");write(ctx,"logs/demo.log","SYNTHETIC-LOG");
 const value=exportApplicationBackup(ctx,fixture());
 assert.deepEqual(value.business.files.map(file=>file.path),["watch-board.json","runs/demo/report.md"]);
 assert.doesNotMatch(JSON.stringify(value),/SYNTHETIC/);
 for(const name of ["../config.json","watch-board.json/../config.json","C:/config.json","knowledge/reports/files/../../config.json","newspaper/model.json","runs/demo/viewer.html"])assert.equal(allowedBusinessFile(name),false,name);
 assert.equal(inspectBackup(value).summary.cards,1);
});

test("非法路径、摘要、凭据与损坏索引在恢复写入前被拒绝",()=>{
 const source=context(),target=context();write(source,"watch-board.json",watch("源"));write(target,"watch-board.json",watch("原"));
 const value=exportApplicationBackup(source,fixture());
 const invalid=structuredClone(value);invalid.business.files[0]!.path="../config.json";
 assert.throws(()=>prepareRestore(target,invalid,fixture()),/路径/);
 const changed=structuredClone(value);changed.business.files[0]!.content="e30=";assert.throws(()=>inspectBackup(changed),/校验/);
 const key=structuredClone(value);key.browser.localStorage={"investment-llm":"SYNTHETIC-KEY"};assert.throws(()=>inspectBackup(key));
 assert.equal(fs.existsSync(path.join(target.dataRoot,"application-backups")),false);
 assert.equal(JSON.parse(fs.readFileSync(path.join(target.dataRoot,"watch-board.json"),"utf8")).groups[0].name,"原");
 write(source,"knowledge/reports/manifest.json",{reports:[{file:"../../config.json",text_file:"texts/invalid.txt"}]});assert.throws(()=>exportApplicationBackup(source,fixture()),/索引/);
});

test("完整恢复先保护、替换业务文件，保留凭据，并能回退",()=>{
 const source=context(),target=context();write(source,"watch-board.json",watch("新"));write(target,"watch-board.json",watch("旧"));write(target,"ledger/decisions.json",{records:[{id:"old"}]});write(target,"config.json",{apiKey:"SYNTHETIC-KEEP"});
 const value=exportApplicationBackup(source,fixture("源卡"));const before=captureBusiness(target);
 const job=prepareRestore(target,value,fixture("当前卡"));assert.equal(restoreLocked(target),true);assert.deepEqual(captureBusiness(target),before);
 const protectedValue=recoveryBackup(target,job.id);assert.equal((protectedValue.browser.indexedDB as any).decisions[0].title,"当前卡");assert.deepEqual(protectedValue.business,before);
 commitRestore(target,job.id);assert.equal(restoreStatus(target,job.id).state,"completed");assert.equal(restoreLocked(target),false);
 assert.equal(fs.existsSync(path.join(target.dataRoot,"ledger/decisions.json")),false);assert.deepEqual(captureBusiness(target),value.business);
 assert.deepEqual(commitRestore(target,job.id),{ok:true,state:"completed"});
 rollbackRestore(target,job.id);assert.deepEqual(captureBusiness(target),before);assert.match(fs.readFileSync(path.join(target.dataRoot,"config.json"),"utf8"),/SYNTHETIC-KEEP/);
});

test("部分写入失败可回退，即使部分文件暂时是不完整JSON",()=>{
 const source=context(),target=context();write(source,"watch-board.json",watch("源"));write(target,"watch-board.json",watch("原"));
 const before=captureBusiness(target),job=prepareRestore(target,exportApplicationBackup(source,fixture()),fixture());
 assert.throws(()=>commitRestore(target,job.id,{replace:ctx=>{write(ctx,"watch-board.json","{broken");throw new Error("synthetic failure");}}),/已回退/);
 assert.deepEqual(captureBusiness(target),before);assert.equal(restoreStatus(target,job.id).state,"rolled-back");
});

test("旧浏览器备份不覆盖本机业务，准备后并发修改不会被覆盖",()=>{
 const ctx=context();write(ctx,"watch-board.json",watch("原"));const before=captureBusiness(ctx);
 const old=prepareRestore(ctx,{snapshot:fixture()},fixture());assert.equal(old.summary.mode,"browser");commitRestore(ctx,old.id);assert.deepEqual(captureBusiness(ctx),before);
 const next=prepareRestore(ctx,fixture(),fixture());write(ctx,"watch-board.json",watch("其他页面的新修改"));assert.throws(()=>commitRestore(ctx,next.id),/其他页面/);rollbackRestore(ctx,next.id);
 assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.dataRoot,"watch-board.json"),"utf8")).groups[0].name,"其他页面的新修改");
});
import crypto from "node:crypto";
import { readAccounts } from "../src/finance/personal_accounts.ts";
const accountState=(version:number,profit=0)=>({version,revision:2,accounts:[{id:"binance",opening:null,records:[],...(version===3?{monthlyProfits:[{month:"2026-11",profit,note:"虚构账单"}]}:{})},{id:"a-shares",opening:null,records:[],...(version===3?{monthlyProfits:[]}:{})}]});

test("bb完整备份校验并逐字保留账户版本1/2/3、金额和旧字段，恢复后可撤销",()=>{
 for(const version of [1,2,3]){
  const source=context(),target=context(),original=accountState(3,12345),incoming=accountState(version,-67890);
  write(source,"personal-accounts.json",incoming);write(target,"personal-accounts.json",original);
  const value=exportApplicationBackup(source,fixture()),entry=value.business.files.find(file=>file.path==="personal-accounts.json")!;
  assert.equal(value.business.scope,"bb");assert.deepEqual(JSON.parse(Buffer.from(entry.content,"base64").toString()),incoming);
  const job=prepareRestore(target,value,fixture());commitRestore(target,job.id);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target.dataRoot,"personal-accounts.json"),"utf8")),incoming);
  assert.equal(readAccounts(target.dataRoot).accounts[0]!.monthlyProfits.length,version===3?1:0);
  const undo=prepareUndo(target,job.id,fixture());commitRestore(target,undo.id);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target.dataRoot,"personal-accounts.json"),"utf8")),original);
 }
});

test("旧公开版完整备份未声明bb账户范围时保留账户，bb明确空账户范围可替换并回退",()=>{
 const source=context(),target=context(),original=accountState(3,0);write(target,"personal-accounts.json",original);
 const legacy=exportApplicationBackup(source,fixture());delete legacy.business.scope;
 legacy.sha256=crypto.createHash("sha256").update(JSON.stringify([legacy.format,legacy.version,legacy.createdAt,legacy.browser,legacy.business])).digest("hex");
 assert.equal(inspectBackup(legacy).summary.preservesAccounts,true);
 const job=prepareRestore(target,legacy,fixture());commitRestore(target,job.id);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target.dataRoot,"personal-accounts.json"),"utf8")),original);
 const empty=prepareRestore(target,exportApplicationBackup(source,fixture()),fixture());commitRestore(target,empty.id);
 assert.equal(fs.existsSync(path.join(target.dataRoot,"personal-accounts.json")),false);
 rollbackRestore(target,empty.id);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target.dataRoot,"personal-accounts.json"),"utf8")),original);
});

test("账户损坏、重复币种及非整数金额在导出和恢复前拒绝，不改变目标文件",()=>{
 const source=context(),target=context();write(target,"personal-accounts.json",accountState(3,111));
 for(const bad of [{...accountState(3),accounts:[accountState(3).accounts[0],accountState(3).accounts[0]]},accountState(3,1.2),{...accountState(3),version:99}]){
  write(source,"personal-accounts.json",bad);assert.throws(()=>exportApplicationBackup(source,fixture()),/个人账户/);
 }
 write(source,"personal-accounts.json",accountState(3,222));const bad=exportApplicationBackup(source,fixture());const entry=bad.business.files[0]!;
 entry.content=Buffer.from(JSON.stringify(accountState(3,1.2))).toString("base64");entry.sha256=crypto.createHash("sha256").update(Buffer.from(entry.content,"base64")).digest("hex");
 assert.throws(()=>prepareRestore(target,bad,fixture()),/个人账户/);
 assert.equal(readAccounts(target.dataRoot).accounts[0]!.monthlyProfits[0]!.profit,111);
 assert.equal(fs.existsSync(path.join(target.dataRoot,"application-backups")),false);
});

test("感悟纪律和账户列宽进入浏览器备份，自动计划和模型配置排除，未完成恢复不会超时解锁",()=>{
 const ctx=context();write(ctx,"newspaper/schedule.json",{enabled:true,hours:1,anchor:"06:00"});write(ctx,"newspaper/schedule-state.json",{lastEnd:1});
 for(const edition of ['daily','weekly']){write(ctx,`newspaper/${edition}-schedule.json`,{enabled:true,time:'09:00',...(edition==='weekly'?{weekday:0}:{})});write(ctx,`newspaper/${edition}-schedule-state.json`,{lastEnd:1});}
 const snapshot=fixture();snapshot.localStorage={"bb-investment-workspace:reflection-discipline:v1":JSON.stringify({reflection:"虚构感悟",discipline:"虚构纪律"}),"bbtrading-account-flow-columns-v1:binance":"[228,104,104,120,144]","bb-market-collapsed-其他":"true"} as any;
 const value=exportApplicationBackup(ctx,snapshot);assert.deepEqual(value.browser.localStorage,snapshot.localStorage);assert.equal(value.business.files.length,0);
 const job=prepareRestore(ctx,value,fixture()),file=path.join(ctx.dataRoot,"application-backups/operation-"+job.id+".json"),record=JSON.parse(fs.readFileSync(file,"utf8"));record.createdAt="2020-01-01T00:00:00Z";fs.writeFileSync(file,JSON.stringify(record));
 assert.equal(restoreLocked(ctx),true);rollbackRestore(ctx,job.id);assert.equal(restoreLocked(ctx),false);
});
import { createApiServer } from "../src/api.ts";
import { startNewsArchive, newsArchiveBusy } from "../src/finance/news_archive.ts";

test("恢复期间账户等写入拒绝，备份接口仍需鉴权且可显式回退解锁",async()=>{
 const c=context();write(c,"personal-accounts.json",accountState(3,321));
 const ctx={...c,repoRoot:path.resolve(import.meta.dirname,"../.."),python:"unused",node:process.execPath};
 const token="synthetic-restore-lock-token",server=createApiServer(ctx,{token});
 await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));const base="http://127.0.0.1:"+(server.address() as {port:number}).port;
 const post=(route:string,body:unknown)=>fetch(base+route,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 try{
  assert.equal((await fetch(base+"/application-backup/status")).status,401);
  const prepare=await post("/application-backup/prepare",{snapshot:exportApplicationBackup(c,fixture()),current:fixture()});assert.equal(prepare.status,200);const job=await prepare.json() as {id:string};
  for(const route of ["/accounts","/watch-board","/newspaper/generate","/newspaper/plan","/newspaper/plan/daily","/newspaper/plan/weekly"])assert.equal((await post(route,{})).status,409,route);
  assert.equal(readAccounts(c.dataRoot).accounts[0]!.monthlyProfits[0]!.profit,321);
  assert.equal((await post("/application-backup/rollback",{id:job.id})).status,200);assert.equal(restoreLocked(c),false);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test("归档在恢复锁定时不取数，已开始的取数返回后也不覆盖恢复数据",async()=>{
 const c={...context(),repoRoot:path.resolve(import.meta.dirname,"../..")};let allowed=false,calls=0;
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const loader=async()=>{calls++;await gate;return {items:[],sources:[{source:"虚构",ok:true}],note:"",fetched_at:1};};
 const paused=startNewsArchive(c,loader,()=>allowed);await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,0);paused();
 allowed=true;const stop=startNewsArchive(c,loader,()=>allowed);assert.equal(newsArchiveBusy(c),true);
 allowed=false;release();await new Promise(resolve=>setTimeout(resolve,25));stop();
 assert.equal(newsArchiveBusy(c),false);assert.equal(fs.existsSync(path.join(c.dataRoot,"news-archive")),false);
});
