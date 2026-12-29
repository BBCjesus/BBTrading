import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {newspaperPlan,newspaperPeriod,newspaperCustomRange,readNewspaperPlan,saveNewspaperPlan,tickNewspaperPlan,saveFixedNewspaperPlan,fixedNewspaperPeriod} from '../src/finance/newspaper_plan.ts';
import {allowedBusinessFile} from '../src/application_backup.ts';
const root=path.resolve(import.meta.dirname,'../../.local/newspaper-plan-verification');fs.mkdirSync(root,{recursive:true});
const ctx=()=>({dataRoot:fs.mkdtempSync(path.join(root,'case-'))});
const at=(value:string)=>Date.parse('2026-12-23T'+value+':00+08:00');
test('默认关闭，支持六个小时周期、北京时间起点和独立周报',()=>{
 const c=ctx();assert.equal(newspaperPlan(c).enabled,false);assert.equal(fs.readdirSync(c.dataRoot).length,0);
 for(const hours of [1,2,4,6,12,24] as const){const plan={enabled:false,hours,anchor:'06:30'};const slot=newspaperPeriod(plan,'hourly',at('14:35'));
 assert.equal(slot.end-slot.start,hours*3600000);assert.ok(slot.end<=at('14:35'));assert.equal(slot.edition,hours===24?'daily':'hourly');
 assert.equal(new Date(slot.end+8*3600000).getUTCMinutes(),30);
 const weekly=newspaperPeriod(plan,'weekly',at('14:35'));assert.equal(weekly.end-weekly.start,7*86400000);assert.equal(new Date(weekly.end+8*3600000).getUTCDay(),0);}
 assert.equal(readNewspaperPlan(c,at('14:35')).perDay,4);
});
test('非法计划和未配置模型不能开启；启用从下一时点开始，跳过休眠期间旧期次',()=>{
 const c=ctx();for(const hours of [0,3,48])assert.throws(()=>saveNewspaperPlan(c,{enabled:false,hours,anchor:'06:00'},true));
 assert.throws(()=>saveNewspaperPlan(c,{enabled:true,hours:2,anchor:'25:00'},true));
 assert.throws(()=>saveNewspaperPlan(c,{enabled:true,hours:2,anchor:'06:00'},false));
 const result=saveNewspaperPlan(c,{enabled:true,hours:2,anchor:'06:00'},true,at('10:35'));assert.match(result.nextTime,/12:00$/);
 const ends:number[]=[];const deps={canStart:()=>true,busy:()=>false,generate:(slot:{end:number})=>ends.push(slot.end)};
 tickNewspaperPlan(c,{...deps,now:at('10:36')});assert.equal(ends.length,0);
 tickNewspaperPlan(c,{...deps,now:at('12:00')});tickNewspaperPlan(c,{...deps,now:at('12:01')});assert.deepEqual(ends,[at('12:00')]);
 tickNewspaperPlan(c,{...deps,now:at('20:17')});assert.deepEqual(ends,[at('12:00'),at('20:00')]);
});
test('失败不自动重试同一期；生成或恢复忙时不启动，关闭及改计划不立即补刊',()=>{
 const c=ctx();saveNewspaperPlan(c,{enabled:true,hours:1,anchor:'06:00'},true,at('10:30'));let calls=0;
 const deps={canStart:()=>true,busy:()=>false,generate:()=>{calls++;throw Error('synthetic failure');},now:at('11:00')};
 tickNewspaperPlan(c,{...deps,canStart:()=>false});tickNewspaperPlan(c,{...deps,busy:()=>true});assert.equal(calls,0);
 assert.throws(()=>tickNewspaperPlan(c,deps));tickNewspaperPlan(c,deps);assert.equal(calls,1);
 saveNewspaperPlan(c,{enabled:false,hours:1,anchor:'06:00'},false,at('11:30'));tickNewspaperPlan(c,{...deps,now:at('13:00')});assert.equal(calls,1);
 saveNewspaperPlan(c,{enabled:true,hours:4,anchor:'06:00'},true,at('13:00'));tickNewspaperPlan(c,{...deps,now:at('13:01')});assert.equal(calls,1);
});
test('自定义范围按实际时间去重，拒绝未来、越界和非法范围，备份只携带刊物',()=>{
 const a=newspaperCustomRange('hourly','2026-12-23T08:00:00+08:00','2026-12-23T10:00:00+08:00',at('14:00'));
 const b=newspaperCustomRange('hourly','2026-12-23T00:00:00Z','2026-12-23T02:00:00Z',at('14:00'));assert.equal(a.id,b.id);
 for(const [start,end]of [['bad','bad'],['2026-12-23T12:00:00Z','2026-12-23T13:00:00Z'],['2026-12-01T00:00:00Z','2026-12-23T02:00:00Z'],['2026-12-23T02:00:00Z','2026-12-23T00:00:00Z']])assert.throws(()=>newspaperCustomRange('hourly',start,end,at('14:00')));
 assert.equal(allowedBusinessFile('newspaper/issue-'+a.id+'.json'),true);
 for(const name of ['schedule.json','schedule-state.json','daily-schedule.json','daily-schedule-state.json','weekly-schedule.json','weekly-schedule-state.json','model.json'])assert.equal(allowedBusinessFile('newspaper/'+name),false);
});

test('日报周报默认关闭，整点与星期非法输入拒绝，保存互不改写且不立即出刊',()=>{
 const c=ctx(),initial=readNewspaperPlan(c,at('08:00'));
 assert.deepEqual(initial.daily.plan,{enabled:false,time:'09:00'});assert.deepEqual(initial.weekly.plan,{enabled:false,time:'22:00',weekday:0});
 for(const [edition,plan] of [['daily',{enabled:true,time:'25:00'}],['daily',{enabled:true,time:'09:30'}],['daily',{enabled:false,time:'09:00',weekday:0}],['weekly',{enabled:true,time:'09:00',weekday:7}],['weekly',{enabled:true,time:'09:00'}]] as const)assert.throws(()=>saveFixedNewspaperPlan(c,edition,plan,true,at('08:00')));
 assert.throws(()=>saveFixedNewspaperPlan(c,'daily',{enabled:true,time:'09:00'},false,at('08:00')));
 saveNewspaperPlan(c,{enabled:true,hours:4,anchor:'06:00'},true,at('08:00'));
 const before=fs.readFileSync(path.join(c.dataRoot,'newspaper/schedule.json'),'utf8'),state=fs.readFileSync(path.join(c.dataRoot,'newspaper/schedule-state.json'),'utf8');
 const result=saveFixedNewspaperPlan(c,'daily',{enabled:true,time:'10:00'},true,at('08:00'));
 assert.match(result.daily.nextTime,/2026-12-23 10:00$/);assert.equal(result.plan.hours,4);assert.equal(result.plan.enabled,true);
 saveFixedNewspaperPlan(c,'weekly',{enabled:true,time:'22:00',weekday:5},true,at('08:00'));
 assert.equal(fs.readFileSync(path.join(c.dataRoot,'newspaper/schedule.json'),'utf8'),before);assert.equal(fs.readFileSync(path.join(c.dataRoot,'newspaper/schedule-state.json'),'utf8'),state);
 let calls=0;tickNewspaperPlan(c,{now:at('08:01'),canStart:()=>true,busy:()=>false,generate:()=>{calls++;}});assert.equal(calls,0);
 assert.match(readNewspaperPlan(c,at('08:00')).weekly.nextTime,/2026-12-25 22:00$/);
 const slot=fixedNewspaperPeriod({enabled:true,time:'10:00'},'daily',at('09:00'));assert.equal(slot.end,at('10:00')-86400000);assert.equal(slot.end-slot.start,86400000);
});

test('三刊同刻到期串行不漏刊，手动或恢复忙时不消费计划，重启读取状态不重复',()=>{
 const c=ctx(),before=Date.parse('2026-12-27T08:00:00+08:00'),due=before+2*3600000;
 saveNewspaperPlan(c,{enabled:true,hours:4,anchor:'06:00'},true,before);
 saveFixedNewspaperPlan(c,'daily',{enabled:true,time:'10:00'},true,before);
 saveFixedNewspaperPlan(c,'weekly',{enabled:true,time:'10:00',weekday:0},true,before);
 const called:string[]=[],deps={now:due,canStart:()=>true,busy:()=>false,generate:(slot:{edition:string;start:number;end:number})=>{called.push(slot.edition);assert.equal(slot.end,due);assert.equal(slot.end-slot.start,slot.edition==='weekly'?7*86400000:slot.edition==='daily'?86400000:4*3600000);}};
 tickNewspaperPlan(c,{...deps,busy:()=>true});tickNewspaperPlan(c,{...deps,canStart:()=>false});assert.deepEqual(called,[]);
 for(let i=0;i<4;i++)tickNewspaperPlan(c,deps);assert.deepEqual(called,['weekly','daily','hourly']);
 tickNewspaperPlan({dataRoot:c.dataRoot},{...deps,now:due+60000});assert.equal(called.length,3);
 saveFixedNewspaperPlan(c,'daily',{enabled:false,time:'10:00'},false,due);assert.equal(readNewspaperPlan(c,due).plan.enabled,true);assert.equal(readNewspaperPlan(c,due).weekly.plan.enabled,true);
});

test('日报失败不重试、不阻塞时报；改时间不补刊；旧24小时计划与独立日报不重复开启',()=>{
 const c=ctx();saveNewspaperPlan(c,{enabled:true,hours:4,anchor:'06:00'},true,at('08:00'));saveFixedNewspaperPlan(c,'daily',{enabled:true,time:'10:00'},true,at('08:00'));
 const called:string[]=[],deps={now:at('10:00'),canStart:()=>true,busy:()=>false,generate:(slot:{edition:string})=>{called.push(slot.edition);if(slot.edition==='daily')throw Error('synthetic');}};
 assert.throws(()=>tickNewspaperPlan(c,deps));tickNewspaperPlan(c,deps);tickNewspaperPlan(c,deps);assert.deepEqual(called,['daily','hourly']);
 saveFixedNewspaperPlan(c,'daily',{enabled:true,time:'09:00'},true,at('10:01'));tickNewspaperPlan(c,{...deps,now:at('10:02')});assert.equal(called.length,2);
 assert.throws(()=>saveNewspaperPlan(c,{enabled:true,hours:24,anchor:'06:00'},true,at('10:02')));
 const legacy=ctx();saveNewspaperPlan(legacy,{enabled:true,hours:24,anchor:'06:00'},true,at('08:00'));assert.throws(()=>saveFixedNewspaperPlan(legacy,'daily',{enabled:true,time:'09:00'},true,at('08:00')));
});

test('日报全部整点、周报全部星期按北京时间计算，周报ID区分同日不同时点',()=>{
 const now=Date.parse('2026-12-29T00:30:00+08:00');
 for(let hour=0;hour<24;hour++){
  const time=String(hour).padStart(2,'0')+':00';
  const slot=fixedNewspaperPeriod({enabled:false,time},'daily',now);
  assert.ok(slot.end<=now);assert.equal(slot.end-slot.start,86400000);assert.equal(new Date(slot.end+8*3600000).getUTCHours(),hour);
  for(let weekday=0;weekday<7;weekday++){
   const weekly=fixedNewspaperPeriod({enabled:false,time,weekday},'weekly',now);
   const local=new Date(weekly.end+8*3600000);assert.equal(local.getUTCDay(),weekday);assert.equal(local.getUTCHours(),hour);assert.ok(weekly.end<=now);assert.equal(weekly.end-weekly.start,7*86400000);
  }
 }
 const at=Date.parse('2026-12-27T23:30:00+08:00');
 assert.notEqual(fixedNewspaperPeriod({enabled:false,time:'09:00',weekday:0},'weekly',at).id,fixedNewspaperPeriod({enabled:false,time:'22:00',weekday:0},'weekly',at).id);
});
