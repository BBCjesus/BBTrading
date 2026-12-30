import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import "../src/finance/register.ts";
import { createApiServer } from "../src/api.ts";
import { generateNewspaper, newspaperBusy, readNewspaper, readNewspaperModel, resolveNewspaperWriter, newspaperEvidence } from "../src/finance/newspaper.ts";
import type { newsData } from "../src/finance/news_hub.ts";
import { LocalAgentError } from "../src/local_agent_runtime.ts";
import { DirectTransportError } from "../src/engines/direct_transport.ts";
import { saveNewspaperPlan, saveFixedNewspaperPlan, readNewspaperPlan, tickNewspaperPlan, fixedNewspaperPeriod } from "../src/finance/newspaper_plan.ts";
const repoRoot=path.resolve(import.meta.dirname,"../.."),root=path.join(repoRoot,".local/newspaper-manual-verification");fs.mkdirSync(root,{recursive:true});
const now=Date.parse("2026-12-23T14:00:00+08:00");
function fixture(configured=true){const dataRoot=fs.mkdtempSync(path.join(root,"case-"));if(configured){fs.mkdirSync(path.join(dataRoot,"newspaper"));fs.writeFileSync(path.join(dataRoot,"newspaper/model.json"),JSON.stringify({provider:"cli-codex",model:"gpt-synthetic"}));}return {repoRoot,dataRoot};}
const item={id:"synthetic-source",title:"虚构新闻",body:"虚构验证资料",time:"2026-12-23T11:00:00+08:00",url:"https://example.com/synthetic",source:"虚构来源",important:true};
const loadNews:typeof newsData=async()=>({items:[item],sources:[{source:"虚构来源",ok:true}],note:"synthetic",fetched_at:now});
const content=(ids=[item.id])=>JSON.stringify({stories:[{ids,title:"虚构标题",facts:"虚构事实",reading:"虚构解读",market:null}],summary:"虚构总结",followup:"待核实"});
async function done(ctx:ReturnType<typeof fixture>){for(let i=0;i<150;i++){const value=readNewspaper(ctx);if(value.manual?.state==="completed"||value.manual?.state==="failed")return value;await new Promise(resolve=>setTimeout(resolve,10));}throw Error("Synthetic generation timed out");}

test('出刊仅将单次模型等待改为十分钟，三种订阅和API均沿用传入值',async()=>{
 const ctx=fixture();let timeout=0,calls=0;
 generateNewspaper(ctx,'hourly',{now,loadNews,write:async(_system,_user,limit)=>{calls++;timeout=limit;return content();}});
 assert.equal((await done(ctx)).manual?.state,'completed');assert.equal(timeout,600_000);assert.equal(calls,1);
 for(const provider of ['cli-codex','cli-claude','cli-codebuddy']){
  let seen=0;const write=resolveNewspaperWriter(ctx,{provider,...(provider==='cli-codex'?{model:'gpt-synthetic'}:{})},undefined,async(_agent,options)=>{seen=options.timeoutMs!;return content();});
  await write('S','U',600_000);assert.equal(seen,600_000);
 }
 // Test-process-only synthetic credential; the transport is fully mocked.
 process.env.BB_NEWSPAPER_API_KEY='synthetic-test-only';
 const api=resolveNewspaperWriter(ctx,{provider:'openai-compatible',baseURL:'https://example.com/v1',model:'synthetic'},async req=>{assert.equal(req.timeoutMs,600_000);return {message:{role:'assistant',content:content()},finishReason:'stop',usage:null,durationMs:1};});
 assert.equal(await api('S','U',600_000),content());
});

test('出刊 API 按来源能力请求 JSON，所有来源均收到完整结构要求',async()=>{
 const ctx=fixture();
 const schema={type:'object',properties:{stories:{type:'array'}},required:['stories']};
 const previousKeys={custom:process.env.BB_NEWSPAPER_API_KEY,deepseek:process.env.DEEPSEEK_API_KEY,mimo:process.env.MIMO_API_KEY};
 process.env.BB_NEWSPAPER_API_KEY='synthetic-test-only';
 process.env.DEEPSEEK_API_KEY='synthetic-test-only';
 process.env.MIMO_API_KEY='synthetic-test-only';
 try {
  const cases=[
   {selection:{provider:'openai-compatible',baseURL:'https://example.com/v1',model:'synthetic'},format:undefined},
   {selection:{provider:'deepseek',model:'deepseek-flash'},format:{type:'json_object'}},
   {selection:{provider:'mimo',model:'mimo-v2.6-flash'},format:{type:'json_object'}},
   {selection:{provider:'openai-compatible',baseURL:'https://api.deepseek.com',model:'deepseek-flash'},format:{type:'json_object'}},
  ];
  for(const {selection,format} of cases){
   const api=resolveNewspaperWriter(ctx,selection,async req=>{
    assert.deepEqual(req.responseFormat,format);
    assert.match(String(req.messages[1]?.content),/stories/);
    assert.match(String(req.messages[1]?.content),/required/);
    return {message:{role:'assistant',content:content()},finishReason:'stop',usage:null,durationMs:1};
   });
   assert.equal(await api('S','U',600_000,undefined,schema),content());
  }
  const probe=resolveNewspaperWriter(ctx,{provider:'deepseek',model:'deepseek-flash'},async req=>{
   assert.equal(req.responseFormat,undefined);
   assert.equal(req.messages[1]?.content,'probe-token');
   return {message:{role:'assistant',content:'probe-token'},finishReason:'stop',usage:null,durationMs:1};
  });
  assert.equal(await probe('S','probe-token',30_000),'probe-token');
 } finally {
  for(const [name,previous] of Object.entries({BB_NEWSPAPER_API_KEY:previousKeys.custom,DEEPSEEK_API_KEY:previousKeys.deepseek,MIMO_API_KEY:previousKeys.mimo})){
   if(previous===undefined)delete process.env[name];else process.env[name]=previous;
  }
 }
});

test('失败按安全类别和阶段记录，不保存新刊、不重试、不泄露原始错误',async t=>{
 const warnings:unknown[][]=[];t.mock.method(console,'warn',(...args:unknown[])=>warnings.push(args));
 const cases:[()=>Promise<string>,string,string,string][]=[
  [async()=>{throw new LocalAgentError('agent_timeout','SYNTHETIC_PRIVATE_DETAIL');},'agent_timeout','超时','generating'],
  [async()=>{throw new LocalAgentError('agent_quota','SYNTHETIC_PRIVATE_DETAIL');},'agent_quota','额度','generating'],
  [async()=>{throw new LocalAgentError('agent_not_authenticated','SYNTHETIC_PRIVATE_DETAIL');},'agent_not_authenticated','登录','generating'],
  [async()=>{throw new LocalAgentError('agent_policy_violation','SYNTHETIC_PRIVATE_DETAIL');},'agent_policy_violation','权限边界','generating'],
  [async()=>{throw new LocalAgentError('agent_bad_output','SYNTHETIC_PRIVATE_DETAIL');},'newspaper_invalid_content','校验','generating'],
  [async()=>{throw new LocalAgentError('agent_empty_output','SYNTHETIC_PRIVATE_DETAIL');},'newspaper_invalid_content','校验','generating'],
  [async()=>{throw new LocalAgentError('agent_output_too_large','SYNTHETIC_PRIVATE_DETAIL');},'newspaper_invalid_content','校验','generating'],
  [async()=>{throw new LocalAgentError('SYNTHETIC_PRIVATE_CODE','SYNTHETIC_PRIVATE_DETAIL');},'newspaper_model_failed','模型','generating'],
  [async()=>{throw new DirectTransportError('timeout','SYNTHETIC_PRIVATE_DETAIL',null,true);},'api_timeout','超时','generating'],
  [async()=>{throw new DirectTransportError('http_error','SYNTHETIC_PRIVATE_DETAIL',429,true);},'api_rate_limited','额度','generating'],
  [async()=>{throw new DirectTransportError('http_error','SYNTHETIC_PRIVATE_DETAIL',401,false);},'api_key_rejected','凭据','generating'],
  [async()=>{throw new DirectTransportError('forbidden_address','SYNTHETIC_PRIVATE_DETAIL',null,false);},'api_address_forbidden','地址','generating'],
  [async()=>{throw new DirectTransportError('network_error','SYNTHETIC_PRIVATE_DETAIL',null,true);},'api_connection_failed','连接','generating'],
  [async()=>'SYNTHETIC_PRIVATE_DETAIL','newspaper_invalid_content','校验','validating'],
  [async()=>content(['SYNTHETIC_PRIVATE_DETAIL']),'newspaper_invalid_content','校验','validating'],
  [async()=>{throw Error('incomplete response');},'newspaper_invalid_content','完整','generating'],
  [async()=>{throw Error('SYNTHETIC_PRIVATE_DETAIL');},'newspaper_failed','出刊','generating'],
 ];
 for(const [write,code,hint,phase]of cases){
  const ctx=fixture();const old=path.join(ctx.dataRoot,'newspaper/issue-daily-2026-12-22.json');fs.writeFileSync(old,'{"id":"old","summary":"保留刊物"}');let calls=0;
  generateNewspaper(ctx,'hourly',{now,loadNews,write:async()=>{calls++;return write();}});
  const value=await done(ctx);assert.equal(value.manual?.state,'failed');assert.equal(value.manual?.errorCode,code);assert.match(value.manual!.message,new RegExp(hint));assert.match(value.manual!.message,/未保存新刊/);
  for(let i=0;i<3;i++)readNewspaper(ctx);await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,1);assert.equal(newspaperBusy(ctx),false);
  assert.equal(value.issues.length,1);assert.equal(fs.readFileSync(old,'utf8'),'{"id":"old","summary":"保留刊物"}');
  const log=JSON.parse(String(warnings.at(-1)![1]));assert.equal(log.code,code);assert.equal(log.phase,phase);assert.ok(Number.isFinite(log.elapsedMs)&&log.elapsedMs>=0&&log.elapsedMs<2000);
  assert.deepEqual(Object.keys(log).sort(),['code','edition','elapsedMs','phase']);assert.doesNotMatch(JSON.stringify({value,warnings}),/SYNTHETIC_PRIVATE/);
 }
});

test('收集无资料和保存失败记录各自阶段，失败不覆盖旧刊物',async t=>{
 const warnings:unknown[][]=[];t.mock.method(console,'warn',(...args:unknown[])=>warnings.push(args));
 const empty=fixture();let calls=0;
 generateNewspaper(empty,'hourly',{now,loadNews:async()=>({items:[],sources:[],note:'',fetched_at:now}),write:async()=>{calls++;return content();}});
 assert.equal((await done(empty)).manual?.errorCode,'newspaper_no_evidence');assert.equal(calls,0);
 assert.equal(JSON.parse(String(warnings.at(-1)![1])).phase,'collecting');
 const ctx=fixture(),old=path.join(ctx.dataRoot,'newspaper/issue-daily-2026-12-22.json');fs.writeFileSync(old,'{"id":"old"}');
 const rename=fs.renameSync;
 t.mock.method(fs,'renameSync',(source:fs.PathLike,target:fs.PathLike)=>{if(String(target).startsWith(ctx.dataRoot)&&path.basename(String(target)).startsWith('issue-'))throw Error('SYNTHETIC_PRIVATE_DETAIL');return rename(source,target);});
 generateNewspaper(ctx,'hourly',{now,loadNews,write:async()=>{calls++;return content();}});
 const value=await done(ctx);assert.equal(value.manual?.state,'failed');assert.equal(value.manual?.errorCode,'newspaper_failed');assert.match(value.manual!.message,/未保存新刊/);
 assert.equal(calls,1);assert.equal(value.issues.length,1);assert.equal(fs.readFileSync(old,'utf8'),'{"id":"old"}');
 assert.equal(JSON.parse(String(warnings.at(-1)![1])).phase,'saving');assert.doesNotMatch(JSON.stringify({value,warnings}),/SYNTHETIC_PRIVATE/);
});

test("三种出刊订阅分别走对应工具，只有Codex传所选模型，Claude和WorkBuddy保持默认",async()=>{
 const ctx=fixture();assert.deepEqual(readNewspaperModel(ctx).options.filter(option=>option.id.startsWith('cli-')).map(option=>option.id),['cli-codex','cli-claude','cli-codebuddy']);
 for(const [provider,expected]of [['cli-codex','codex'],['cli-claude','claude'],['cli-codebuddy','codebuddy']] as const){
 const write=resolveNewspaperWriter(ctx,{provider,...(provider==='cli-codex'?{model:'gpt-synthetic'}:{})},undefined,async(agent,options)=>{assert.equal(agent,expected);assert.equal(options.model,provider==='cli-codex'?'gpt-synthetic':undefined);assert.deepEqual(options.outputSchema,{type:'object'});return content();});
 assert.equal(await write('S','U',1000,undefined,{type:'object'}),content());
 }
});

test("自定义范围去重并记录实际生成信息，旧期次同范围直接查看不重复消耗",async()=>{
 const ctx=fixture();let calls=0;const deps={now,loadNews,write:async()=>{calls++;return content();},range:{start:'2026-12-23T10:00:00+08:00',end:'2026-12-23T12:00:00+08:00'}};
 generateNewspaper(ctx,'hourly',deps);const value=await done(ctx);const issue=value.issues[0] as {id:string;generatedAt:string;writer:{model:string}};
 assert.match(issue.id,/^range-hourly-/);assert.ok(issue.generatedAt);assert.equal(issue.writer.model,'gpt-synthetic');
 assert.equal(generateNewspaper(ctx,'hourly',deps).existing,true);assert.equal(calls,1);
 const old=fixture();fs.writeFileSync(path.join(old.dataRoot,'newspaper/issue-2026-12-23-12.json'),JSON.stringify({id:'2026-12-23-12',edition:'hourly',window:'2026-12-23 06:00 – 2026-12-23 12:00'}));
 const existing=generateNewspaper(old,'hourly',{now,loadNews,write:async()=>{calls++;return content();}});assert.equal(existing.existing,true);assert.equal(existing.task.issueId,'2026-12-23-12');assert.equal(calls,1);
});
test("长自定义时段仍限制抽样材料数量，避免无界模型输入",()=>{
 const start=now-15*86400000;const values=Array.from({length:180},(_,i)=>({...item,id:'s'+i,title:'虚构'+i,time:new Date(start+i*2*3600000).toISOString()}));
 assert.equal(newspaperEvidence(values,{id:'synthetic',edition:'hourly',start,end:now}).length,120);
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
 assert.throws(()=>generateNewspaper(ctx,"daily",deps),/时报正在出刊.*等待/);
 for(let i=0;i<5;i++)readNewspaper(ctx);
 await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,1);release();
 const result=await done(ctx);assert.equal(result.manual?.state,"completed");assert.equal(result.issues.length,1);assert.equal(newspaperBusy(ctx),false);
 assert.equal(generateNewspaper(ctx,"hourly",deps).existing,true);assert.equal(calls,1);
 assert.equal((result.issues[0] as {stories:{source:{url:string}}[]}).stories[0]!.source.url,item.url);
});

test('同刊不同范围忙碌时明确等待，同范围接回任务；手动不改变三套计划',async()=>{
 const ctx=fixture();
 saveNewspaperPlan(ctx,{enabled:true,hours:4,anchor:'06:00'},true,now);
 saveFixedNewspaperPlan(ctx,'daily',{enabled:true,time:'09:00'},true,now);
 saveFixedNewspaperPlan(ctx,'weekly',{enabled:true,time:'22:00',weekday:0},true,now);
 const before=readNewspaperPlan(ctx,now);let release!:()=>void,calls=0;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const range={start:'2026-12-23T10:00:00+08:00',end:'2026-12-23T12:00:00+08:00'};
 const deps={now,loadNews,range,write:async()=>{calls++;await gate;return content();}};
 const task=generateNewspaper(ctx,'daily',deps).task;
 try{
  assert.equal(generateNewspaper(ctx,'daily',deps).task.id,task.id);
  assert.throws(()=>generateNewspaper(ctx,'daily',{...deps,range:{...range,start:'2026-12-23T09:00:00+08:00'}}),/日报正在出刊.*等待/);
  assert.throws(()=>generateNewspaper(ctx,'weekly',deps),/日报正在出刊.*等待/);
 }finally{release();await done(ctx);}
 assert.equal(calls,1);assert.deepEqual(readNewspaperPlan(ctx,now),before);
 assert.equal(generateNewspaper(ctx,'daily',deps).existing,true);assert.equal(calls,1);
});

test('三种同刻自动任务实际串行，手动与恢复锁不会提前消费计划，同范围直接复用',async()=>{
 const ctx=fixture(),at=Date.parse('2026-12-27T10:00:00+08:00'),before=at-2*3600000;
 saveNewspaperPlan(ctx,{enabled:true,hours:4,anchor:'06:00'},true,before);
 saveFixedNewspaperPlan(ctx,'daily',{enabled:true,time:'10:00'},true,before);
 saveFixedNewspaperPlan(ctx,'weekly',{enabled:true,time:'10:00',weekday:0},true,before);
 let calls=0,active=0,maxActive=0;const order:string[]=[];
 const load:typeof newsData=async()=>({items:[{...item,time:new Date(at-3600000).toISOString()}],sources:[{source:'fixture',ok:true}],note:'',fetched_at:at});
 const deps={now:at,loadNews:load,write:async()=>{calls++;active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,5));active--;return content();}};
 const run={now:at,canStart:()=>true,busy:()=>newspaperBusy(ctx),generate:(slot:ReturnType<typeof fixedNewspaperPeriod>)=>{order.push(slot.edition);return generateNewspaper(ctx,slot.edition,{...deps,slot,automatic:true});}};
 const states=()=>fs.readdirSync(path.join(ctx.dataRoot,'newspaper')).filter(name=>name.includes('schedule')).sort().map(name=>[name,fs.readFileSync(path.join(ctx.dataRoot,'newspaper',name),'utf8')]);
 const initial=states();tickNewspaperPlan(ctx,{...run,canStart:()=>false});assert.deepEqual(states(),initial);
 for(let i=0;i<3;i++){tickNewspaperPlan(ctx,run);const busyStates=states();tickNewspaperPlan(ctx,run);assert.deepEqual(states(),busyStates);assert.equal((await done(ctx)).manual?.state,'completed');}
 assert.deepEqual(order,['weekly','daily','hourly']);assert.equal(calls,3);assert.equal(maxActive,1);
 tickNewspaperPlan(ctx,run);assert.equal(calls,3);assert.equal(readNewspaper(ctx).issues.length,3);
});

test('非周日周报使用完整范围ID，按截止日寻找下一周一日历',async()=>{
 for(const [end,nextMonday] of [['2026-12-25T10:00:00+08:00','2026-12-28'],['2026-12-28T09:00:00+08:00','2027-01-04']] as const){
  const ctx=fixture(),at=Date.parse(end);let calendarDate='';
  const slot=fixedNewspaperPeriod({enabled:false,time:end.slice(11,16),weekday:new Date(at+8*3600000).getUTCDay()},'weekly',at);
  assert.match(slot.id,/^range-weekly-\d{12}-\d{12}$/);
  generateNewspaper(ctx,'weekly',{now:at,slot,loadNews:async(_root,query)=>{if(query.mode==='calendar'){calendarDate=query.date;return {items:[],sources:[{source:'fixture',ok:true}],note:'',fetched_at:at};}return {items:[{...item,time:new Date(at-3600000).toISOString()}],sources:[{source:'fixture',ok:true}],note:'',fetched_at:at};},write:async()=>content()});
  assert.equal((await done(ctx)).manual?.state,'completed');assert.equal(calendarDate,nextMonday);
 }
});

test('同范围手动日报由自动计划复用，不重复调用模型',async()=>{
 const ctx=fixture(),at=Date.parse('2026-12-23T12:00:00+08:00');let calls=0;
 saveFixedNewspaperPlan(ctx,'daily',{enabled:true,time:'12:00'},true,at-3600000);
 const slot=fixedNewspaperPeriod({enabled:true,time:'12:00'},'daily',at);
 const deps={now:at,loadNews,write:async()=>{calls++;return content();}};
 generateNewspaper(ctx,'daily',{...deps,range:{start:new Date(slot.start).toISOString(),end:new Date(slot.end).toISOString()}});
 assert.equal((await done(ctx)).manual?.state,'completed');
 tickNewspaperPlan(ctx,{now:at,canStart:()=>true,busy:()=>newspaperBusy(ctx),generate:value=>{assert.equal(generateNewspaper(ctx,value.edition,{...deps,slot:value,automatic:true}).existing,true);}});
 assert.equal(calls,1);assert.equal(readNewspaper(ctx).issues.length,1);
});

test('HTTP三套计划独立鉴权与保存；不同范围忙碌请求明确等待，计划不变',async()=>{
 const ctx=fixture(),token='synthetic-three-plan-api';
 const server=createApiServer({...ctx,python:'unused',node:process.execPath},{token});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(route:string,body:unknown)=>fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 let release:(()=>void)|undefined;
 try{
  assert.equal((await fetch(base+'/newspaper/plan/daily')).status,401);
  assert.equal((await post('/newspaper/plan',{enabled:true,hours:4,anchor:'06:00'})).status,200);
  assert.equal((await post('/newspaper/plan/daily',{enabled:true,time:'09:00'})).status,200);
  assert.equal((await post('/newspaper/plan/weekly',{enabled:true,time:'22:00',weekday:0})).status,200);
  const before=readNewspaperPlan(ctx);assert.equal(before.plan.enabled&&before.daily.plan.enabled&&before.weekly.plan.enabled,true);
  assert.equal((await post('/newspaper/plan/weekly',{enabled:true,time:'22:00',weekday:7})).status,400);
  assert.equal((await post('/newspaper/plan/daily',{enabled:true,time:'09:00',model:'injected'})).status,400);
  assert.equal(readNewspaper(ctx).manual,null);
  const gate=new Promise<void>(resolve=>{release=resolve;});
  generateNewspaper(ctx,'daily',{now,loadNews,range:{start:'2026-12-23T10:00:00+08:00',end:'2026-12-23T12:00:00+08:00'},write:async()=>{await gate;return content();}});
  const busy=await post('/newspaper/generate',{edition:'daily',start:'2026-12-23T09:00:00+08:00',end:'2026-12-23T12:00:00+08:00'});
  assert.equal(busy.status,400);const error=await busy.json() as {error:string;message:string};assert.equal(error.error,'newspaper_busy');assert.match(error.message,/日报正在出刊.*等待/);
  for(const route of ['/newspaper/plan','/newspaper/plan/daily','/newspaper/plan/weekly'])assert.equal((await post(route,{})).status,409);
  assert.deepEqual(readNewspaperPlan(ctx),before);
 }finally{release?.();if(release)await done(ctx);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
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
test("HTTP入口按显式POST出刊，进行中阻止导入与撤销导入，空配置不调用真实来源",async()=>{
 const ctx=fixture(),token="synthetic-newspaper-api-token";let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 generateNewspaper(ctx,"hourly",{now,loadNews,write:async()=>{await gate;return content();}});
 const server=createApiServer({...ctx,python:"unused",node:process.execPath},{token});await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+(server.address() as {port:number}).port;
 const post=(url:string,body:unknown)=>fetch(base+url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 try{
  const status=await fetch(base+"/newspaper",{headers:{Authorization:"Bearer "+token}});assert.equal(status.status,200);
  for(const url of ["/application-backup/prepare","/application-backup/undo-prepare"])assert.equal((await post(url,{})).status,409);
  assert.equal((await post("/newspaper/generate",{edition:"invalid"})).status,400);
  assert.equal((await post("/newspaper/generate",{edition:"hourly",model:"injected"})).status,400);
 }finally{release();await done(ctx);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
