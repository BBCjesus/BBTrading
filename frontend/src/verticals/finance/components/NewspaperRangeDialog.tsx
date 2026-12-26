import { useEffect, useRef, useState } from "react";
import type { Edition } from "@/data/newspaper";

export function NewspaperRangeDialog({ edition, hours, busy, error, close, generate }: {
  edition: Edition; hours: number; busy: boolean; error: string; close: () => void;
  generate: (range: { start: string; end: string }) => Promise<void>;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [initial]=useState(()=>{
    const end=Math.floor(Date.now()/3600000)*3600000;
    const start=end-(edition==='weekly'?168:edition==='daily'?24:hours)*3600000;
    const parts=(value:number)=>new Date(value+8*3600000).toISOString();
    return {start:parts(start),end:parts(end)};
  });
  const [startDate,setStartDate]=useState(initial.start.slice(0,10)),[startHour,setStartHour]=useState(initial.start.slice(11,13));
  const [endDate,setEndDate]=useState(initial.end.slice(0,10)),[endHour,setEndHour]=useState(initial.end.slice(11,13));
  useEffect(()=>{dialog.current?.showModal();},[]);
  const options=Array.from({length:24},(_,hour)=>String(hour).padStart(2,'0'));
  const input="min-w-0 rounded border border-border bg-background px-3 py-2 text-sm";
  return <dialog ref={dialog} aria-labelledby="newspaper-range-title" onCancel={event=>{event.preventDefault();if(!busy)close();}} className="w-[min(520px,95vw)] rounded-xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/60">
    <form onSubmit={event=>{event.preventDefault();if(!busy)void generate({start:new Date(`${startDate}T${startHour}:00:00+08:00`).toISOString(),end:new Date(`${endDate}T${endHour}:00:00+08:00`).toISOString()});}}>
      <h3 id="newspaper-range-title" className="text-lg font-semibold">选择生成范围</h3>
      <fieldset disabled={busy} className="mt-5 space-y-4">
        <div><p className="mb-2 text-sm">开始时间</p><div className="flex flex-wrap gap-2"><input className={input} aria-label="出刊开始日期" type="date" required value={startDate} onChange={event=>setStartDate(event.target.value)}/><select className={input} aria-label="出刊开始小时" value={startHour} onChange={event=>setStartHour(event.target.value)}>{options.map(hour=><option key={hour} value={hour}>{hour}时</option>)}</select></div></div>
        <div><p className="mb-2 text-sm">结束时间</p><div className="flex flex-wrap gap-2"><input className={input} aria-label="出刊结束日期" type="date" required value={endDate} onChange={event=>setEndDate(event.target.value)}/><select className={input} aria-label="出刊结束小时" value={endHour} onChange={event=>setEndHour(event.target.value)}>{options.map(hour=><option key={hour} value={hour}>{hour}时</option>)}</select></div></div>
      </fieldset>
      <p className="mt-4 text-xs text-muted-foreground">北京时间，限最近15天。确认后调用出刊AI，可能消耗模型额度。</p>
      {error&&<p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={close} className="rounded border border-border px-3 py-2 text-sm">取消</button><button type="submit" disabled={busy} className="rounded border border-primary px-3 py-2 text-sm text-primary">{busy?'正在提交…':'确认生成'}</button></div>
    </form>
  </dialog>;
}
