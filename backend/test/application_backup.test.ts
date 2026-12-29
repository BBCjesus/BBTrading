import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { exportApplicationBackup, inspectBackup, prepareRestore, prepareUndo, backupStatus, commitRestore, rollbackRestore, captureBusiness, recoveryBackup, restoreStatus, restoreLocked, allowedBusinessFile } from "../src/application_backup.ts";
import { createApiServer } from "../src/api.ts";

const root=path.resolve(import.meta.dirname,"../../.local/backup-verification");fs.mkdirSync(root,{recursive:true});
const fixture=(title="虚构")=>({format:"legion-browser-backup",version:1,app:"bbtrading",account:"",profile:"11111111-1111-4111-8111-111111111111",tab:"22222222-2222-4222-8222-222222222222",origin:"http://127.0.0.1",capturedAt:new Date().toISOString(),localStorage:{"bb-news-saved-v1":"[]"},sessionStorage:{},indexedDB:{present:true,decisions:[{id:"test",title,createdAt:1,notes:{decision:"虚构笔记"},images:{}}]}});
function context(){return {dataRoot:fs.mkdtempSync(path.join(root,"case-"))};}
function write(ctx:{dataRoot:string},name:string,value:unknown){const dest=path.join(ctx.dataRoot,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,typeof value==="string"?value:JSON.stringify(value));}
const watch=(name:string)=>({revision:1,groups:[{id:"g",name}],items:[{symbol:"600519",name:"虚构",kind:"stock",groups:["g"]}]});

test('三套计划和去重状态不进入备份；恢复或撤销导入不改变当前计划',()=>{
 const ctx=context();
 const files=['schedule.json','schedule-state.json','daily-schedule.json','daily-schedule-state.json','weekly-schedule.json','weekly-schedule-state.json'];
 for(const file of files){write(ctx,'newspaper/'+file,{synthetic:file});assert.equal(allowedBusinessFile('newspaper/'+file),false);}
 write(ctx,'newspaper/issue-daily-2026-12-23.json',{id:'old',summary:'虚构刊物'});
 const before=files.map(file=>fs.readFileSync(path.join(ctx.dataRoot,'newspaper',file),'utf8'));
 const value=exportApplicationBackup(ctx,fixture());assert.equal(value.business.files.length,1);
 const source=context();write(source,'newspaper/issue-daily-2026-12-24.json',{id:'imported'});
 const job=prepareRestore(ctx,exportApplicationBackup(source,fixture()),fixture());commitRestore(ctx,job.id);
 const undo=prepareUndo(ctx,job.id,fixture());commitRestore(ctx,undo.id);
 assert.deepEqual(files.map(file=>fs.readFileSync(path.join(ctx.dataRoot,'newspaper',file),'utf8')),before);
});

test('恢复锁期间三套计划HTTP写入全部拒绝，原计划保持不变',async()=>{
 const c=context();write(c,'newspaper/schedule.json',{enabled:false,hours:4,anchor:'06:00'});
 const job=prepareRestore(c,exportApplicationBackup(c,fixture()),fixture());
 const token='synthetic-restore-plan-lock',ctx={...c,repoRoot:path.resolve(import.meta.dirname,'../..'),python:'unused',node:process.execPath};
 const server=createApiServer(ctx,{token});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
 try{
  for(const route of ['/newspaper/plan','/newspaper/plan/daily','/newspaper/plan/weekly']){
   const response=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({enabled:true})});assert.equal(response.status,409,route);
  }
  assert.equal(fs.existsSync(path.join(c.dataRoot,'newspaper/daily-schedule.json')),false);
  assert.equal(fs.existsSync(path.join(c.dataRoot,'newspaper/weekly-schedule.json')),false);
 }finally{rollbackRestore(c,job.id);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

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
