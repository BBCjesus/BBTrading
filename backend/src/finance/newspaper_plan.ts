import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";

type Context = { dataRoot: string };
export type PaperEdition = "hourly" | "daily" | "weekly";
export type PaperSlot = { id: string; edition: PaperEdition; start: number; end: number };
const hour=3600000,day=24*hour,offset=8*hour;
export const publicationPlanSchema=z.object({enabled:z.boolean(),hours:z.union([z.literal(1),z.literal(2),z.literal(4),z.literal(6),z.literal(12),z.literal(24)]),anchor:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)}).strict();
export type PublicationPlan=z.infer<typeof publicationPlanSchema>;
export class PublicationPlanError extends Error {}
const defaults:PublicationPlan={enabled:false,hours:6,anchor:"06:00"};
const location=(ctx:Context,name:string)=>path.join(ctx.dataRoot,"newspaper",name);
function read(ctx:Context,name:string){try{return JSON.parse(fs.readFileSync(location(ctx,name),"utf8"));}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw new PublicationPlanError("出刊计划文件无法读取，请检查后再保存，不会自动出刊。");}}
function write(ctx:Context,name:string,value:unknown){const file=location(ctx,name);fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}}
export function newspaperPlan(ctx:Context):PublicationPlan {const raw=read(ctx,'schedule.json');if(raw===null)return {...defaults};const parsed=publicationPlanSchema.safeParse(raw);if(!parsed.success)throw new PublicationPlanError("出刊计划格式无效，不会自动出刊，请重新保存计划。");return parsed.data;}
const local=(value:number)=>new Date(value+offset).toISOString().slice(0,16);
const compact=(value:number)=>local(value).replace(/[-T:]/g,'');
function range(edition:PaperEdition,start:number,end:number):PaperSlot{return {edition,start,end,id:`range-${edition}-${compact(start)}-${compact(end)}`};}
export function newspaperPeriod(plan:PublicationPlan,edition:PaperEdition,now=Date.now()):PaperSlot {
 if(edition==='weekly'){const shifted=now+offset,midnight=Math.floor(shifted/day)*day;let end=midnight-new Date(midnight).getUTCDay()*day+22*hour-offset;if(end>now)end-=7*day;return {edition,start:end-7*day,end,id:'weekly-'+local(end).slice(0,10)};}
 const hours=edition==='daily'?24:plan.hours,parts=plan.anchor.split(':').map(Number),origin=parts[0]!*hour+parts[1]!*60000-offset;
 const end=Math.floor((now-origin)/(hours*hour))*hours*hour+origin;
 return range(hours===24?'daily':'hourly',end-hours*hour,end);
}
export function newspaperCustomRange(edition:PaperEdition,start:unknown,end:unknown,now=Date.now()):PaperSlot {
 if(typeof start!=='string'||typeof end!=='string'||!z.string().datetime({offset:true}).safeParse(start).success||!z.string().datetime({offset:true}).safeParse(end).success)throw new PublicationPlanError('请选择完整的开始和结束时间。');
 const first=Date.parse(start),last=Date.parse(end);
 if(first>=last||last>now||first<now-15*day||first%60000||last%60000)throw new PublicationPlanError('请选择最近15天内的有效时间范围，结束时间须晚于开始时间且不能在未来，精确到分钟。');
 return range(edition,first,last);
}
const key=(plan:PublicationPlan)=>`${plan.hours}/${plan.anchor}`;
export function readNewspaperPlan(ctx:Context,now=Date.now()){
 const plan=newspaperPlan(ctx),current=newspaperPeriod(plan,plan.hours===24?'daily':'hourly',now),runtime=read(ctx,'schedule-state.json');
 const preview=(edition:PaperEdition)=>{const slot=newspaperPeriod(plan,edition,now);return {...slot,startTime:local(slot.start).replace('T',' '),endTime:local(slot.end).replace('T',' ')};};
 return {plan,perDay:24/plan.hours,nextTime:local(current.end+plan.hours*hour).replace('T',' '),previews:{hourly:preview('hourly'),daily:preview('daily'),weekly:preview('weekly')},lastAttempt:typeof runtime?.lastEnd==='number'?local(runtime.lastEnd).replace('T',' '):null};
}
export function saveNewspaperPlan(ctx:Context,input:unknown,hasModel:boolean,now=Date.now()){
 const parsed=publicationPlanSchema.safeParse(input);if(!parsed.success)throw new PublicationPlanError('周期只能选择1、2、4、6、12、24小时，起点须为有效的北京时间。');
 const plan=parsed.data;if(plan.enabled&&!hasModel)throw new PublicationPlanError('开启自动出刊前，请先配置并保存出刊AI。');
 // A fresh activation or changed recipe starts at the next boundary, never immediately spends quota.
 const previous=newspaperPlan(ctx);
 if(plan.enabled&&(!previous.enabled||key(previous)!==key(plan)))write(ctx,'schedule-state.json',{key:key(plan),lastEnd:newspaperPeriod(plan,plan.hours===24?'daily':'hourly',now).end});
 write(ctx,'schedule.json',plan);return readNewspaperPlan(ctx,now);
}
export function tickNewspaperPlan(ctx:Context,deps:{now?:number;canStart:()=>boolean;busy:()=>boolean;generate:(slot:PaperSlot)=>unknown}){
 const plan=newspaperPlan(ctx);if(!plan.enabled||!deps.canStart()||deps.busy())return;
 const slot=newspaperPeriod(plan,plan.hours===24?'daily':'hourly',deps.now??Date.now()),runtime=read(ctx,'schedule-state.json');
 if(runtime?.key===key(plan)&&typeof runtime.lastEnd==='number'&&runtime.lastEnd>=slot.end)return;
 // Persist before dispatch: no duplicate charge after a crash, and no retry loop on a failed period.
 write(ctx,'schedule-state.json',{key:key(plan),lastEnd:slot.end});deps.generate(slot);
}
export function startNewspaperPlan(ctx:Context,deps:Omit<Parameters<typeof tickNewspaperPlan>[1],'now'>){
 const tick=()=>{try{tickNewspaperPlan(ctx,deps);}catch{/* Invalid plan or missing model never becomes an uncontrolled retry. */}};
 tick();const timer=setInterval(tick,30000);timer.unref();return()=>clearInterval(timer);
}
