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
export type FixedEdition="daily"|"weekly";
const fixedPlanSchema=z.object({enabled:z.boolean(),time:z.string().regex(/^(?:[01]\d|2[0-3]):00$/),weekday:z.number().int().min(0).max(6).optional()}).strict();
export type FixedPublicationPlan=z.infer<typeof fixedPlanSchema>;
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
const fixedKey=(edition:FixedEdition,plan:FixedPublicationPlan)=>`${edition}/${plan.time}/${plan.weekday??""}`;
export function fixedNewspaperPlan(ctx:Context,edition:FixedEdition):FixedPublicationPlan {
 const raw=read(ctx,`${edition}-schedule.json`);
 if(raw===null)return {enabled:false,time:edition==='daily'?'09:00':'22:00',...(edition==='weekly'?{weekday:0}:{})};
 return validateFixedPlan(raw,edition);
}
function validateFixedPlan(input:unknown,edition:FixedEdition):FixedPublicationPlan {
 const parsed=fixedPlanSchema.safeParse(input);
 if(!parsed.success||(edition==='weekly'?parsed.data.weekday===undefined:parsed.data.weekday!==undefined))throw new PublicationPlanError('请选择有效的北京时间整点；周报还须选择星期日到星期六。');
 return parsed.data;
}
export function fixedNewspaperPeriod(plan:FixedPublicationPlan,edition:FixedEdition,now=Date.now()):PaperSlot {
 const localNow=now+offset,midnight=Math.floor(localNow/day)*day,time=Number(plan.time.slice(0,2))*hour;
 const duration=edition==='weekly'?7*day:day;
 let end=midnight+time-offset;
 if(edition==='weekly')end-=((new Date(midnight).getUTCDay()-(plan.weekday??0)+7)%7)*day;
 if(end>now)end-=duration;
 return range(edition,end-duration,end);
}
function fixedPlanInfo(ctx:Context,edition:FixedEdition,now:number){
 const plan=fixedNewspaperPlan(ctx,edition),slot=fixedNewspaperPeriod(plan,edition,now),runtime=read(ctx,`${edition}-schedule-state.json`);
 return {plan,nextTime:local(slot.end+(edition==='weekly'?7*day:day)).replace('T',' '),lastAttempt:typeof runtime?.lastEnd==='number'?local(runtime.lastEnd).replace('T',' '):null};
}
export function saveFixedNewspaperPlan(ctx:Context,edition:FixedEdition,input:unknown,hasModel:boolean,now=Date.now()){
 const plan=validateFixedPlan(input,edition);
 if(plan.enabled&&!hasModel)throw new PublicationPlanError('开启自动出刊前，请先配置并保存出刊AI。');
 const legacy=newspaperPlan(ctx);
 if(edition==='daily'&&plan.enabled&&legacy.enabled&&legacy.hours===24)throw new PublicationPlanError('请先将时报的旧24小时周期改为1至12小时或关闭，再开启独立日报，避免两个日报计划重叠。');
 const previous=fixedNewspaperPlan(ctx,edition);
 if(plan.enabled&&(!previous.enabled||fixedKey(edition,previous)!==fixedKey(edition,plan)))write(ctx,`${edition}-schedule-state.json`,{key:fixedKey(edition,plan),lastEnd:fixedNewspaperPeriod(plan,edition,now).end});
 write(ctx,`${edition}-schedule.json`,plan);return readNewspaperPlan(ctx,now);
}
export function readNewspaperPlan(ctx:Context,now=Date.now()){
 const plan=newspaperPlan(ctx),current=newspaperPeriod(plan,plan.hours===24?'daily':'hourly',now),runtime=read(ctx,'schedule-state.json');
 const preview=(edition:PaperEdition)=>{const slot=edition==='hourly'?newspaperPeriod(plan,edition,now):fixedNewspaperPeriod(fixedNewspaperPlan(ctx,edition),edition,now);return {...slot,startTime:local(slot.start).replace('T',' '),endTime:local(slot.end).replace('T',' ')};};
 return {plan,perDay:24/plan.hours,nextTime:local(current.end+plan.hours*hour).replace('T',' '),previews:{hourly:preview('hourly'),daily:preview('daily'),weekly:preview('weekly')},lastAttempt:typeof runtime?.lastEnd==='number'?local(runtime.lastEnd).replace('T',' '):null,daily:fixedPlanInfo(ctx,'daily',now),weekly:fixedPlanInfo(ctx,'weekly',now)};
}
export function saveNewspaperPlan(ctx:Context,input:unknown,hasModel:boolean,now=Date.now()){
 const parsed=publicationPlanSchema.safeParse(input);if(!parsed.success)throw new PublicationPlanError('周期只能选择1、2、4、6、12、24小时，起点须为有效的北京时间。');
 const plan=parsed.data;if(plan.enabled&&!hasModel)throw new PublicationPlanError('开启自动出刊前，请先配置并保存出刊AI。');
 if(plan.enabled&&plan.hours===24&&fixedNewspaperPlan(ctx,'daily').enabled)throw new PublicationPlanError('独立日报已开启，时报请选择1至12小时周期，避免两个日报计划重叠。');
 // A fresh activation or changed recipe starts at the next boundary, never immediately spends quota.
 const previous=newspaperPlan(ctx);
 if(plan.enabled&&(!previous.enabled||key(previous)!==key(plan)))write(ctx,'schedule-state.json',{key:key(plan),lastEnd:newspaperPeriod(plan,plan.hours===24?'daily':'hourly',now).end});
 write(ctx,'schedule.json',plan);return readNewspaperPlan(ctx,now);
}
export function tickNewspaperPlan(ctx:Context,deps:{now?:number;canStart:()=>boolean;busy:()=>boolean;generate:(slot:PaperSlot)=>unknown}){
 if(!deps.canStart()||deps.busy())return;
 const now=deps.now??Date.now(),plan=newspaperPlan(ctx);
 const candidates:{slot:PaperSlot;key:string;stateFile:string}[]=[];
 if(plan.enabled)candidates.push({slot:newspaperPeriod(plan,plan.hours===24?'daily':'hourly',now),key:key(plan),stateFile:'schedule-state.json'});
 for(const edition of ['daily','weekly'] as const){const fixed=fixedNewspaperPlan(ctx,edition);if(fixed.enabled)candidates.push({slot:fixedNewspaperPeriod(fixed,edition,now),key:fixedKey(edition,fixed),stateFile:`${edition}-schedule-state.json`});}
 const due=candidates.filter(candidate=>{const runtime=read(ctx,candidate.stateFile);return !(runtime?.key===candidate.key&&typeof runtime.lastEnd==='number'&&runtime.lastEnd>=candidate.slot.end);})
  .sort((a,b)=>a.slot.end-b.slot.end||(['weekly','daily','hourly'].indexOf(a.slot.edition)-['weekly','daily','hourly'].indexOf(b.slot.edition)))[0];
 if(!due)return;
 // Persist before dispatch: no duplicate charge after a crash, and no retry loop on a failed period.
 write(ctx,due.stateFile,{key:due.key,lastEnd:due.slot.end});deps.generate(due.slot);
}
export function startNewspaperPlan(ctx:Context,deps:Omit<Parameters<typeof tickNewspaperPlan>[1],'now'>){
 const tick=()=>{try{tickNewspaperPlan(ctx,deps);}catch{/* Invalid plan or missing model never becomes an uncontrolled retry. */}};
 tick();const timer=setInterval(tick,30000);timer.unref();return()=>clearInterval(timer);
}
