import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {newspaperPlan,newspaperPeriod,newspaperCustomRange,readNewspaperPlan,saveNewspaperPlan,tickNewspaperPlan} from '../src/finance/newspaper_plan.ts';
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
 for(const name of ['schedule.json','schedule-state.json','model.json'])assert.equal(allowedBusinessFile('newspaper/'+name),false);
});
