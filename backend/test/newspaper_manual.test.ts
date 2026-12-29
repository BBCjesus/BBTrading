import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import "../src/finance/register.ts";
import { createApiServer } from "../src/api.ts";
import { generateNewspaper, newspaperBusy, readNewspaper, newspaperEvidence } from "../src/finance/newspaper.ts";
import type { newsData } from "../src/finance/news_hub.ts";
import { LocalAgentError } from "../src/local_agent_runtime.ts";
import { saveNewspaperPlan, saveFixedNewspaperPlan, tickNewspaperPlan, readNewspaperPlan, fixedNewspaperPeriod } from "../src/finance/newspaper_plan.ts";
const repoRoot=path.resolve(import.meta.dirname,"../.."),root=path.join(repoRoot,".local/newspaper-manual-verification");fs.mkdirSync(root,{recursive:true});
const now=Date.parse("2026-12-23T14:00:00+08:00");
function fixture(configured=true){const dataRoot=fs.mkdtempSync(path.join(root,"case-"));if(configured){fs.mkdirSync(path.join(dataRoot,"newspaper"));fs.writeFileSync(path.join(dataRoot,"newspaper/model.json"),JSON.stringify({provider:"cli-codex",model:"gpt-6.1-sol"}));}return {repoRoot,dataRoot};}
const item={id:"synthetic-source",title:"虚构新闻",body:"虚构验证资料",time:"2026-12-23T11:00:00+08:00",url:"https://example.com/synthetic",source:"虚构来源",important:true};
const loadNews:typeof newsData=async()=>({items:[item],sources:[{source:"虚构来源",ok:true}],note:"synthetic",fetched_at:now});
const content=(ids=[item.id])=>JSON.stringify({stories:[{ids,title:"虚构标题",facts:"虚构事实",reading:"虚构解读",market:null}],summary:"虚构总结",followup:"待核实"});
async function done(ctx:ReturnType<typeof fixture>){for(let i=0;i<150;i++){const value=readNewspaper(ctx);if(value.manual?.state==="completed"||value.manual?.state==="failed")return value;await new Promise(resolve=>setTimeout(resolve,10));}throw Error("Synthetic generation timed out");}

test("复杂出刊保留十分钟等待窗口，超时、额度及权限失败分别提示且不泄露内部详情",async()=>{
 const ok=fixture();let timeout=0;
 generateNewspaper(ok,'hourly',{now,loadNews,write:async(_system,_user,limit)=>{timeout=limit;return content();}});
 assert.equal((await done(ok)).manual?.state,'completed');assert.equal(timeout,600_000);
 for(const [code,hint] of [['agent_timeout','超时'],['agent_quota','额度'],['agent_not_authenticated','登录'],['agent_policy_violation','权限边界']]){
  const ctx=fixture();let calls=0;
  generateNewspaper(ctx,'hourly',{now,loadNews,write:async()=>{calls++;throw new LocalAgentError(code,'SYNTHETIC_PRIVATE_DETAIL');}});
  const result=await done(ctx);assert.equal(result.manual?.state,'failed');
  assert.equal(result.manual?.errorCode,code);assert.match(result.manual!.message,new RegExp(hint));
  assert.doesNotMatch(JSON.stringify(result.manual),/SYNTHETIC_PRIVATE_DETAIL/);assert.equal(result.issues.length,0);assert.equal(calls,1);assert.equal(newspaperBusy(ctx),false);
 }
});

test("自定义范围去重并记录实际生成信息，旧期次同范围直接查看不重复消耗",async()=>{
 const ctx=fixture();let calls=0;const deps={now,loadNews,write:async()=>{calls++;return content();},range:{start:'2026-12-23T10:00:00+08:00',end:'2026-12-23T12:00:00+08:00'}};
 generateNewspaper(ctx,'hourly',deps);const value=await done(ctx);const issue=value.issues[0] as {id:string;generatedAt:string;writer:{model:string}};
 assert.match(issue.id,/^range-hourly-/);assert.ok(issue.generatedAt);assert.equal(issue.writer.model,'gpt-6.1-sol');
 assert.equal(generateNewspaper(ctx,'hourly',deps).existing,true);assert.equal(calls,1);
 const old=fixture();fs.writeFileSync(path.join(old.dataRoot,'newspaper/issue-2026-12-23-12.json'),JSON.stringify({id:'2026-12-23-12',edition:'hourly',window:'2026-12-23 06:00 – 2026-12-23 12:00'}));
 const existing=generateNewspaper(old,'hourly',{now,loadNews,write:async()=>{calls++;return content();}});assert.equal(existing.existing,true);assert.equal(existing.task.issueId,'2026-12-23-12');assert.equal(calls,1);
});
test("长自定义时段仍限制抽样材料数量，避免无界模型输入",()=>{
 const start=now-15*86400000;const values=Array.from({length:180},(_,i)=>({...item,id:'s'+i,title:'虚构'+i,time:new Date(start+i*2*3600000).toISOString()}));
 assert.equal(newspaperEvidence(values,{id:'synthetic',edition:'hourly',start,end:now}).length,120);
});

test('手动范围不改自动计划，自动到期复用相同范围刊物，周报任意星期仍取下周一日历',async()=>{
 const ctx=fixture();saveNewspaperPlan(ctx,{enabled:true,hours:4,anchor:'06:00'},true,now-3600000);saveFixedNewspaperPlan(ctx,'daily',{enabled:true,time:'09:00'},true,now-3600000);
 const before=readNewspaperPlan(ctx,now);let calls=0;
 const deps={now,loadNews,write:async()=>{calls++;return content();}};
 generateNewspaper(ctx,'hourly',{...deps,range:{start:'2026-12-23T10:00:00+08:00',end:'2026-12-23T14:00:00+08:00'}});await done(ctx);
 tickNewspaperPlan(ctx,{now,canStart:()=>true,busy:()=>newspaperBusy(ctx),generate:slot=>generateNewspaper(ctx,slot.edition,{...deps,slot,automatic:true})});
 assert.equal(calls,1);assert.deepEqual(readNewspaperPlan(ctx,now).plan,before.plan);assert.deepEqual(readNewspaperPlan(ctx,now).daily.plan,before.daily.plan);assert.equal(readNewspaper(ctx).issues.length,1);
 const weekly=fixture(),end=Date.parse('2026-12-25T10:00:00+08:00');let calendarDate='';
 const slot=fixedNewspaperPeriod({enabled:true,time:'10:00',weekday:5},'weekly',end);
 generateNewspaper(weekly,'weekly',{now:end,slot,automatic:true,loadNews:async(root,query)=>{if(query.mode==='calendar'){calendarDate=query.date;return {items:[],sources:[{source:'虚构日历',ok:true}],note:'',fetched_at:end};}return loadNews(root,query);},write:async()=>content()});
 assert.equal((await done(weekly)).manual?.state,'completed');assert.equal(calendarDate,'2026-12-28');
});

test("拒绝非法刊物或缺少独立出刊配置，读取刊物不会调用模型",()=>{
 const ctx=fixture(false);let calls=0;
 assert.throws(()=>generateNewspaper(ctx,"shell",{now,loadNews,write:async()=>{calls++;return content();}}));
 assert.throws(()=>generateNewspaper(ctx,"hourly",{now,loadNews,write:async()=>{calls++;return content();}}),/配置并保存出刊模型/);
 assert.equal(readNewspaper(ctx).manual,null);assert.equal(calls,0);
});
test("一次点击只生成本期，重复点击去重，状态可反复读取，已有刊物不重复调用",async()=>{
 const ctx=fixture();let calls=0,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const deps={now,loadNews,write:async()=>{calls++;await gate;return content();}};
 const first=generateNewspaper(ctx,"hourly",deps),second=generateNewspaper(ctx,"hourly",deps);
 assert.equal(first.task.id,second.task.id);assert.equal(second.started,false);assert.equal(newspaperBusy(ctx),true);
 assert.throws(()=>generateNewspaper(ctx,"daily",deps),/已有出刊任务/);
 assert.throws(()=>generateNewspaper(ctx,'hourly',{...deps,range:{start:'2026-12-23T08:00:00+08:00',end:'2026-12-23T10:00:00+08:00'}}),/已有出刊任务/);
 for(let i=0;i<5;i++)readNewspaper(ctx);
 await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,1);release();
 const result=await done(ctx);assert.equal(result.manual?.state,"completed");assert.equal(result.issues.length,1);assert.equal(newspaperBusy(ctx),false);
 assert.equal(generateNewspaper(ctx,"hourly",deps).existing,true);assert.equal(calls,1);
 assert.equal((result.issues[0] as {stories:{source:{url:string}}[]}).stories[0]!.source.url,item.url);
});
test("本期无资料不调用模型，来源或JSON校验失败不保存刊物，不自动重试",async()=>{
 for(const mode of ["empty","bad-json","unknown-source"]){const ctx=fixture();let calls=0;
 generateNewspaper(ctx,"hourly",{now,loadNews:mode==="empty"?async()=>({items:[],sources:[],note:"",fetched_at:now}):loadNews,write:async()=>{calls++;return mode==="bad-json"?"invalid":content(["unknown-id"]);}});
 const result=await done(ctx);assert.equal(result.manual?.state,"failed");assert.equal(result.issues.length,0);assert.equal(calls,mode==="empty"?0:1);
 assert.equal(newspaperBusy(ctx),false);assert.doesNotMatch(result.manual!.message,/unknown-id|invalid_json/);
 }
});
test("来源失败可以使用本期已收录资料，明确覆盖不完整，旧刊物不覆盖",async()=>{
 const ctx=fixture();fs.writeFileSync(path.join(ctx.dataRoot,"newspaper/evidence.json"),JSON.stringify([item]));
 fs.writeFileSync(path.join(ctx.dataRoot,"newspaper/issue-daily-2026-12-22.json"),JSON.stringify({id:"old",summary:"原刊物"}));
 generateNewspaper(ctx,"hourly",{now,loadNews:async()=>{throw Error("synthetic failure");},write:async()=>content()});
 const result=await done(ctx);assert.equal(result.manual?.state,"completed");assert.equal(result.issues.length,2);
 assert.match((result.issues.find(value=>(value as {id:string}).id!=="old") as {coverage:string}).coverage,/覆盖可能不完整/);
 assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.dataRoot,"newspaper/issue-daily-2026-12-22.json"),"utf8")).summary,"原刊物");
});
test("HTTP入口按显式POST出刊，拒绝非法类型及模型覆盖",async()=>{
 const ctx=fixture(),token="synthetic-newspaper-api-token";let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 generateNewspaper(ctx,"hourly",{now,loadNews,write:async()=>{await gate;return content();}});
 const server=createApiServer({...ctx,python:"unused",node:process.execPath},{token});await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+(server.address() as {port:number}).port;
 const post=(url:string,body:unknown)=>fetch(base+url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 try{
  const status=await fetch(base+"/newspaper",{headers:{Authorization:"Bearer "+token}});assert.equal(status.status,200);
  assert.equal((await post("/newspaper/generate",{edition:"invalid"})).status,400);
  assert.equal((await post("/newspaper/generate",{edition:"hourly",model:"injected"})).status,400);
 }finally{release();await done(ctx);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('HTTP可独立保存三套自动计划，不生成刊物且拒绝非法星期和模型覆盖',async()=>{
 const ctx=fixture(),token='synthetic-independent-plan-token';const server=createApiServer({...ctx,python:'unused',node:process.execPath},{token});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(route:string,body:unknown)=>fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{
  assert.equal((await fetch(base+'/newspaper/plan')).status,401);
  assert.equal((await post('/newspaper/plan',{enabled:true,hours:4,anchor:'06:00'})).status,200);
  assert.equal((await post('/newspaper/plan/daily',{enabled:true,time:'09:00'})).status,200);
  const response=await post('/newspaper/plan/weekly',{enabled:true,time:'22:00',weekday:0});assert.equal(response.status,200);const plans=await response.json() as ReturnType<typeof readNewspaperPlan>;
  assert.equal(plans.plan.hours,4);assert.equal(plans.plan.enabled,true);assert.equal(plans.daily.plan.enabled,true);assert.equal(plans.weekly.plan.enabled,true);
  assert.equal((await post('/newspaper/plan/weekly',{enabled:true,time:'22:00',weekday:7})).status,400);
  assert.equal((await post('/newspaper/plan/daily',{enabled:true,time:'09:00',model:'injected'})).status,400);
  assert.equal(readNewspaper(ctx).issues.length,0);assert.equal(readNewspaper(ctx).manual,null);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
